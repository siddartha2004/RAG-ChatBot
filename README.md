# DocMind RAG - AI Document Intelligence

A modern React-based RAG (Retrieval-Augmented Generation) chatbot that allows you to upload documents and ask questions about them using Claude AI.

## Features

- 📄 **Document Upload**: Support for PDF, TXT, MD, and CSV files
- 🔍 **RAG System**: Intelligent chunking and retrieval of relevant document sections
- 💬 **Interactive Chat**: Natural language Q&A interface
- 🎨 **Modern UI**: Beautiful, responsive design with dark theme
- ⚡ **Fast**: Built with Vite for optimal performance

## Prerequisites

- Node.js 18+ and npm
- Anthropic Claude API key ([Get one here](https://console.anthropic.com/))

## Local Development

1. **Clone and install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   Create a `.env` file in the project root and add your Anthropic API key:
   ```
   ANTHROPIC_API_KEY=your_actual_api_key_here
   ```

3. **Start the development server:**
   ```bash
   npm run dev
   ```

4. **Open your browser:**
   Navigate to `http://localhost:3000`

## Building for Production

```bash
npm run build
```

The production build will be in the `dist/` directory.

## Deployment

### Option 1: Deploy to Vercel (Recommended)

1. **Install Vercel CLI:**
   ```bash
   npm i -g vercel
   ```

2. **Deploy:**
   ```bash
   vercel
   ```

3. **Set environment variable in Vercel dashboard:**
   - Go to your project settings
   - Add `ANTHROPIC_API_KEY` with your API key
   - Redeploy

**Or use the Vercel web interface:**
- Push your code to GitHub
- Import the repository in [Vercel](https://vercel.com)
- Add `ANTHROPIC_API_KEY` in project settings
- Deploy!

### Option 2: Deploy to Netlify

1. **Install Netlify CLI:**
   ```bash
   npm i -g netlify-cli
   ```

2. **Deploy:**
   ```bash
   netlify deploy --prod
   ```

3. **Set environment variable in Netlify dashboard:**
   - Go to Site settings → Environment variables
   - Add `ANTHROPIC_API_KEY` with your API key
   - Redeploy

**Or use the Netlify web interface:**
- Push your code to GitHub
- Import the repository in [Netlify](https://netlify.com)
- Add `ANTHROPIC_API_KEY` in site settings
- Deploy!

### Option 3: Deploy to GitHub Pages

1. **Install gh-pages:**
   ```bash
   npm install --save-dev gh-pages
   ```

2. **Add to package.json scripts:**
   ```json
   "predeploy": "npm run build",
   "deploy": "gh-pages -d dist"
   ```

3. **Deploy:**
   ```bash
   npm run deploy
   ```

**Note:** For GitHub Pages, you'll need to set environment variables differently since client-side env vars are exposed. Consider using a backend proxy for API keys.

### Option 4: Deploy to Any Static Host

1. **Build the project:**
   ```bash
   npm run build
   ```

2. **Upload the `dist/` folder** to your hosting provider (AWS S3, Cloudflare Pages, etc.)

3. **Set environment variables** according to your hosting provider's method

## Important Security Note

⚠️ **API Key Security**: Never expose your Anthropic API key in client-side code. This project uses a serverless API route (`/api/chat`) so the key stays on the server. For production applications, consider:

- Using a backend proxy/API route to hide your API key
- Implementing rate limiting
- Adding authentication/authorization
- Using environment-specific API keys with restricted permissions

## Project Structure

```
.
├── src/
│   ├── App.jsx          # Main RAG chatbot component
│   ├── main.jsx         # React entry point
│   └── index.css        # Global styles
├── index.html           # HTML template
├── vite.config.js       # Vite configuration
├── package.json         # Dependencies and scripts
├── vercel.json          # Vercel deployment config
├── netlify.toml         # Netlify deployment config
└── README.md           # This file
```

## How It Works

1. **Document Processing**: Uploaded documents are chunked into overlapping segments
2. **RAG Retrieval**: When you ask a question, relevant chunks are retrieved using TF-IDF scoring
3. **Context Building**: Retrieved chunks are combined with your question
4. **AI Response**: Claude AI generates answers based on the retrieved context

## Troubleshooting

- **API Key Error**: Make sure `ANTHROPIC_API_KEY` is set correctly (in Vercel/Netlify env vars)
- **Build Fails**: Ensure Node.js 18+ is installed
- **CORS Issues**: The Anthropic API should work from browsers, but check your API key permissions

## License

MIT License - Copyright (c) 2024 gownivallasiddartha

## Author

**gownivallasiddartha**
- Email: gownivallasiddartha143@gmail.com

## Support

For issues or questions, please open an issue on GitHub.

