export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const apiKey = process.env.ANTHROPIC_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Server API key not configured. Please set ANTHROPIC_API_KEY in your Vercel project environment variables.",
      });
    }

    const { system, messages, model = "claude-3-5-sonnet-20241022", max_tokens = 1000 } = req.body || {};

    if (!system || !messages) {
      return res.status(400).json({
        error: "Request body must include 'system' and 'messages'.",
      });
    }

    const anthropicRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens,
        system,
        messages,
      }),
    });

    const data = await anthropicRes.json().catch(() => ({}));

    if (!anthropicRes.ok) {
      const message =
        data?.error?.message ||
        `Anthropic API error: ${anthropicRes.status} ${anthropicRes.statusText}`;
      return res.status(anthropicRes.status).json({ error: message });
    }

    return res.status(200).json(data);
  } catch (err) {
    console.error("Error in /api/chat:", err);
    return res.status(500).json({
      error: err.message || "Unexpected server error while calling Anthropic API.",
    });
  }
}


