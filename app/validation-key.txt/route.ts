import { NextResponse } from 'next/server';

export function GET() {
  const key = process.env.PI_VALIDATION_KEY?.trim() || '';
  return new NextResponse(key, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export const dynamic = 'force-dynamic';
