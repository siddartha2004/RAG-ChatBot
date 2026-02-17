# Quick Deployment Guide

## 🚀 Fastest Way: Vercel (Recommended)

### Step 1: Install Vercel CLI
```bash
npm install -g vercel
```

### Step 2: Login to Vercel
```bash
vercel login
```

### Step 3: Deploy
```bash
vercel
```

### Step 4: Set Environment Variable
1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Select your project
3. Go to Settings → Environment Variables
4. Add: `VITE_ANTHROPIC_API_KEY` = `your_api_key`
5. Redeploy

## 📦 Alternative: Netlify

### Step 1: Install Netlify CLI
```bash
npm install -g netlify-cli
```

### Step 2: Login
```bash
netlify login
```

### Step 3: Deploy
```bash
netlify deploy --prod
```

### Step 4: Set Environment Variable
1. Go to [Netlify Dashboard](https://app.netlify.com)
2. Select your site
3. Go to Site settings → Environment variables
4. Add: `VITE_ANTHROPIC_API_KEY` = `your_api_key`
5. Redeploy

## 🔧 Before Deploying Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create .env file:**
   ```bash
   # Copy the example
   copy .env.example .env
   
   # Or on Mac/Linux:
   cp .env.example .env
   ```

3. **Add your API key to .env:**
   ```
   VITE_ANTHROPIC_API_KEY=sk-ant-api03-...
   ```

4. **Test locally:**
   ```bash
   npm run dev
   ```

5. **Build for production:**
   ```bash
   npm run build
   ```

## ⚠️ Important Notes

- **Never commit your `.env` file** - it's already in `.gitignore`
- **API keys are exposed** in client-side code (VITE_ prefix means they're bundled)
- For production, consider using a backend proxy to hide your API key
- Make sure your API key has proper rate limits and usage restrictions

## 🐛 Troubleshooting

**Build fails?**
- Make sure Node.js 18+ is installed: `node --version`
- Clear cache: `rm -rf node_modules package-lock.json && npm install`

**API errors?**
- Verify your API key is correct
- Check Anthropic API status: https://status.anthropic.com
- Ensure your API key has proper permissions

**Environment variable not working?**
- Restart dev server after changing `.env`
- In production, make sure env var is set in hosting platform
- Vite requires `VITE_` prefix for client-side variables

