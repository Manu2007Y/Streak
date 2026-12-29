import type { NextFunction, Request, Response } from 'express';
import { type AuthUser, getSessionUser, SESSION_COOKIE_NAME } from '../auth/session.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Attach authenticated user from HTTP-only session cookie if valid. */
export async function attachUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token === 'string' && token.length > 0) {
      const user = await getSessionUser(token);
      if (user) {
        req.user = user;
      }
    }
    next();
  } catch (err) {
    next(err);
  }
}

/** Require a valid logged-in user. */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  next();
}

/** Require an authenticated ADMIN user. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (req.user.role !== 'ADMIN') {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}

/** Basic Origin check for mutating requests to mitigate CSRF. */
export function csrfOriginCheck(req: Request, res: Response, next: NextFunction): void {
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (!mutating) {
    next();
    return;
  }

  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }

  const allowedOrigins = new Set([
    ...(process.env.FRONTEND_URL
      ? process.env.FRONTEND_URL.split(',').map((u) => u.trim().replace(/\/$/, ''))
      : ['http://localhost:5173']),
    'http://localhost:5173',
    'http://localhost:5174',
  ]);

  if (!allowedOrigins.has(origin)) {
    res.status(403).json({ error: 'Invalid request origin' });
    return;
  }

  next();
}
