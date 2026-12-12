import 'server-only';
import { HttpError } from './http';

const buckets = new Map<string, { count: number; resetAt: number }>();

export function assertRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  if (entry.count >= limit) {
    throw new HttpError(429, 'Too many requests. Please slow down.', 'RATE_LIMIT');
  }
  entry.count += 1;
}
