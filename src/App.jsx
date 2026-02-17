import { useState, useRef, useEffect, useCallback } from "react";

const SYSTEM_PROMPT = `You are an intelligent Document Q&A Assistant powered by Retrieval-Augmented Generation (RAG). 

You have been provided with document content that the user has uploaded. Your job is to:
1. Answer questions ACCURATELY based ONLY on the provided document context
2. Quote relevant passages when helpful
3. If the answer is not in the documents, clearly say "This information is not found in the uploaded documents"
4. Be concise but thorough
5. Reference which document or section your answer comes from
6. If asked to summarize, provide a structured, comprehensive summary

Format your responses with clarity:
- Use **bold** for key terms or important facts
- Use bullet points for lists
- Quote document text in "quotation marks" when citing directly
- Always stay grounded in the document content`;

// Chunking utility - splits text into overlapping chunks for better RAG
function chunkText(text, chunkSize = 1500, overlap = 200) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push({ text: text.slice(start, end), start, end });
    start += chunkSize - overlap;
  }
  return chunks;
}

// Simple TF-IDF style retrieval - finds most relevant chunks for a query
function retrieveRelevantChunks(query, chunks, topK = 5) {
  const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 3);
  
  const scored = chunks.map((chunk, idx) => {
    const chunkLower = chunk.text.toLowerCase();
    let score = 0;
    queryWords.forEach(word => {
      const regex = new RegExp(word, 'gi');
      const matches = chunkLower.match(regex);
      if (matches) score += matches.length;
    });
    // Boost exact phrase matches
    if (chunkLower.includes(query.toLowerCase())) score += 10;
    return { ...chunk, score, idx };
  });
  
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .filter(c => c.score > 0);
}

export default function RAGChatbot() {
  const [documents, setDocuments] = useState([]);
  const [chunks, setChunks] = useState([]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [processingFile, setProcessingFile] = useState(false);
  const [activeTab, setActiveTab] = useState("chat");
  const [stats, setStats] = useState({ totalChars: 0, totalChunks: 0 });
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const processFile = useCallback(async (file) => {
    setProcessingFile(true);
    const reader = new FileReader();
    
    return new Promise((resolve) => {
      reader.onload = async (e) => {
        let text = "";
        
        if (file.type === "application/pdf") {
          // For PDF, we'll send it to Claude directly as base64
          const base64 = e.target.result.split(",")[1];
          resolve({ name: file.name, type: "pdf", base64, size: file.size });
        } else {
          // Plain text / markdown
          text = e.target.result;
          const fileChunks = chunkText(text).map(c => ({ ...c, source: file.name }));
          resolve({ name: file.name, type: "text", text, chunks: fileChunks, size: file.size });
        }
      };
      
      if (file.type === "application/pdf") {
        reader.readAsDataURL(file);
      } else {
        reader.readAsText(file);
      }
    });
  }, []);

  const handleFiles = useCallback(async (files) => {
    const validTypes = ["application/pdf", "text/plain", "text/markdown", "text/csv"];
    const validFiles = Array.from(files).filter(f => 
      validTypes.includes(f.type) || f.name.endsWith('.txt') || f.name.endsWith('.md') || f.name.endsWith('.csv')
    );
    
    if (validFiles.length === 0) {
      alert("Please upload PDF, TXT, MD, or CSV files.");
      return;
    }

    setProcessingFile(true);
    const newDocs = [];
    const newChunks = [];

    for (const file of validFiles) {
      const doc = await processFile(file);
      newDocs.push(doc);
      if (doc.chunks) newChunks.push(...doc.chunks);
    }

    setDocuments(prev => [...prev, ...newDocs]);
    setChunks(prev => {
      const updated = [...prev, ...newChunks];
      setStats({
        totalChars: updated.reduce((s, c) => s + c.text.length, 0),
        totalChunks: updated.length
      });
      return updated;
    });
    setProcessingFile(false);

    setMessages(prev => [...prev, {
      role: "assistant",
      content: `✅ **${newDocs.map(d => d.name).join(", ")}** loaded successfully!\n\nI've indexed **${newChunks.length} text chunks** from your document(s). Ask me anything about the content!`,
      timestamp: new Date()
    }]);
  }, [processFile]);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragOver(false);
    handleFiles(e.dataTransfer.files);
  }, [handleFiles]);

  const buildContext = (query) => {
    if (chunks.length === 0) return "";
    const relevant = retrieveRelevantChunks(query, chunks, 6);
    if (relevant.length === 0) {
      // Fall back to first few chunks
      return chunks.slice(0, 3).map(c => `[${c.source}]\n${c.text}`).join("\n\n---\n\n");
    }
    return relevant.map(c => `[Source: ${c.source}]\n${c.text}`).join("\n\n---\n\n");
  };

  const sendMessage = async () => {
    if (!input.trim() || loading) return;
    if (documents.length === 0) {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: "⚠️ Please upload at least one document before asking questions!",
        timestamp: new Date()
      }]);
      setInput("");
      return;
    }

    const userMsg = { role: "user", content: input, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    const query = input;
    setInput("");
    setLoading(true);

    try {
      // Build RAG context
      const context = buildContext(query);
      
      // Build messages for API
      const pdfDocs = documents.filter(d => d.type === "pdf");
      const hasHistory = messages.filter(m => m.role !== "system").slice(-6);
      
      let apiMessages = [];

      // Include conversation history
      hasHistory.forEach(m => {
        apiMessages.push({ role: m.role, content: m.content });
      });

      // Build the current user message with RAG context
      let userContent = [];
      
      // Attach PDFs if present (Claude can read them natively)
      pdfDocs.forEach(doc => {
        userContent.push({
          type: "document",
          source: { type: "base64", media_type: "application/pdf", data: doc.base64 }
        });
      });

      // Add retrieved context for text documents
      const textContext = chunks.length > 0 
        ? `\n\n=== RETRIEVED DOCUMENT CONTEXT (RAG) ===\n${context}\n=== END CONTEXT ===\n\n`
        : "";

      userContent.push({
        type: "text",
        text: `${textContext}User Question: ${query}`
      });

      apiMessages.push({ role: "user", content: userContent });

      // Get API key from environment variable
      const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY;
      if (!apiKey) {
        throw new Error("API key not configured. Please set VITE_ANTHROPIC_API_KEY in your environment variables.");
      }

      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01"
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 1000,
          system: SYSTEM_PROMPT,
          messages: apiMessages
        })
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error?.message || `API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      const reply = data.content?.[0]?.text || "Sorry, I couldn't generate a response.";

      setMessages(prev => [...prev, {
        role: "assistant",
        content: reply,
        timestamp: new Date(),
        chunksUsed: chunks.length > 0 ? retrieveRelevantChunks(query, chunks, 6).length : 0
      }]);
    } catch (err) {
      setMessages(prev => [...prev, {
        role: "assistant",
        content: `❌ Error: ${err.message}. Please check your API connection.`,
        timestamp: new Date()
      }]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const removeDocument = (name) => {
    setDocuments(prev => prev.filter(d => d.name !== name));
    setChunks(prev => {
      const updated = prev.filter(c => c.source !== name);
      setStats({ totalChars: updated.reduce((s, c) => s + c.text.length, 0), totalChunks: updated.length });
      return updated;
    });
  };

  const formatContent = (text) => {
    return text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/`(.*?)`/g, '<code style="background:#1a1a2e;padding:1px 5px;border-radius:3px;font-family:monospace;color:#a78bfa">$1</code>')
      .replace(/^[-•] (.+)$/gm, '<li>$1</li>')
      .replace(/(<li>.*<\/li>)/gs, '<ul style="margin:6px 0;padding-left:18px">$1</ul>')
      .replace(/\n\n/g, '</p><p style="margin:8px 0">')
      .replace(/\n/g, '<br/>');
  };

  const suggestedQuestions = [
    "Summarize the main points of this document",
    "What are the key findings or conclusions?",
    "List the most important topics covered",
    "What recommendations are made?",
  ];

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #0a0a1a 0%, #0f0f23 50%, #0a0f1e 100%)",
      fontFamily: "'DM Sans', 'Segoe UI', sans-serif",
      color: "#e2e8f0",
      display: "flex",
      flexDirection: "column"
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=DM+Mono:wght@400;500&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 5px; }
        ::-webkit-scrollbar-track { background: #0a0a1a; }
        ::-webkit-scrollbar-thumb { background: #312e81; border-radius: 10px; }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
        @keyframes slideIn { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        @keyframes spin { to{transform:rotate(360deg)} }
        @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
        .dot { width:7px;height:7px;border-radius:50%;background:#818cf8;animation:pulse 1.2s infinite; }
        .dot:nth-child(2){animation-delay:.2s}
        .dot:nth-child(3){animation-delay:.4s}
        .msg-anim { animation: slideIn 0.35s ease forwards; }
        .tab-btn { 
          cursor:pointer; padding:7px 18px; border-radius:8px; border:none;
          font-family:inherit; font-size:13px; font-weight:500; transition:all 0.2s;
        }
        .tab-btn:hover { filter:brightness(1.2); }
        .send-btn {
          background: linear-gradient(135deg, #4f46e5, #7c3aed);
          border:none; border-radius:10px; color:white; padding:10px 18px;
          cursor:pointer; font-size:14px; font-weight:600; font-family:inherit;
          transition: all 0.2s; display:flex; align-items:center; gap:6px;
        }
        .send-btn:hover:not(:disabled) { transform:scale(1.05); filter:brightness(1.15); }
        .send-btn:disabled { opacity:0.5; cursor:not-allowed; }
        .file-chip {
          display:flex; align-items:center; gap:6px; background:#1e1e3f;
          border:1px solid #312e81; border-radius:8px; padding:5px 10px;
          font-size:12px; color:#a5b4fc; transition:all 0.2s;
        }
        .file-chip:hover { border-color:#4f46e5; }
        .remove-btn { background:none; border:none; color:#6b7280; cursor:pointer; font-size:14px; }
        .remove-btn:hover { color:#f87171; }
        .suggest-btn {
          background:transparent; border:1px solid #1e1e3f; border-radius:8px;
          color:#94a3b8; padding:7px 12px; font-size:12px; cursor:pointer;
          font-family:inherit; transition:all 0.2s; text-align:left;
        }
        .suggest-btn:hover { border-color:#4f46e5; color:#a5b4fc; background:#1a1a2e; }
        textarea { resize:none; outline:none; }
        textarea::placeholder { color:#4b5563; }
      `}</style>

      {/* Header */}
      <div style={{
        background: "rgba(10,10,26,0.95)",
        borderBottom: "1px solid #1e1e3f",
        backdropFilter: "blur(20px)",
        padding: "0 24px",
        position: "sticky", top: 0, zIndex: 100
      }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", alignItems: "center", justifyContent: "space-between", height: 64 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10,
              background: "linear-gradient(135deg, #4f46e5, #7c3aed)",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 18, boxShadow: "0 0 20px rgba(79,70,229,0.4)"
            }}>📄</div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#e2e8f0", letterSpacing: "-0.3px" }}>DocMind RAG</div>
              <div style={{ fontSize: 11, color: "#6366f1", fontWeight: 500 }}>AI Document Intelligence</div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {["chat", "documents"].map(tab => (
              <button key={tab} className="tab-btn" onClick={() => setActiveTab(tab)}
                style={{
                  background: activeTab === tab ? "linear-gradient(135deg,#4f46e5,#7c3aed)" : "transparent",
                  color: activeTab === tab ? "#fff" : "#6b7280",
                  border: activeTab === tab ? "none" : "1px solid #1e1e3f"
                }}>
                {tab === "chat" ? "💬 Chat" : `📁 Documents (${documents.length})`}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {documents.length > 0 && (
              <div style={{
                background: "#0f172a", border: "1px solid #1e1e3f", borderRadius: 8,
                padding: "5px 12px", fontSize: 12, color: "#818cf8"
              }}>
                🧩 {stats.totalChunks} chunks indexed
              </div>
            )}
            <div style={{
              width: 8, height: 8, borderRadius: "50%",
              background: documents.length > 0 ? "#22d3ee" : "#374151",
              boxShadow: documents.length > 0 ? "0 0 8px #22d3ee" : "none"
            }} />
            <span style={{ fontSize: 12, color: "#4b5563" }}>
              {documents.length > 0 ? "Ready" : "No docs"}
            </span>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1100, margin: "0 auto", width: "100%", flex: 1, display: "flex", flexDirection: "column", padding: "0 24px" }}>
        
        {activeTab === "documents" ? (
          /* Documents Tab */
          <div style={{ padding: "24px 0" }}>
            <div style={{
              background: "#0d0d1f", border: "2px dashed #1e1e3f", borderRadius: 16,
              padding: "48px 32px", textAlign: "center", marginBottom: 24,
              transition: "all 0.3s",
              ...(dragOver ? { borderColor: "#4f46e5", background: "#0f0f2e" } : {})
            }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
            >
              <div style={{ fontSize: 40, marginBottom: 12 }}>{processingFile ? "⚙️" : "📤"}</div>
              <div style={{ fontSize: 16, fontWeight: 600, color: "#a5b4fc", marginBottom: 8 }}>
                {processingFile ? "Processing document..." : "Drop documents here"}
              </div>
              <div style={{ fontSize: 13, color: "#4b5563", marginBottom: 20 }}>
                Supports PDF, TXT, MD, CSV files
              </div>
              {!processingFile && (
                <button onClick={() => fileInputRef.current?.click()}
                  style={{
                    background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
                    border: "none", borderRadius: 10, color: "white",
                    padding: "10px 24px", cursor: "pointer", fontFamily: "inherit",
                    fontSize: 14, fontWeight: 600
                  }}>
                  Browse Files
                </button>
              )}
              <input ref={fileInputRef} type="file" multiple accept=".pdf,.txt,.md,.csv"
                style={{ display: "none" }}
                onChange={e => handleFiles(e.target.files)} />
            </div>

            {documents.length > 0 && (
              <div>
                <div style={{ fontSize: 13, color: "#4b5563", marginBottom: 12, textTransform: "uppercase", letterSpacing: "1px" }}>
                  Loaded Documents
                </div>
                {documents.map((doc, i) => (
                  <div key={i} style={{
                    background: "#0d0d1f", border: "1px solid #1e1e3f", borderRadius: 12,
                    padding: "14px 18px", marginBottom: 10,
                    display: "flex", alignItems: "center", justifyContent: "space-between"
                  }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <div style={{
                        width: 36, height: 36, borderRadius: 8,
                        background: doc.type === "pdf" ? "#1e1a40" : "#0f1e2e",
                        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18
                      }}>
                        {doc.type === "pdf" ? "📕" : "📄"}
                      </div>
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 600, color: "#e2e8f0" }}>{doc.name}</div>
                        <div style={{ fontSize: 12, color: "#4b5563" }}>
                          {(doc.size / 1024).toFixed(1)} KB
                          {doc.chunks && ` • ${doc.chunks.length} chunks`}
                          {doc.type === "pdf" && " • PDF (native)"}
                        </div>
                      </div>
                    </div>
                    <button className="remove-btn" onClick={() => removeDocument(doc.name)}>✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Chat Tab */
          <div style={{ flex: 1, display: "flex", flexDirection: "column", paddingBottom: 0 }}>
            
            {/* Upload zone (inline, compact) */}
            {documents.length === 0 && (
              <div style={{
                background: "#0d0d1f", border: "2px dashed #1e1e3f", borderRadius: 14,
                padding: "28px", textAlign: "center", margin: "20px 0",
                cursor: "pointer", transition: "all 0.3s",
                ...(dragOver ? { borderColor: "#4f46e5" } : {})
              }}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <div style={{ fontSize: 32, marginBottom: 8 }}>📂</div>
                <div style={{ color: "#6366f1", fontSize: 14, fontWeight: 600 }}>Upload a document to get started</div>
                <div style={{ color: "#374151", fontSize: 12, marginTop: 4 }}>PDF, TXT, MD, CSV — drag & drop or click</div>
                <input ref={fileInputRef} type="file" multiple accept=".pdf,.txt,.md,.csv"
                  style={{ display: "none" }} onChange={e => handleFiles(e.target.files)} />
              </div>
            )}

            {/* Document chips */}
            {documents.length > 0 && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "14px 0 6px" }}>
                {documents.map((doc, i) => (
                  <div key={i} className="file-chip">
                    {doc.type === "pdf" ? "📕" : "📄"} {doc.name}
                    <button className="remove-btn" onClick={() => removeDocument(doc.name)}>✕</button>
                  </div>
                ))}
                <div className="file-chip" style={{ cursor: "pointer" }} onClick={() => fileInputRef.current?.click()}>
                  ＋ Add more
                </div>
                <input ref={fileInputRef} type="file" multiple accept=".pdf,.txt,.md,.csv"
                  style={{ display: "none" }} onChange={e => handleFiles(e.target.files)} />
              </div>
            )}

            {/* Messages */}
            <div style={{
              flex: 1, overflowY: "auto", padding: "10px 0 16px",
              display: "flex", flexDirection: "column", gap: 14,
              minHeight: documents.length > 0 ? 340 : 200
            }}>
              {messages.length === 0 && documents.length > 0 && (
                <div style={{ padding: "20px 0" }}>
                  <div style={{ fontSize: 13, color: "#374151", marginBottom: 12, textAlign: "center" }}>
                    💡 Try asking:
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    {suggestedQuestions.map((q, i) => (
                      <button key={i} className="suggest-btn" onClick={() => { setInput(q); textareaRef.current?.focus(); }}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg, i) => (
                <div key={i} className="msg-anim" style={{
                  display: "flex",
                  justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
                  gap: 10
                }}>
                  {msg.role === "assistant" && (
                    <div style={{
                      width: 32, height: 32, borderRadius: 8, flexShrink: 0, marginTop: 2,
                      background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: 14, boxShadow: "0 0 12px rgba(79,70,229,0.3)"
                    }}>🤖</div>
                  )}
                  <div style={{
                    maxWidth: "80%",
                    background: msg.role === "user"
                      ? "linear-gradient(135deg,#312e81,#4338ca)"
                      : "#0d0d1f",
                    border: msg.role === "user" ? "none" : "1px solid #1e1e3f",
                    borderRadius: msg.role === "user" ? "16px 4px 16px 16px" : "4px 16px 16px 16px",
                    padding: "12px 16px",
                    fontSize: 14, lineHeight: 1.6,
                    boxShadow: msg.role === "user" ? "0 4px 16px rgba(79,70,229,0.2)" : "none"
                  }}>
                    {msg.role === "assistant" ? (
                      <>
                        <p dangerouslySetInnerHTML={{ __html: formatContent(msg.content) }} />
                        {msg.chunksUsed > 0 && (
                          <div style={{
                            marginTop: 8, paddingTop: 8, borderTop: "1px solid #1e1e3f",
                            fontSize: 11, color: "#374151", display: "flex", alignItems: "center", gap: 4
                          }}>
                            🔍 Retrieved {msg.chunksUsed} relevant chunks via RAG
                          </div>
                        )}
                      </>
                    ) : (
                      <span>{msg.content}</span>
                    )}
                  </div>
                  {msg.role === "user" && (
                    <div style={{
                      width: 32, height: 32, borderRadius: 8, flexShrink: 0, marginTop: 2,
                      background: "#1e1e3f", display: "flex", alignItems: "center",
                      justifyContent: "center", fontSize: 14
                    }}>👤</div>
                  )}
                </div>
              ))}

              {loading && (
                <div className="msg-anim" style={{ display: "flex", gap: 10 }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: 8,
                    background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
                    display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14
                  }}>🤖</div>
                  <div style={{
                    background: "#0d0d1f", border: "1px solid #1e1e3f", borderRadius: "4px 16px 16px 16px",
                    padding: "16px", display: "flex", gap: 5, alignItems: "center"
                  }}>
                    <div className="dot" /><div className="dot" /><div className="dot" />
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div style={{
              position: "sticky", bottom: 0, paddingBottom: 20, paddingTop: 10,
              background: "linear-gradient(to top, #0a0a1a 80%, transparent)"
            }}>
              <div style={{
                background: "#0d0d1f", border: "1px solid #1e1e3f", borderRadius: 14,
                padding: "12px 14px", display: "flex", gap: 10, alignItems: "flex-end",
                boxShadow: "0 0 30px rgba(79,70,229,0.1)"
              }}>
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={documents.length > 0 ? "Ask anything about your documents..." : "Upload a document first..."}
                  disabled={loading}
                  rows={1}
                  style={{
                    flex: 1, background: "transparent", border: "none", color: "#e2e8f0",
                    fontSize: 14, fontFamily: "inherit", lineHeight: 1.6,
                    maxHeight: 120, minHeight: 24
                  }}
                />
                <button className="send-btn" onClick={sendMessage}
                  disabled={loading || !input.trim()}>
                  {loading ? "⏳" : "Send ➤"}
                </button>
              </div>
              <div style={{ textAlign: "center", fontSize: 11, color: "#1e293b", marginTop: 8 }}>
                RAG • Vector Retrieval • Claude AI
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

