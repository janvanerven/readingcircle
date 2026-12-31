import { eq } from 'drizzle-orm';
import { REMINDER_DAYS, type TechnicalEmailSettings, type TechnicalGeneralSettings, type UpdateEmailSettingsRequest } from '@readingcircle/shared';
import { APP_TIMEZONE, APP_URL } from '../config';
import { db, schema } from '../db';
import { AppError } from '../middleware/error';

/**
 * Settings a Technical Admin changes in the app. What is saved here wins over the environment, so
 * an installation set up with environment variables keeps working until someone saves something.
 *
 * The mail server is taken as a whole from one of the two: a host from here with a password from
 * the environment would be a combination nobody chose.
 */
export const EMAIL_SETTINGS_KEY = 'settings.email';
const GENERAL_SETTINGS_KEY = 'settings.general';

export function getMeta<T>(key: string): T | null {
  const row = db.select({ value: schema.appMeta.value }).from(schema.appMeta).where(eq(schema.appMeta.key, key)).get();
  return row ? JSON.parse(row.value) as T : null;
}

export function setMeta(key: string, value: unknown): void {
  const text = JSON.stringify(value);
  db.insert(schema.appMeta).values({ key, value: text })
    .onConflictDoUpdate({ target: schema.appMeta.key, set: { value: text } }).run();
}

export function deleteMeta(key: string): boolean {
  return db.delete(schema.appMeta).where(eq(schema.appMeta.key, key)).run().changes > 0;
}

export interface MailServer {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

const DEFAULT_FROM = 'noreply@readingcircle.local';

function environmentMailServer(): MailServer | null {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST) return null;
  return {
    host: SMTP_HOST,
    port: parseInt(SMTP_PORT || '587', 10),
    secure: SMTP_SECURE === 'true',
    user: SMTP_USER || '',
    pass: SMTP_PASS || '',
    from: SMTP_FROM || DEFAULT_FROM,
  };
}

const savedMailServer = () => getMeta<MailServer>(EMAIL_SETTINGS_KEY);

/** The mail server in use, or null when the app cannot send email. */
export function getMailServer(): MailServer | null {
  return savedMailServer() ?? environmentMailServer();
}

export function describeEmailSettings(): TechnicalEmailSettings {
  const saved = savedMailServer();
  const environment = environmentMailServer();
  const server = saved ?? environment;
  return {
    source: saved ? 'app' : environment ? 'environment' : 'none',
    environmentAvailable: !!environment,
    host: server?.host ?? '',
    port: server?.port ?? 587,
    secure: server?.secure ?? false,
    user: server?.user ?? '',
    hasPassword: !!server?.pass,
    from: server?.from ?? '',
  };
}

export function saveEmailSettings({ password, ...settings }: UpdateEmailSettingsRequest): void {
  const current = getMailServer();
  let pass = password || '';
  if (!pass && settings.user && current?.pass) {
    // A password goes to the server and account it was entered for, never along to another one
    if (current.host !== settings.host || current.user !== settings.user) {
      throw new AppError(400, 'Enter the password again: the mail server or the username has changed', 'PASSWORD_NEEDED');
    }
    pass = current.pass;
  }
  setMeta(EMAIL_SETTINGS_KEY, { ...settings, pass: settings.user ? pass : '' } satisfies MailServer);
}

/** Back to the mail server from the environment, or to none. */
export function forgetEmailSettings(): void {
  deleteMeta(EMAIL_SETTINGS_KEY);
}

export function getGeneralSettings(): TechnicalGeneralSettings {
  return {
    appUrl: APP_URL,
    timeZone: APP_TIMEZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    remindersEnabled: true,
    reminderDays: REMINDER_DAYS.default,
    ...getMeta<Partial<TechnicalGeneralSettings>>(GENERAL_SETTINGS_KEY),
  };
}

export function saveGeneralSettings(settings: TechnicalGeneralSettings): void {
  setMeta(GENERAL_SETTINGS_KEY, settings);
}
