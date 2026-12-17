import { NextResponse } from 'next/server';

function safeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'artifact';
  return base.replace(/[^A-Za-z0-9._-]/g, '_') || 'artifact';
}

/** Stream a stored binary with strict, non-executable headers. */
export function binaryResponse(data: Buffer, contentType: string, downloadName?: string | null): NextResponse {
  const headers: Record<string, string> = {
    'Content-Type': contentType,
    'Content-Length': String(data.length),
    'Cache-Control': 'private, max-age=600',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Content-Disposition': downloadName ? `attachment; filename="${safeFilename(downloadName)}"` : 'inline',
  };
  return new NextResponse(new Uint8Array(data), { status: 200, headers });
}
