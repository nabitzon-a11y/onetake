import 'server-only';
import type { AuthMode, AuthSessionPayload, OneTakeUser } from '@/types';
import { DEMO_MODE_ALLOWED } from './constants';
import { signPayload, verifyPayload } from './crypto';
import { HttpError } from './http';
import { getRepository } from './repository';

const AUTH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface AuthTokenPayload extends AuthSessionPayload {
  typ: 'auth';
  app: 'onetake';
}

export function issueAuthToken(uid: string, username: string, mode: AuthMode): string {
  const payload: AuthTokenPayload = { typ: 'auth', app: 'onetake', uid, username, mode, exp: Date.now() + AUTH_TTL_MS };
  return signPayload(payload);
}

export function verifyAuthToken(raw: string | null | undefined): AuthSessionPayload | null {
  if (!raw) return null;
  const p = verifyPayload<AuthTokenPayload>(raw);
  if (!p || p.typ !== 'auth' || p.app !== 'onetake' || typeof p.exp !== 'number' || p.exp < Date.now()) return null;
  if (p.mode !== 'pi' && !(p.mode === 'demo' && DEMO_MODE_ALLOWED)) return null;
  return { uid: p.uid, username: p.username, mode: p.mode, exp: p.exp };
}

/** Pi 로그인 토큰만 유효. 데모 토큰은 로컬 개발에서 명시적으로 켰을 때만 인정 */
export function readAuth(req: Request): AuthSessionPayload | null {
  const match = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i);
  return verifyAuthToken(match?.[1]);
}

export async function requireUser(req: Request): Promise<{ auth: AuthSessionPayload; user: OneTakeUser }> {
  const auth = readAuth(req);
  if (!auth) throw new HttpError(401, 'Sign-in required.', 'UNAUTHORIZED');
  const user = await getRepository().getUser(auth.uid);
  if (!user) throw new HttpError(401, 'User not found. Please sign in again.', 'UNAUTHORIZED');
  return { auth, user };
}

export async function optionalUser(req: Request): Promise<OneTakeUser | null> {
  const auth = readAuth(req);
  if (!auth) return null;
  return getRepository().getUser(auth.uid);
}
