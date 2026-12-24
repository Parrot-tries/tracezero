import { NextResponse } from 'next/server';
import type { ZodType } from 'zod';

/** Error type carried through API handlers. Never contains a stack trace. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly headers?: Record<string, string>;

  constructor(status: number, code: string, message: string, details?: unknown, headers?: Record<string, string>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

export function jsonOk<T>(data: T, status = 200, headers?: Record<string, string>): NextResponse {
  const response = NextResponse.json(data as object, { status, headers });
  return response;
}

export function jsonError(code: string, message: string, status: number, details?: unknown, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status, headers },
  );
}

/**
 * Convert any thrown value into a safe JSON error response. Unexpected errors
 * are logged on the server and reported as a generic message in production.
 */
export function handleRouteError(error: unknown, context: string): NextResponse {
  if (error instanceof ApiError) {
    return jsonError(error.code, error.message, error.status, error.details, error.headers);
  }
  console.error(`[api] ${context} failed:`, error instanceof Error ? error.stack ?? error.message : error);
  const message =
    process.env.NODE_ENV === 'production'
      ? 'An unexpected server error occurred.'
      : `Unexpected server error: ${error instanceof Error ? error.message : String(error)}`;
  return jsonError('INTERNAL_ERROR', message, 500);
}

export const MAX_JSON_BODY_BYTES = 256 * 1024;

function formatZodIssues(issues: readonly { path: readonly PropertyKey[]; message: string }[]): { path: string; message: string }[] {
  return issues.map((issue) => ({
    path: issue.path.length ? issue.path.map(String).join('.') : '(body)',
    message: issue.message,
  }));
}

/**
 * Read and validate a JSON request body with a hard size limit.
 * Throws ApiError with status 400, 413 or 422.
 */
export async function readJsonBody<T>(request: Request, schema: ZodType<T>, maxBytes = MAX_JSON_BODY_BYTES): Promise<T> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', `Request body must be at most ${maxBytes} bytes.`);
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    throw new ApiError(400, 'INVALID_BODY', 'Could not read the request body.');
  }
  if (Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', `Request body must be at most ${maxBytes} bytes.`);
  }
  if (!text.trim()) {
    throw new ApiError(400, 'INVALID_JSON', 'Request body is empty. Send a JSON object.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body is not valid JSON.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Request body is invalid.', formatZodIssues(parsed.error.issues));
  }
  return parsed.data;
}

/** Empty body or JSON object, for endpoints where the body is optional. */
export async function readOptionalJsonBody<T>(request: Request, schema: ZodType<T>): Promise<T | undefined> {
  const text = await request.text();
  if (!text.trim()) return undefined;
  if (Buffer.byteLength(text, 'utf8') > MAX_JSON_BODY_BYTES) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'INVALID_JSON', 'Request body is not valid JSON.');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Request body is invalid.', formatZodIssues(parsed.error.issues));
  }
  return parsed.data;
}
