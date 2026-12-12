import 'server-only';
import type { PiPaymentDTO } from '@/types';

export class PiApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'PiApiError';
  }
}

const REQUEST_TIMEOUT_MS = 10_000;
const PAYMENT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const TXID_RE = /^[A-Za-z0-9_-]{1,200}$/;

function baseUrl(): string {
  return (process.env.PI_API_BASE_URL || 'https://api.minepi.com').replace(/\/+$/, '');
}

export function isPiApiConfigured(): boolean {
  return Boolean(process.env.PI_API_KEY?.trim());
}

export function isValidPaymentId(id: unknown): id is string {
  return typeof id === 'string' && PAYMENT_ID_RE.test(id);
}

export function isValidTxid(txid: unknown): txid is string {
  return typeof txid === 'string' && TXID_RE.test(txid);
}

type AuthMode = { type: 'key' } | { type: 'bearer'; token: string };

async function request<T>(
  path: string,
  { method = 'GET', body, auth }: { method?: 'GET' | 'POST'; body?: unknown; auth: AuthMode },
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  if (auth.type === 'key') {
    const key = process.env.PI_API_KEY?.trim();
    if (!key) throw new PiApiError(500, 'PI_API_KEY is not configured.');
    headers.Authorization = `Key ${key}`;
  } else {
    headers.Authorization = `Bearer ${auth.token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${baseUrl()}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    throw new PiApiError(502, `Pi Platform API connection failed: ${(err as Error).message}`);
  }

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) throw new PiApiError(res.status, `Pi Platform API error (${res.status} ${path})`, data);
  return data as T;
}

const paymentPath = (paymentId: string, action = '') => {
  if (!isValidPaymentId(paymentId)) throw new PiApiError(400, 'Invalid payment ID format.');
  return `/v2/payments/${encodeURIComponent(paymentId)}${action}`;
};

export interface PiMeResponse {
  uid: string;
  username?: string;
}

export function fetchPiUser(accessToken: string) {
  return request<PiMeResponse>('/v2/me', { auth: { type: 'bearer', token: accessToken } });
}

export function fetchPayment(paymentId: string) {
  return request<PiPaymentDTO>(paymentPath(paymentId), { auth: { type: 'key' } });
}

export function approvePayment(paymentId: string) {
  return request<PiPaymentDTO>(paymentPath(paymentId, '/approve'), { method: 'POST', auth: { type: 'key' } });
}

export function completePayment(paymentId: string, txid: string) {
  if (!isValidTxid(txid)) throw new PiApiError(400, 'Invalid txid format.');
  return request<PiPaymentDTO>(paymentPath(paymentId, '/complete'), {
    method: 'POST',
    body: { txid },
    auth: { type: 'key' },
  });
}

export function cancelPayment(paymentId: string) {
  return request<PiPaymentDTO>(paymentPath(paymentId, '/cancel'), { method: 'POST', auth: { type: 'key' } });
}
