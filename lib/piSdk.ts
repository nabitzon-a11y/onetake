import type { OneTakeUser, PaymentMetadata, PaymentsMode, PiAuthResult, PiPaymentDTO, PiSdk } from '@/types';
import { api, setAuthToken } from './apiClient';
import { DEMO_MODE_ALLOWED, PASS, PI_SANDBOX } from './constants';

export const PI_SDK_URL = 'https://sdk.minepi.com/pi-sdk.js';
const SDK_LOAD_TIMEOUT_MS = 8_000;

export type PiEnvironment = 'pi-browser' | 'pi-sandbox' | 'web';

function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

export function detectEnvironment(): PiEnvironment {
  if (typeof window === 'undefined') return 'web';
  if (/PiBrowser/i.test(navigator.userAgent)) return 'pi-browser';
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  return PI_SANDBOX && inIframe ? 'pi-sandbox' : 'web';
}

export function shouldUseDemoMode(): boolean {
  if (!DEMO_MODE_ALLOWED) return false;
  return detectEnvironment() === 'web';
}

let sdkPromise: Promise<PiSdk | null> | null = null;
let initPromise: Promise<void> | null = null;
let piPaymentsAuthenticated = false;

async function handleIncompletePayment(incomplete: PiPaymentDTO) {
  const txid = incomplete.transaction?.txid;
  if (txid && incomplete.identifier) {
    try {
      await api('/api/payments/complete', {
        method: 'POST',
        body: JSON.stringify({ paymentId: incomplete.identifier, txid }),
      });
    } catch {
      /* ignore incomplete recovery failure */
    }
  }
}

export function loadPiSdk(): Promise<PiSdk | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.Pi) return Promise.resolve(window.Pi);
  if (sdkPromise) return sdkPromise;

  sdkPromise = new Promise<PiSdk | null>((resolve) => {
    const done = () => resolve(window.Pi ?? null);
    const timer = setTimeout(done, SDK_LOAD_TIMEOUT_MS);
    let script = document.querySelector<HTMLScriptElement>(`script[src="${PI_SDK_URL}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = PI_SDK_URL;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', () => {
      clearTimeout(timer);
      done();
    });
    script.addEventListener('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
  }).then((pi) => {
    if (!pi) sdkPromise = null;
    return pi;
  });

  return sdkPromise;
}

async function getInitializedPi(): Promise<PiSdk> {
  const Pi = await loadPiSdk();
  if (!Pi) throw new Error('Failed to load Pi SDK.');
  if (!initPromise) {
    initPromise = Promise.resolve(Pi.init({ version: '2.0', sandbox: PI_SANDBOX })).catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  await initPromise;
  return Pi;
}

export async function signInWithPi(): Promise<{ token: string; user: OneTakeUser }> {
  const Pi = await getInitializedPi();
  const auth: PiAuthResult = await Pi.authenticate(['username', 'payments'], handleIncompletePayment);
  piPaymentsAuthenticated = true;

  const res = await api<{ token: string; user: OneTakeUser }>('/api/auth/signin', {
    method: 'POST',
    body: JSON.stringify({ mode: 'pi', accessToken: auth.accessToken }),
  });
  setAuthToken(res.token);
  return res;
}

export async function signInDemo(username = 'demo_pioneer'): Promise<{ token: string; user: OneTakeUser }> {
  const res = await api<{ token: string; user: OneTakeUser }>('/api/auth/signin', {
    method: 'POST',
    body: JSON.stringify({ mode: 'demo', username }),
  });
  setAuthToken(res.token);
  return res;
}

export async function executeU2APayment(opts: {
  amount: number;
  memo: string;
  metadata: PaymentMetadata;
  paymentsMode: PaymentsMode;
  authMode: 'pi' | 'demo';
}): Promise<{ paymentId: string; proExpiresAt: string | null; mock: boolean }> {
  const useMock = opts.paymentsMode === 'mock' || opts.authMode === 'demo';
  if (useMock) {
    const paymentId = `mock_${uuid()}`;
    const txid = `mock_tx_${uuid()}`;
    await api('/api/payments/approve', {
      method: 'POST',
      body: JSON.stringify({
        paymentId,
        mock: { amount: opts.amount, memo: opts.memo, metadata: opts.metadata },
      }),
    });
    return api('/api/payments/complete', {
      method: 'POST',
      body: JSON.stringify({ paymentId, txid }),
    });
  }

  const Pi = await getInitializedPi();
  if (!piPaymentsAuthenticated) {
    await Pi.authenticate(['username', 'payments'], handleIncompletePayment);
    piPaymentsAuthenticated = true;
  }
  return new Promise((resolve, reject) => {
    Pi.createPayment(
      { amount: opts.amount, memo: opts.memo, metadata: opts.metadata as unknown as Record<string, unknown> },
      {
        onReadyForServerApproval: async (paymentId) => {
          try {
            await api('/api/payments/approve', {
              method: 'POST',
              body: JSON.stringify({ paymentId }),
            });
          } catch (e) {
            reject(e);
          }
        },
        onReadyForServerCompletion: async (paymentId, txid) => {
          try {
            const done = await api<{ paymentId: string; proExpiresAt: string | null; mock: boolean }>(
              '/api/payments/complete',
              {
                method: 'POST',
                body: JSON.stringify({ paymentId, txid }),
              },
            );
            resolve(done);
          } catch (e) {
            reject(e);
          }
        },
        onCancel: () => reject(new Error('Payment cancelled.')),
        onError: (err) => reject(err),
      },
    );
  });
}

export const PRO_PASS_META: PaymentMetadata = {
  kind: 'pro_pass',
  planId: PASS.PLAN_ID,
  periodDays: 30,
};
