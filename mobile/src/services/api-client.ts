import { useAppStore } from '../store/app.store';

const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000'
).replace(/\/+$/, '');

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface RefreshResponse {
  tokens: {
    accessToken: string;
    refreshToken: string;
  };
}

async function tryRefreshSession(): Promise<string | null> {
  const { refreshToken, updateTokens, logout } = useAppStore.getState();
  if (!refreshToken) {
    return null;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      await logout();
      return null;
    }

    const data = (await res.json()) as RefreshResponse;
    await updateTokens(data.tokens.accessToken, data.tokens.refreshToken);
    return data.tokens.accessToken;
  } catch {
    return null;
  }
}

export async function apiRequest<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    requiresAuth?: boolean;
  },
): Promise<T> {
  const method = options?.method ?? 'GET';
  const requiresAuth = options?.requiresAuth ?? true;
  const { accessToken } = useAppStore.getState();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (requiresAuth && accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;

  const safeFetch = async (requestHeaders: Record<string, string>): Promise<Response> => {
    try {
      return await fetch(url, {
        method,
        headers: requestHeaders,
        ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      });
    } catch {
      throw new ApiClientError(
        'No pudimos conectar con TrackWise. Verifica tu conexión a internet e intenta nuevamente.',
        0,
        'NETWORK_ERROR',
      );
    }
  };

  let response = await safeFetch(headers);

  if (response.status === 401 && requiresAuth) {
    const newAccessToken = await tryRefreshSession();
    if (newAccessToken) {
      headers.Authorization = `Bearer ${newAccessToken}`;
      response = await safeFetch(headers);
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const errObj = parsed as { error?: { message?: string; code?: string } } | null;
    throw new ApiClientError(
      errObj?.error?.message ?? `Error del servidor (HTTP ${response.status})`,
      response.status,
      errObj?.error?.code ?? 'API_ERROR',
    );
  }

  return parsed as T;
}
