import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { JWT_SECRET, JWT_ALGORITHM } from '../config';
import { db, schema } from '../db';
import { isSessionActive } from '../services/sessions';

export interface AuthUser {
  id: string;
  username: string;
  isAdmin: boolean;
  isTemporary: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- how Express request types are augmented
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.substring(7);
  let payload: { id: string; tokenVersion?: number; familyId?: string };
  try {
    payload = jwt.verify(token, JWT_SECRET, { algorithms: [JWT_ALGORITHM] }) as typeof payload;
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }

  // Use current DB state rather than token claims, so revocations and role changes apply immediately
  const user = db.select({
    id: schema.users.id,
    username: schema.users.username,
    isAdmin: schema.users.isAdmin,
    isTemporary: schema.users.isTemporary,
    tokenVersion: schema.users.tokenVersion,
    disabledAt: schema.users.disabledAt,
  }).from(schema.users).where(eq(schema.users.id, payload.id)).get();

  if (!user || user.disabledAt || user.tokenVersion !== payload.tokenVersion
    || !payload.familyId || !isSessionActive(user.id, payload.familyId)) {
    res.status(401).json({ error: 'Invalid or expired token' });
    return;
  }

  req.user = {
    id: user.id,
    username: user.username,
    isAdmin: user.isAdmin,
    isTemporary: user.isTemporary,
  };
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user?.isAdmin) {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}

export function requireSetupComplete(req: Request, res: Response, next: NextFunction): void {
  if (req.user?.isTemporary) {
    res.status(403).json({ error: 'Account setup required', code: 'SETUP_REQUIRED' });
    return;
  }
  next();
}
