function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Required environment variable ${name} is not set. Set it to a long random string, or set NODE_ENV=development to use insecure built-in secrets for local development.`,
    );
  }
  return value;
}

const isProduction = process.env.NODE_ENV === 'production';
const isDevelopment = process.env.NODE_ENV === 'development';

// Only an explicit NODE_ENV=development allows fallback secrets for convenience
export const JWT_SECRET = isDevelopment
  ? (process.env.JWT_SECRET || 'dev-secret-change-me')
  : requireEnv('JWT_SECRET');

export const JWT_REFRESH_SECRET = isDevelopment
  ? (process.env.JWT_REFRESH_SECRET || 'dev-refresh-secret-change-me')
  : requireEnv('JWT_REFRESH_SECRET');

if (!isDevelopment) {
  if (JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters (unless NODE_ENV=development)');
  }
  if (JWT_REFRESH_SECRET.length < 32) {
    throw new Error('JWT_REFRESH_SECRET must be at least 32 characters (unless NODE_ENV=development)');
  }
}

export const JWT_ALGORITHM = 'HS256' as const;

export const IS_PRODUCTION = isProduction;

// Express "trust proxy" setting: hop count, true/false, or a list of addresses/CIDRs
function parseTrustProxy(raw: string | undefined): boolean | number | string {
  const value = raw?.trim();
  if (!value) return 'loopback';
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^\d+$/.test(value)) return parseInt(value, 10);
  return value;
}

export const TRUST_PROXY = parseTrustProxy(process.env.TRUST_PROXY);

// Public URL of the app, without trailing slash. Its scheme decides whether HTTPS-only protections are on.
export const APP_URL = (process.env.APP_URL?.trim() || (isDevelopment ? 'http://localhost:5173' : 'http://localhost:3000')).replace(/\/+$/, '');

export const APP_USES_HTTPS = /^https:\/\//i.test(APP_URL);

// Time zone for dates in emails; the browser uses each reader's own. Falls back to the server's zone (TZ).
function parseTimeZone(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: value });
    return value;
  } catch {
    throw new Error(`APP_TIMEZONE "${value}" is not a known time zone. Use a name such as Europe/Amsterdam.`);
  }
}

export const APP_TIMEZONE = parseTimeZone(process.env.APP_TIMEZONE);
