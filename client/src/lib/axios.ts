import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import { getAccessToken, setAccessToken } from './authToken';

const baseURL = import.meta.env.VITE_API_URL;

/**
 * Shared Axios instance. `withCredentials` lets the httpOnly refresh
 * cookie flow on refresh/logout calls.
 */
export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

/** Called when the session can no longer be recovered (refresh failed). */
let onAuthFailure: (() => void) | null = null;
export const registerAuthFailureHandler = (handler: () => void): void => {
  onAuthFailure = handler;
};

// Attach the current access token to every outgoing request.
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

interface RetriableConfig extends AxiosRequestConfig {
  _retry?: boolean;
}

const requestNewToken = async (): Promise<string> => {
  // Bare client (no interceptors) to avoid recursive refresh loops.
  const { data } = await axios.post<{ data: { accessToken: string } }>(
    `${baseURL}/auth/refresh`,
    {},
    { withCredentials: true },
  );
  const token = data.data.accessToken;
  setAccessToken(token);
  return token;
};

let refreshPromise: Promise<string> | null = null;

/**
 * Gets a new access token from the refresh cookie. Each cookie works only once,
 * so callers in this page share one request, and a browser lock makes other tabs
 * wait for the new cookie. Browsers offer locks only on HTTPS and localhost.
 */
export const refreshAccessToken = (): Promise<string> => {
  if (refreshPromise) return refreshPromise;

  const refresh = async (): Promise<string> =>
    'locks' in navigator
      ? await navigator.locks.request('session-refresh', requestNewToken)
      : await requestNewToken();
  refreshPromise = refresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
};

// On 401, transparently refresh once and replay the original request.
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (RetriableConfig & InternalAxiosRequestConfig) | undefined;
    const isAuthCall = /\/auth\/(refresh|login|platform\/login)$/.test(original?.url ?? '');

    if (error.response?.status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true;
      try {
        const token = await refreshAccessToken();
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      } catch (refreshError) {
        setAccessToken(null);
        onAuthFailure?.();
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  },
);
