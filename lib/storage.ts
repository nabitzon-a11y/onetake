import 'server-only';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs';
import { join, normalize } from 'path';

/**
 * OneTake 10초 원테이크 MP4/WebM 스토리지 어댑터
 * - Supabase 모드: Private 버킷(onetake-clips)에 Signed Upload URL 발급 (Vercel 4.5MB 제한 우회)
 * - 로컬 개발 모드: .data/clips/ 폴더에 저장 후 스트리밍
 */

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'onetake-clips';
const LOCAL_DIR = join(process.cwd(), '.data', 'clips');

export function isSupabaseStorageConfigured(): boolean {
  return Boolean(
    (process.env.DATA_STORE || '').toLowerCase() === 'supabase' &&
      process.env.SUPABASE_URL?.trim() &&
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  );
}

function supabaseConfig() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '') || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  return { url, key };
}

export function sanitizeStorageKey(key: string): string | null {
  const cleaned = key.replace(/[^a-zA-Z0-9._/-]/g, '');
  if (!cleaned || cleaned.includes('..') || cleaned.startsWith('/')) return null;
  return cleaned;
}

export async function createSignedUploadTarget(storageKey: string): Promise<{
  mode: 'supabase' | 'local';
  uploadUrl: string;
  storageKey: string;
}> {
  if (!isSupabaseStorageConfigured()) {
    return {
      mode: 'local',
      uploadUrl: `/api/clips/local-upload?key=${encodeURIComponent(storageKey)}`,
      storageKey,
    };
  }

  const { url, key } = supabaseConfig();
  const res = await fetch(`${url}/storage/v1/object/upload/sign/${BUCKET}/${storageKey}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
    cache: 'no-store',
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Supabase Storage sign upload failed (${res.status}): ${txt}`);
  }

  const data = (await res.json()) as { url?: string };
  if (!data.url) throw new Error('Supabase signed upload URL missing.');

  const fullUploadUrl = data.url.startsWith('http') ? data.url : `${url}/storage/v1${data.url}`;
  return { mode: 'supabase', uploadUrl: fullUploadUrl, storageKey };
}

export async function createSignedReadUrl(storageKey: string, expiresInSec = 3600): Promise<string | null> {
  if (!isSupabaseStorageConfigured()) return null;

  const { url, key } = supabaseConfig();
  const res = await fetch(`${url}/storage/v1/object/sign/${BUCKET}/${storageKey}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ expiresIn: expiresInSec }),
    cache: 'no-store',
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) return null;
  return data.signedURL.startsWith('http') ? data.signedURL : `${url}/storage/v1${data.signedURL}`;
}

export function saveLocalClipBuffer(storageKey: string, buf: Buffer) {
  const safe = sanitizeStorageKey(storageKey);
  if (!safe) throw new Error('Invalid storage key');
  const full = normalize(join(LOCAL_DIR, safe));
  if (!full.startsWith(LOCAL_DIR)) throw new Error('Path traversal rejected');
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, buf);
}

export function readLocalClipBuffer(storageKey: string): Buffer | null {
  const safe = sanitizeStorageKey(storageKey);
  if (!safe) return null;
  const full = normalize(join(LOCAL_DIR, safe));
  if (!full.startsWith(LOCAL_DIR) || !existsSync(full)) return null;
  return readFileSync(full);
}

export async function deleteStoredClip(storageKey?: string | null): Promise<void> {
  if (!storageKey) return;
  const safe = sanitizeStorageKey(storageKey);
  if (!safe) return;

  if (!isSupabaseStorageConfigured()) {
    const full = normalize(join(LOCAL_DIR, safe));
    if (full.startsWith(LOCAL_DIR) && existsSync(full)) {
      try {
        unlinkSync(full);
      } catch {
        /* ignore */
      }
    }
    return;
  }

  const { url, key } = supabaseConfig();
  await fetch(`${url}/storage/v1/object/${BUCKET}/${safe}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    cache: 'no-store',
  }).catch(() => {});
}
