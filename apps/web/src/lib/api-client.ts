export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ApiErrorShape {
  error?: { code?: string; message?: string; details?: unknown };
}

/**
 * Small typed fetch wrapper for browser code. Always parses the standard
 * `{ error: { code, message, details } }` envelope and throws ApiClientError.
 */
export async function apiFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: 'same-origin',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Could not reach the TRACEZERO server. Check that it is running.');
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!response.ok) {
    const body = (parsed ?? {}) as ApiErrorShape;
    const code = body.error?.code ?? `HTTP_${response.status}`;
    const message = body.error?.message ?? `Request failed with status ${response.status}.`;
    throw new ApiClientError(response.status, code, message, body.error?.details);
  }
  return parsed as T;
}

/** Extract readable validation details from an unknown error. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (Array.isArray(error.details) && error.details.length > 0) {
      const first = error.details[0] as { path?: string; message?: string } | string;
      const detail = typeof first === 'string' ? first : first.message ? `${first.path ? `${first.path}: ` : ''}${first.message}` : null;
      if (detail) return `${error.message} ${detail}`;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function errorDetails(error: unknown): string[] {
  if (error instanceof ApiClientError && Array.isArray(error.details)) {
    return error.details.map((item) => (typeof item === 'string' ? item : item && typeof item === 'object' && 'message' in item ? String((item as { message: unknown }).message) : JSON.stringify(item)));
  }
  return [];
}
