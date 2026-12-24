import axios from 'axios';
import { API_BASE_URL } from '../utils/constants.js';

const tokens = { customer: null, vendor: null, admin: null };
const refreshPromises = { customer: null, vendor: null, admin: null };
const sessionExpiredHandlers = { customer: null, vendor: null, admin: null };
const API_TIMEOUT_MS = 25000;

function isExpiredSession(error) {
  return error.response?.status === 401;
}

function normalizeTransportError(error) {
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    error.message = 'This request is taking longer than expected. Please try again.';
  } else if (error.code === 'ERR_NETWORK') {
    error.message = 'A network problem prevented this request. Check your connection and try again.';
  }
  return error;
}

export function setAccessToken(audience, token) {
  tokens[audience] = token || null;
}

export function getAccessToken(audience) {
  return tokens[audience] || null;
}

export function setSessionExpiredHandler(audience, fn) {
  sessionExpiredHandlers[audience] = fn;
}

const REFRESH_ENDPOINTS = {
  customer: '/auth/refresh',
  vendor: '/vendor/auth/refresh',
  admin: '/admin/auth/refresh',
};

export function inferAudience(url = '') {
  if (url.startsWith('/admin') || url.includes('/admin/')) return 'admin';
  if (url.startsWith('/vendor') || url.includes('/vendor/')) return 'vendor';
  return 'customer';
}

function refreshSession(audience) {
  if (!refreshPromises[audience]) {
    refreshPromises[audience] = axios
      .post(`${API_BASE_URL}${REFRESH_ENDPOINTS[audience]}`, {}, {
        withCredentials: true,
        timeout: API_TIMEOUT_MS,
      })
      .then((res) => {
        const data = res.data?.data;
        tokens[audience] = data?.accessToken || null;
        return data;
      })
      .catch((refreshErr) => {
        if (isExpiredSession(refreshErr)) {
          tokens[audience] = null;
          sessionExpiredHandlers[audience]?.(refreshErr);
        }
        throw normalizeTransportError(refreshErr);
      })
      .finally(() => {
        refreshPromises[audience] = null;
      });
  }
  return refreshPromises[audience];
}

function setBearerToken(config, token) {
  config.headers = config.headers || {};
  if (typeof config.headers.set === 'function') {
    config.headers.set('Authorization', `Bearer ${token}`);
  } else {
    config.headers.Authorization = `Bearer ${token}`;
  }
}

function attachInterceptors(instance, fixedAudience = null) {
  instance.interceptors.request.use((config) => {
    const aud = fixedAudience || config._audience || inferAudience(config.url || '');
    config._audience = aud;
    const token = tokens[aud];
    if (token) setBearerToken(config, token);
    return config;
  });

  instance.interceptors.response.use(
    (res) => res,
    async (error) => {
      normalizeTransportError(error);
      const original = error.config;
      const status = error.response?.status;
      const aud = original?._audience || fixedAudience || 'customer';
      const url = original?.url || '';
      const isAuthEndpoint =
        url.includes('/refresh') ||
        url.includes('/login') ||
        url.includes('/register') ||
        url.includes('/reset-password');

      if (status === 401 && original && !original._retry && !isAuthEndpoint) {
        original._retry = true;
        try {
          const data = await refreshSession(aud);
          const freshToken = data?.accessToken;
          if (freshToken) {
            setBearerToken(original, freshToken);
            return instance(original);
          }
        } catch (refreshErr) {
          return Promise.reject(refreshErr);
        }
      }

      return Promise.reject(error);
    }
  );
  return instance;
}

export const api = attachInterceptors(
  axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
    timeout: API_TIMEOUT_MS,
  })
);

export const customerApi = attachInterceptors(
  axios.create({ baseURL: API_BASE_URL, withCredentials: true, timeout: API_TIMEOUT_MS }),
  'customer'
);

export const vendorApi = attachInterceptors(
  axios.create({ baseURL: API_BASE_URL, withCredentials: true, timeout: API_TIMEOUT_MS }),
  'vendor'
);

export const adminApi = attachInterceptors(
  axios.create({ baseURL: API_BASE_URL, withCredentials: true, timeout: API_TIMEOUT_MS }),
  'admin'
);

export function apiFor(audience) {
  if (audience === 'vendor') return vendorApi;
  if (audience === 'admin') return adminApi;
  return customerApi;
}

export async function refreshAudienceSession(audience) {
  return refreshSession(audience);
}
