import 'server-only';
import { NextResponse } from 'next/server';
import type { z } from 'zod';
import type { ApiResponse } from '@/types';
import { PiApiError } from './piPlatform';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiResponse<T>>({ ok: true, data }, init);
}

export function fail(status: number, error: string, code?: string) {
  return NextResponse.json<ApiResponse<never>>({ ok: false, error, code }, { status });
}

export async function parseBody<T>(req: Request, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T> {
  let json: unknown;
  try {
    const text = await req.text();
    if (text.length > 1_500_000) throw new HttpError(413, 'Payload too large.', 'PAYLOAD_TOO_LARGE');
    json = text.trim() ? JSON.parse(text) : {};
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, 'Invalid JSON body.', 'BAD_JSON');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new HttpError(400, 'Validation failed.', 'VALIDATION');
  }
  return parsed.data;
}

type Handler = (req: Request) => Promise<Response>;

export function withErrorHandling(handler: Handler): Handler {
  return async (req) => {
    try {
      return await handler(req);
    } catch (err) {
      if (err instanceof HttpError) return fail(err.status, err.message, err.code);
      if (err instanceof PiApiError) {
        console.error('[pi-api]', err.status, err.message, err.body);
        return fail(502, 'Pi Platform API communication error.', 'PI_API_ERROR');
      }
      console.error('[api]', err);
      return fail(500, 'Internal server error.', 'INTERNAL');
    }
  };
}
