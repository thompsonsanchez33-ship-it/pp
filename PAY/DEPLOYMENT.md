# Deploying PayFlow to Render

PayFlow runs as a standalone full-stack Node 22 + Express + Vite/React application with zero external database or Firebase setup required.

## Option 1: Deploy via Render Blueprint (`render.yaml`)
1. Push this repository to GitHub or GitLab.
2. In the Render Dashboard, choose **New + -> Blueprint** and connect your repository.
3. Render automatically reads `render.yaml`:
   - **Runtime**: Node 22 (`>=22.0.0`)
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start` (runs `node server.ts`, serving `dist/`, `/api/*` auth & payment routes, and `/healthz`)
   - **Health Check Path**: `/healthz`

## Option 2: Manual Render Web Service
If creating a Web Service manually in the Render Dashboard:
- **Root Directory**: Leave blank if files are at repo root, or set to your subfolder (e.g. `PAY`)
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm start`
- **Health Check Path**: `/healthz`

## Optional Production Persistence & Session Settings
- **`SESSION_SECRET`**: Set a random secret in Render **Environment** so signed login tokens remain valid across server restarts.
- **Persistent Disk (Optional)**: Account records and ledger data are stored atomically in `./data/payflow-store.json`. On Render free instances, the filesystem resets on fresh redeploys; mount a Render Disk at `/opt/render/project/src/PAY/data` (or `./data`) on paid plans to persist data across deploys.
