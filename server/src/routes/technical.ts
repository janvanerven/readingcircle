import { Router, Request, Response, NextFunction } from 'express';
import { rateLimit } from 'express-rate-limit';
import { REMINDER_DAYS, type TechnicalStatusResponse } from '@readingcircle/shared';
import { AppError } from '../middleware/error';
import { SETUP_SESSION_TTL_MS, endSetupSession, getSetupSession, signInWithCode } from '../services/backupCode';
import { sendTestEmail } from '../services/email';
import {
  describeEmailSettings, forgetEmailSettings, getGeneralSettings, getMailServer, saveEmailSettings, saveGeneralSettings,
} from '../services/settings';
import { parseBody, text, z } from '../utils/body';
import { isValidEmail } from '../utils/validation';

/**
 * Technical settings, for a set-up session opened with a backup code and for nobody else. Members
 * who are admin cannot reach them: whoever decides where email goes also receives everyone's
 * password reset links.
 */
export const technicalRoutes = Router();

const COOKIE = 'setupSession';
// Only sent here, so a set-up session means nothing to the rest of the API
const COOKIE_PATH = '/api/technical';

const codeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many attempts, please try again later' },
});

technicalRoutes.post('/login', codeLimiter, (req: Request, res: Response, next: NextFunction) => {
  try {
    const { code } = parseBody(req, { code: text.max(100) }, 'Enter the backup code');
    const result = signInWithCode(code, req.ip ?? 'unknown');
    if (result === 'locked') throw new AppError(429, 'Too many wrong codes. Try again in 15 minutes.', 'LOCKED');
    if (result === 'wrong') throw new AppError(400, 'This code is wrong, used or expired. Ask for a new one on the server.', 'WRONG_CODE');
    res.cookie(COOKIE, result.token, {
      httpOnly: true,
      sameSite: 'strict',
      // Follows this visit rather than APP_URL: the code must also work over plain http when the proxy is down
      secure: req.secure || !!req.headers.origin?.startsWith('https://'),
      maxAge: SETUP_SESSION_TTL_MS,
      path: COOKIE_PATH,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

technicalRoutes.post('/logout', (req: Request, res: Response) => {
  endSetupSession(req.cookies?.[COOKIE]);
  res.clearCookie(COOKIE, { path: COOKIE_PATH });
  res.json({ ok: true });
});

technicalRoutes.use((req: Request, _res: Response, next: NextFunction) => {
  next(getSetupSession(req.cookies?.[COOKIE]) ? undefined : new AppError(401, 'Sign in with a backup code first', 'CODE_REQUIRED'));
});

function status(req: Request): TechnicalStatusResponse {
  const session = getSetupSession(req.cookies[COOKIE])!;
  return {
    sessionExpiresAt: new Date(session.expiresAt).toISOString(),
    previousSignIn: session.previousSignIn,
    email: describeEmailSettings(),
    general: getGeneralSettings(),
  };
}

const logChange = (req: Request, what: string) => console.log(`Technical Admin: ${what} changed from ${req.ip}`);

technicalRoutes.get('/', (req: Request, res: Response) => {
  res.json(status(req));
});

const trimmed = (max: number, message: string) => z.string({ error: message }).trim().max(max, message);
const FROM_MESSAGE = 'Enter a sender address, such as circle@example.com or Reading Circle <circle@example.com>';

/** "circle@example.com" or "Reading Circle <circle@example.com>" */
function isSender(value: string): boolean {
  if (/[\r\n]/.test(value)) return false;
  const named = /^[^<>]*<([^<>]+)>$/.exec(value);
  return isValidEmail(named ? named[1]! : value);
}

technicalRoutes.put('/email', (req: Request, res: Response, next: NextFunction) => {
  try {
    saveEmailSettings(parseBody(req, {
      host: trimmed(253, 'Enter the address of the mail server').regex(/^[a-zA-Z0-9.:_-]+$/, 'Enter the address of the mail server, such as smtp.example.com'),
      port: z.number({ error: 'Enter a port number' }).int('Enter a port number').min(1, 'Enter a port number').max(65535, 'Enter a port number'),
      secure: z.boolean({ error: 'Choose how the connection is secured' }),
      user: trimmed(254, 'The username is too long'),
      password: z.string().max(500, 'The password is too long').optional(),
      from: trimmed(254, FROM_MESSAGE).refine(isSender, FROM_MESSAGE),
    }));
    logChange(req, 'the mail server');
    res.json(status(req));
  } catch (err) {
    next(err);
  }
});

technicalRoutes.delete('/email', (req: Request, res: Response) => {
  forgetEmailSettings();
  logChange(req, 'the mail server');
  res.json(status(req));
});

technicalRoutes.post('/email/test', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { to } = parseBody(req, { to: z.string().trim().refine(isValidEmail) }, 'Enter a full email address, such as sanne@example.com');
    if (!getMailServer()) throw new AppError(400, 'Save a mail server first');
    try {
      await sendTestEmail(to);
    } catch (err) {
      // What the mail server said is the one thing that helps to put it right
      throw new AppError(502, err instanceof Error ? err.message : 'The mail server refused the message', 'MAIL_FAILED');
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function isWebAddress(value: string): boolean {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !url.search && !url.hash && !url.username;
  } catch {
    return false;
  }
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const DAYS_MESSAGE = `Choose between ${REMINDER_DAYS.min} and ${REMINDER_DAYS.max} days`;

technicalRoutes.put('/general', (req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = parseBody(req, {
      appUrl: trimmed(500, 'The address is too long').refine(isWebAddress, 'Enter a full address, such as https://readingcircle.example.com'),
      timeZone: trimmed(100, 'Unknown time zone').min(1, 'Unknown time zone').refine(isTimeZone, 'Unknown time zone. Use a name such as Europe/Amsterdam.'),
      remindersEnabled: z.boolean({ error: 'Choose whether reminders are sent' }),
      reminderDays: z.number({ error: DAYS_MESSAGE }).int(DAYS_MESSAGE).min(REMINDER_DAYS.min, DAYS_MESSAGE).max(REMINDER_DAYS.max, DAYS_MESSAGE),
    });
    saveGeneralSettings({ ...settings, appUrl: settings.appUrl.replace(/\/+$/, '') });
    logChange(req, 'the general settings');
    res.json(status(req));
  } catch (err) {
    next(err);
  }
});
