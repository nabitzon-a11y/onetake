import 'server-only';
import { join } from 'path';
import { JsonFileRepository } from './json';
import { MemoryRepository } from './memory';
import { SupabaseRepository } from './supabase';
import type { OneTakeRepository } from './types';

type G = typeof globalThis & { __onetakeRepo?: OneTakeRepository };
const g = globalThis as G;

export function getRepository(): OneTakeRepository {
  if (g.__onetakeRepo) return g.__onetakeRepo;

  const store = (process.env.DATA_STORE || 'json').toLowerCase();
  if (store === 'supabase') {
    const url = process.env.SUPABASE_URL?.trim();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (url && key) {
      g.__onetakeRepo = new SupabaseRepository(url, key);
      return g.__onetakeRepo;
    }
  }

  if (store === 'memory' || process.env.VERCEL === '1') {
    g.__onetakeRepo = new MemoryRepository();
    return g.__onetakeRepo;
  }

  const filePath = process.env.DATA_FILE_PATH?.trim() || join(process.cwd(), '.data', 'onetake.json');
  g.__onetakeRepo = new JsonFileRepository(filePath);
  return g.__onetakeRepo;
}
