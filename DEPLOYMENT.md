# Wizard's Gambit - Deployment Guide

## Option 1: Deploy to Render.com (Recommended - FREE)

Render.com supports WebSockets and has a generous free tier perfect for this game.

### Steps:

1. **Push your code to GitHub**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/wizards-gambit.git
   git push -u origin main
   ```

2. **Deploy to Render**
   - Go to https://render.com and sign up (free)
   - Click "New +" → "Web Service"
   - Connect your GitHub repository
   - Render will auto-detect the `render.yaml` file
   - Click "Create Web Service"
   - Your game will be live at: `https://wizards-gambit.onrender.com`

**Note:** Free tier on Render spins down after 15 minutes of inactivity. First load after inactivity takes ~30 seconds.

---

## Option 2: Deploy to Railway.app (FREE)

Railway also supports WebSockets and is very easy to use.

### Steps:

1. **Push code to GitHub** (same as above)

2. **Deploy to Railway**
   - Go to https://railway.app and sign up (free)
   - Click "New Project" → "Deploy from GitHub repo"
   - Select your repository
   - Railway will automatically detect it's a Node.js app
   - Click "Deploy"
   - Your game will be live at the provided Railway URL

**Note:** Railway free tier gives you $5/month credit (enough for this game).

---

## Option 3: Deploy to Fly.io (FREE)

Fly.io has a generous free tier and great WebSocket support.

### Steps:

1. **Install Fly CLI**
   ```bash
   curl -L https://fly.io/install.sh | sh
   ```

2. **Login and Deploy**
   ```bash
   fly auth login
   fly launch
   # Follow the prompts (choose a name, select region)
   fly deploy
   ```

3. **Your game will be live at:** `https://your-app-name.fly.dev`

---

## Option 4: Vercel (Frontend) + Railway (Backend)

If you specifically want to use Vercel:

### Steps:

1. **Deploy Backend to Railway** (follow Option 2)
   - Note the Railway URL (e.g., `https://wizards-gambit-production.up.railway.app`)

2. **Update client.js to use Railway backend**
   ```javascript
   // In public/client.js, change:
   const wsUrl = window.location.hostname === 'localhost'
       ? 'ws://localhost:3000'
       : 'wss://wizards-gambit.up.railway.app';
   ```

3. **Deploy Frontend to Vercel**
   ```bash
   npm install -g vercel
   vercel
   # Follow the prompts
   ```

---

## Environment Variables (if needed)

If you add any environment variables in the future, set them in:
- **Render:** Dashboard → Environment tab
- **Railway:** Dashboard → Variables tab
- **Fly.io:** `fly secrets set KEY=value`

---

## Free Tier Comparison

| Platform | Free Tier             | WebSocket Support | Auto-Sleep   |
| -------- | --------------------- | ----------------- | ------------ |
| Render   | 750 hours/month       | ✅ Yes             | After 15 min |
| Railway  | $5/month credit       | ✅ Yes             | No           |
| Fly.io   | 3 VMs, 160GB transfer | ✅ Yes             | No           |
| Vercel   | Unlimited             | ❌ No              | N/A          |

---

## Recommended: Render.com

For this game, **Render.com** is the easiest option:
- Zero configuration needed (uses render.yaml)
- Free tier is sufficient
- WebSocket support works out of the box
- Easy to set up with GitHub

Just push to GitHub and connect to Render - done in 2 minutes! 🚀
