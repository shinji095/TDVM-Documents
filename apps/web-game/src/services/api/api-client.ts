import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorBody } from '../../types/api.types';
import { tokenStorage } from '../token-storage';
import { getLang } from '../../i18n';

export class ApiRequestError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, status: number, details?: Record<string, unknown>) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

type RetryableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

/** Resolve the raw env value, falling back to a sensible local default. */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string) || 'http://localhost:3000/api/v1';

let refreshInFlight: Promise<boolean> | null = null;

/** Called by auth store when a user logs out to clear navigation state. */
let onAuthFailure: (() => void) | null = null;
export function setOnAuthFailure(handler: () => void) {
  onAuthFailure = handler;
}

function createClient(): AxiosInstance {
  const client = axios.create({
    baseURL: API_BASE_URL,
    timeout: 15000,
  });

  client.interceptors.request.use((config) => {
    config.headers = config.headers ?? {};
    // The server translates game data and error messages into this language.
    config.headers['X-Lang'] = getLang();
    const token = tokenStorage.getAccessToken();
    if (token) {
      config.headers = config.headers ?? {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError<ApiErrorBody>) => {
      const originalRequest = error.config as RetryableConfig | undefined;
      const status = error.response?.status;
      const isAuthEndpoint = originalRequest?.url?.includes('/auth/');

      if (status === 401 && originalRequest && !originalRequest._retried && !isAuthEndpoint) {
        originalRequest._retried = true;

        if (!refreshInFlight) {
          refreshInFlight = refreshAccessToken();
        }
        const refreshed = await refreshInFlight;
        refreshInFlight = null;

        if (refreshed) {
          return client.request(originalRequest);
        }

        tokenStorage.clear();
        onAuthFailure?.();
      }

      const body = error.response?.data;
      if (body?.error) {
        throw new ApiRequestError(body.error.code, body.error.message, status ?? 0, body.error.details);
      }

      throw new ApiRequestError('NETWORK_ERROR', error.message || 'Network error', status ?? 0);
    },
  );

  return client;
}

async function refreshAccessToken(): Promise<boolean> {
  const attempted = tokenStorage.getRefreshToken();
  try {
    const refreshToken = attempted;
    if (!refreshToken) return false;

    const response = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken });
    const payload = response.data?.data;
    if (!payload?.accessToken) return false;

    tokenStorage.setTokens(payload.accessToken, payload.refreshToken ?? refreshToken, payload.expiresIn ?? 3600);
    return true;
  } catch {
    // A refresh token works once. If another tab spent ours first, it has already stored the new
    // pair, so this tab is still signed in.
    return tokenStorage.getRefreshToken() !== attempted;
  }
}

export const apiClient = createClient();

export async function apiGet<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  const response = await apiClient.get<{ data: T }>(url, { params });
  return response.data.data;
}

export async function apiPost<T>(url: string, body?: unknown): Promise<T> {
  const response = await apiClient.post<{ data: T }>(url, body);
  return response.data.data;
}

export async function apiDelete<T>(url: string): Promise<T> {
  const response = await apiClient.delete<{ data: T }>(url);
  return response.data.data;
}

export async function apiPut<T>(url: string, body?: unknown): Promise<T> {
  const response = await apiClient.put<{ data: T }>(url, body);
  return response.data.data;
}
