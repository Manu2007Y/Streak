# Deploying Streak (Supabase + Render + Vercel)

## 1. Database on Supabase
1. Create a new project in [Supabase](https://supabase.com).
2. Go to **Project Settings -> Database -> Connection string -> URI** and select **Session pooler** (port `5432`) or **Direct connection** (`5432`).
   - Example: `postgresql://postgres.[ref]:[PASSWORD]@aws-0-[region].pooler.supabase.com:5432/postgres?sslmode=require`
3. From your local machine (or Render Shell), push the schema and seed the admin account:
   ```bash
   cd backend
   DATABASE_URL="YOUR_SUPABASE_URI" npx prisma db push
   DATABASE_URL="YOUR_SUPABASE_URI" ADMIN_USERNAME="admin" ADMIN_PASSWORD="STRONG_PASSWORD" npm run seed:admin
   ```

## 2. Backend on Render
1. Create a **New Web Service** on [Render](https://render.com) connected to your GitHub repo.
2. Settings:
   - **Root Directory:** `backend`
   - **Build Command:** `npm ci && npx prisma generate && npm run build`
   - **Start Command:** `npm start`
3. Environment Variables:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = your Supabase URI
   - `SESSION_SECRET` = a long random string (`openssl rand -hex 32`)
   - `FRONTEND_URL` = your Vercel URL (e.g. `https://streak-app.vercel.app`) — set/update this after Step 3
   - `COOKIE_SAME_SITE` = `none` (required for cross-origin Vercel -> Render cookies over HTTPS)
4. Verify `https://<your-render-service>.onrender.com/health` returns `{"status":"ok","db":"connected"}`.

## 3. Frontend on Vercel
1. Import your GitHub repo on [Vercel](https://vercel.com).
2. Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Environment Variable:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com/api`
4. Deploy, copy your Vercel URL (e.g. `https://streak-app.vercel.app`), and paste it into Render's `FRONTEND_URL` env var (no trailing slash).

## 4. Backups
- Supabase provides automated daily backups on paid plans, or run `./scripts/backup.sh` with `DATABASE_URL` set to your Supabase URI.
