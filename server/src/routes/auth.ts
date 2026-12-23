import { Router, Request, Response, NextFunction, CookieOptions } from 'express';
import { randomUUID } from 'crypto';
import { rateLimit } from 'express-rate-limit';
import {
  createPasswordReset, login, refreshAccessToken, registerWithInvitation, setupAccount, signAccessToken, toSessionUser,
  validateInvitation,
} from '../services/auth';
import { authenticate, requireSetupComplete } from '../middleware/auth';
import { APP_USES_HTTPS } from '../config';
import { db, schema, sqlite } from '../db';
import { eq, and, sql } from 'drizzle-orm';
import { hashPassword, verifyPassword, validatePassword } from '../utils/password';
import { generateMagicLinkToken } from '../utils/tokens';
import { isValidUsername, isValidEmail, isNonEmptyString } from '../utils/validation';
import { AppError } from '../middleware/error';
import { isSmtpConfigured, sendPasswordResetEmail } from '../services/email';
import { REFRESH_SESSION_TTL_MS, createSession, revokeSession, revokeUserSessions } from '../services/sessions';

export const authRoutes = Router();

const REFRESH_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  sameSite: 'strict',
  secure: APP_USES_HTTPS,
  maxAge: REFRESH_SESSION_TTL_MS,
  // Covers /logout and /username too, which revoke the current session
  path: '/api/auth',
};

// Older versions used this narrower path. Browsers send that cookie first, so a
// leftover one would shadow the current cookie on /refresh.
const LEGACY_REFRESH_COOKIE_PATH = '/api/auth/refresh';

function setRefreshCookie(res: Response, refreshToken: string): void {
  res.clearCookie('refreshToken', { path: LEGACY_REFRESH_COOKIE_PATH });
  res.cookie('refreshToken', refreshToken, REFRESH_COOKIE_OPTIONS);
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts, please try again later' },
});

// Refresh runs on every page load and token expiry, so it needs a looser limit
const refreshLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { error: 'Too many requests, please try again later' },
});

authRoutes.post('/login', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, password } = req.body;
    if (!isNonEmptyString(username) || !isNonEmptyString(password)) {
      res.status(400).json({ error: 'Username and password are required' });
      return;
    }
    const result = await login(username, password);
    setRefreshCookie(res, result.refreshToken);
    res.json({ accessToken: result.accessToken, user: result.user });
  } catch (err) {
    next(err);
  }
});

// A6: Rate limit on /refresh
authRoutes.post('/refresh', refreshLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = req.cookies?.refreshToken;
    if (!token) {
      res.status(401).json({ error: 'No refresh token' });
      return;
    }
    const result = await refreshAccessToken(token);
    setRefreshCookie(res, result.refreshToken);
    res.json({ accessToken: result.accessToken, user: result.user });
  } catch (err) {
    next(err);
  }
});

// A6: Rate limit on /setup
authRoutes.post('/setup', authLimiter, authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.isTemporary) {
      res.status(400).json({ error: 'Account setup already completed' });
      return;
    }
    const { username, password, email } = req.body;
    if (!isNonEmptyString(username) || !isNonEmptyString(password) || !isNonEmptyString(email)) {
      res.status(400).json({ error: 'Username, password, and email are required' });
      return;
    }
    const result = await setupAccount(req.user.id, username, password, email);
    setRefreshCookie(res, result.refreshToken);
    res.json({ accessToken: result.accessToken, user: result.user });
  } catch (err) {
    next(err);
  }
});

authRoutes.get('/invitation/:token', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await validateInvitation(req.params.token as string);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRoutes.post('/register', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token, username, password, locale } = req.body;
    if (!isNonEmptyString(token) || !isNonEmptyString(username) || !isNonEmptyString(password)) {
      res.status(400).json({ error: 'Token, username, and password are required' });
      return;
    }
    const result = await registerWithInvitation(token, username, password, locale === 'nl' ? 'nl' : 'en');
    setRefreshCookie(res, result.refreshToken);
    res.json({ accessToken: result.accessToken, user: result.user });
  } catch (err) {
    next(err);
  }
});

// Works without a valid access token: the cookie identifies the session to revoke
authRoutes.post('/logout', (req: Request, res: Response) => {
  revokeSession(req.cookies?.refreshToken);
  res.clearCookie('refreshToken', { path: LEGACY_REFRESH_COOKIE_PATH });
  res.clearCookie('refreshToken', { path: REFRESH_COOKIE_OPTIONS.path });
  res.json({ ok: true });
});

authRoutes.get('/me', authenticate, (req: Request, res: Response) => {
  res.json({ user: req.user });
});

// Change username — B3: wrapped in transaction
authRoutes.patch('/username', authenticate, requireSetupComplete, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { newUsername: rawUsername, currentPassword } = req.body;
    if (!isNonEmptyString(rawUsername) || !isNonEmptyString(currentPassword)) {
      res.status(400).json({ error: 'New username and current password are required' });
      return;
    }

    const newUsername = rawUsername.trim();

    if (!isValidUsername(newUsername)) {
      throw new AppError(400, 'Username must be 2-30 characters: letters, numbers, spaces, hyphens, underscores. Must start and end with a letter or number.');
    }

    const user = db.select().from(schema.users).where(eq(schema.users.id, req.user!.id)).get();
    if (!user) throw new AppError(404, 'User not found');

    if (newUsername.toLowerCase() === user.username.toLowerCase()) {
      throw new AppError(400, 'New username is the same as your current one');
    }

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) throw new AppError(400, 'Current password is incorrect');

    const changeName = sqlite.transaction(() => {
      const existing = db.select().from(schema.users).where(sql`lower(${schema.users.username}) = ${newUsername.toLowerCase()}`).get();
      if (existing && existing.id !== req.user!.id) {
        throw new AppError(400, 'Username already taken');
      }

      const now = new Date().toISOString();
      db.update(schema.users)
        .set({ username: newUsername, updatedAt: now })
        .where(eq(schema.users.id, req.user!.id))
        .run();
    });

    changeName();

    const authUser = toSessionUser({ ...user, username: newUsername });
    revokeSession(req.cookies?.refreshToken);
    const { refreshToken, familyId } = createSession(user.id);
    const accessToken = signAccessToken(authUser, user.tokenVersion, familyId);

    setRefreshCookie(res, refreshToken);
    res.json({ accessToken, user: authUser });
  } catch (err) {
    next(err);
  }
});

// Change password — A2: increment tokenVersion
authRoutes.patch('/password', authenticate, requireSetupComplete, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!isNonEmptyString(currentPassword) || !isNonEmptyString(newPassword)) {
      res.status(400).json({ error: 'Current password and new password are required' });
      return;
    }

    const user = db.select().from(schema.users).where(eq(schema.users.id, req.user!.id)).get();
    if (!user) throw new AppError(404, 'User not found');

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    // 400, not 401: the client treats 401 as an expired session
    if (!valid) throw new AppError(400, 'Current password is incorrect');

    const validationError = validatePassword(newPassword);
    if (validationError) throw new AppError(400, validationError);

    const passwordHash = await hashPassword(newPassword);
    const now = new Date().toISOString();

    const tokenVersion = user.tokenVersion + 1;

    db.update(schema.users)
      .set({ passwordHash, tokenVersion, updatedAt: now })
      .where(eq(schema.users.id, req.user!.id))
      .run();

    // Keep the current session alive with tokens for the new version
    const authUser = toSessionUser(user);
    revokeUserSessions(user.id);
    const { refreshToken, familyId } = createSession(user.id);
    const accessToken = signAccessToken(authUser, tokenVersion, familyId);

    setRefreshCookie(res, refreshToken);
    res.json({ ok: true, accessToken, user: authUser });
  } catch (err) {
    next(err);
  }
});

// Change locale
authRoutes.patch('/locale', authenticate, requireSetupComplete, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { locale } = req.body;
    const supportedLocales = ['en', 'nl'];

    if (!locale || !supportedLocales.includes(locale)) {
      res.status(400).json({ error: 'Locale must be one of: en, nl' });
      return;
    }

    const now = new Date().toISOString();
    db.update(schema.users)
      .set({ locale, updatedAt: now })
      .where(eq(schema.users.id, req.user!.id))
      .run();

    res.json({ ok: true, locale });
  } catch (err) {
    next(err);
  }
});

// Change email address
authRoutes.patch('/email', authenticate, requireSetupComplete, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { newEmail, currentPassword } = req.body;
    if (!isNonEmptyString(newEmail) || !isNonEmptyString(currentPassword)) {
      res.status(400).json({ error: 'New email address and current password are required' });
      return;
    }
    const email = newEmail.toLowerCase().trim();
    if (!isValidEmail(email)) throw new AppError(400, 'A valid email address is required');

    const user = db.select().from(schema.users).where(eq(schema.users.id, req.user!.id)).get();
    if (!user) throw new AppError(404, 'User not found');
    if (email === user.email) throw new AppError(400, 'New email address is the same as your current one');

    // 400, not 401: the client treats 401 as an expired session
    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) throw new AppError(400, 'Current password is incorrect');

    sqlite.transaction(() => {
      const taken = db.select({ id: schema.users.id }).from(schema.users)
        .where(sql`lower(${schema.users.email}) = ${email}`).get();
      if (taken && taken.id !== user.id) throw new AppError(400, 'Email already in use');

      db.update(schema.users)
        .set({ email, updatedAt: new Date().toISOString() })
        .where(eq(schema.users.id, user.id))
        .run();
      // A reset link mailed to the old address must not open the account any more
      db.delete(schema.passwordResetTokens).where(eq(schema.passwordResetTokens.userId, user.id)).run();
    })();

    res.json({ ok: true, user: toSessionUser({ ...user, email }) });
  } catch (err) {
    next(err);
  }
});

// What the pages before login need to know about this installation
authRoutes.get('/config', (_req: Request, res: Response) => {
  res.json({ emailEnabled: isSmtpConfigured() });
});

// Forgot password — A11: email normalization, B3: transaction
authRoutes.post('/forgot-password', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { email } = req.body;
    if (!isNonEmptyString(email) || !isValidEmail(email)) {
      // Always return 200 to prevent enumeration
      res.json({ ok: true });
      return;
    }

    const normalizedEmail = email.toLowerCase().trim();
    const user = db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${normalizedEmail}`).get();
    if (user && !user.disabledAt) {
      const { token } = createPasswordReset(user.id);
      // Send in the background: response time and SMTP failures must not reveal whether the email is known
      sendPasswordResetEmail(normalizedEmail, token, user.locale).catch((err) => {
        console.error('Failed to send password reset email:', err);
      });
    }

    // Always return 200
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Reset password with token — A2: increment tokenVersion
authRoutes.post('/reset-password', authLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { token, password } = req.body;
    if (!isNonEmptyString(token) || !isNonEmptyString(password)) {
      res.status(400).json({ error: 'Token and password are required' });
      return;
    }

    const validationError = validatePassword(password);
    if (validationError) throw new AppError(400, validationError);

    // Hash password before transaction (async operation)
    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();

    // Use a synchronous transaction to prevent TOCTOU race on token use
    const resetPassword = sqlite.transaction(() => {
      const resetToken = db.select().from(schema.passwordResetTokens).where(eq(schema.passwordResetTokens.token, token)).get();
      if (!resetToken) throw new AppError(400, 'Invalid or expired reset link');
      if (resetToken.usedAt) throw new AppError(400, 'This reset link has already been used');
      if (new Date(resetToken.expiresAt) < new Date()) throw new AppError(400, 'This reset link has expired');

      const account = db.select({ disabledAt: schema.users.disabledAt }).from(schema.users).where(eq(schema.users.id, resetToken.userId)).get();
      if (!account || account.disabledAt) throw new AppError(400, 'Invalid or expired reset link');

      // Mark token used first to prevent concurrent use
      db.update(schema.passwordResetTokens)
        .set({ usedAt: now })
        .where(eq(schema.passwordResetTokens.id, resetToken.id))
        .run();

      // A2: Increment tokenVersion to invalidate existing refresh tokens
      db.update(schema.users)
        .set({
          passwordHash,
          tokenVersion: sql`${schema.users.tokenVersion} + 1`,
          updatedAt: now,
        })
        .where(eq(schema.users.id, resetToken.userId))
        .run();
      revokeUserSessions(resetToken.userId);
    });

    resetPassword();
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
