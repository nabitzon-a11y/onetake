import 'server-only';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

const DEV_FALLBACK_SECRET = 'onetake-dev-only-insecure-secret-DO-NOT-USE-IN-PROD';
let warned = false;

function getSecret(): string {
  const secret = process.env.SESSION_SECRET?.trim();
  if (secret && secret.length >= 32 && !secret.startsWith('change-me')) return secret;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be at least 32 characters in production.');
  }
  if (!warned) {
    console.warn('[crypto] Using development fallback SESSION_SECRET.');
    warned = true;
  }
  return DEV_FALLBACK_SECRET;
}

function hmac(data: string): string {
  return createHmac('sha256', getSecret()).update(data).digest('base64url');
}

export function signPayload(payload: object): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${hmac(body)}`;
}

export function verifyPayload<T>(token: string): T | null {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expected = Buffer.from(hmac(body));
  const actual = Buffer.from(sig);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;

  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function randomToken(bytes = 12): string {
  return randomBytes(bytes).toString('hex');
}
