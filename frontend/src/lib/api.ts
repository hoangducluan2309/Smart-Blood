import type { ApiErrorResponse, ApiSuccessResponse } from '../types/api';

const TOKEN_STORAGE_KEY = 'smartblood_access_token';
const USER_STORAGE_KEY = 'smartblood_auth_user';

// Xoa du lieu phien cu trong localStorage de moi tab chay doc lap nhu phien an danh
try {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
} catch {
  // ignore storage access errors
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown[];

  constructor(params: { message: string; code: string; statusCode: number; details?: unknown[] }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.details = params.details;
  }
}

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredSession(token: string, user: unknown): void {
  sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function clearStoredSession(): void {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  sessionStorage.removeItem(USER_STORAGE_KEY);
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getStoredUser<T>(): T | null {
  const raw = sessionStorage.getItem(USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  auth?: boolean;
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiSuccessResponse<T>> {
  const { method = 'GET', body, query, auth = true } = options;
  const headers: Record<string, string> = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const res = await fetch(buildUrl(path, query), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    if (!res.ok) {
      const isProxyDown = res.status === 500 || res.status === 502 || res.status === 504;
      throw new ApiClientError({
        message: isProxyDown
          ? `Không thể kết nối tới máy chủ Backend (HTTP ${res.status}). Hãy kiểm tra xem Backend (cổng 4000) đã chạy chưa.`
          : `Lỗi máy chủ (${res.status})`,
        code: 'HTTP_ERROR',
        statusCode: res.status,
      });
    }
    return { success: true, data: undefined as T };
  }

  const payload = (await res.json()) as ApiSuccessResponse<T> | ApiErrorResponse;
  if (!res.ok || !payload.success) {
    const err = !payload.success ? payload.error : undefined;
    const detailMsg =
      Array.isArray(err?.details) && err.details.length > 0
        ? ': ' +
          (err.details as Array<{ field?: string; message?: string }>)
            .map((d) => (d.field ? `${d.field}: ${d.message}` : d.message))
            .join('; ')
        : '';
    throw new ApiClientError({
      message: (err?.message ?? 'Yêu cầu thất bại') + detailMsg,
      code: err?.code ?? 'REQUEST_FAILED',
      statusCode: res.status,
      details: err?.details,
    });
  }

  return payload;
}

export async function apiDownloadBlob(path: string, auth = true): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (auth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  const res = await fetch(path, { headers });
  if (!res.ok) {
    throw new ApiClientError({
      message: `Không thể tải tệp (${res.status})`,
      code: 'DOWNLOAD_FAILED',
      statusCode: res.status,
    });
  }
  return res.blob();
}
