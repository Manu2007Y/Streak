# Deploying Streak

## 1. Environment Variables (`backend/.env`)
```env
NODE_ENV=production
PORT=3001
DATABASE_URL="postgresql://streak:STRONG_PASSWORD@localhost:5432/streak?schema=public"
SESSION_SECRET="64-char-random-secret"
FRONTEND_URL="https://streak.yourdomain.com"
ADMIN_USERNAME="admin"
ADMIN_PASSWORD="STRONG_ADMIN_PASSWORD"
```

## 2. Build & Database Setup
```bash
# Install & build frontend
cd frontend && npm ci && npm run build

# Install, push schema, seed admin & build backend
cd ../backend && npm ci
npx prisma db push
npm run seed:admin
npm run build
```

## 3. Run Single-Origin Server
When `NODE_ENV=production`, the backend serves `frontend/dist` and mounts all API routes under `/api/*`:
```bash
cd backend && NODE_ENV=production npm start
```
Put Nginx or Caddy in front with HTTPS (required for `Secure` HTTP-only session cookies). `app.set('trust proxy', 1)` is already enabled.

## 4. Verify 5:30 a.m. IST Reset
- `5:30 a.m. IST` is `00:00:00 UTC`.
- The server runs `closePendingDays` and `lockCompletedPeriods` on startup, every 5 minutes, and on `/home` / `/leaderboards` requests.
- Check `GET /api/health` returns `{"status":"ok","db":"connected"}`.

## 5. Automated Daily Backups
```bash
chmod +x scripts/backup.sh scripts/restore.sh
./scripts/backup.sh
```
Add a daily cron job (e.g. `0 1 * * * /path/to/Streak/scripts/backup.sh`).
To test or restore a backup:
```bash
./scripts/restore.sh backups/streak_YYYYMMDD_HHMMSS.sql.gz "postgresql://user:pass@localhost:5432/streak_test"
```
