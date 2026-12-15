# Deploying PayFlow to Render

This repository is configured for both **Render Blueprint (`render.yaml`)** and manual **Render Web Service** or **Render Static Site** deployment.

## Option 1: Deploy via Render Blueprint (`render.yaml`)
1. Push this repository to GitHub or GitLab.
2. In the Render Dashboard, choose **New + -> Blueprint** and connect your repository.
3. Render automatically reads `render.yaml`:
   - **Runtime**: Node 22 (`>=22.0.0`)
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start` (runs `node server.ts`, serving `dist/` with `/healthz` health check and SPA fallback)
   - **Health Check Path**: `/healthz`

## Option 2: Manual Render Web Service
If creating a Web Service manually in the Render Dashboard:
- **Root Directory**: Leave blank if files are at repo root, or set to your subfolder (e.g. `PAY`)
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start`
- **Health Check Path**: `/healthz`

## Option 3: Manual Render Static Site (Alternative)
If you prefer Render's Static Site hosting:
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `dist`
- **Rewrite Rule**: Source `/*` -> Destination `/index.html` (Action: `Rewrite`)

## Required Post-Deploy Firebase Setup
1. **Authorized Domains (for Google Sign-Up / Sign-In)**:
   - Open **Firebase Console** (`gen-lang-client-0179064099`) -> **Authentication** -> **Settings** -> **Authorized domains**.
   - Click **Add domain** and add your Render hostname (for example, `payflow-wallet.onrender.com`).
2. **Email/Password Sign-Up Provider**:
   - Open **Authentication** -> **Sign-in method** -> **Add new provider** -> **Email/Password** and toggle **Enable** on.
