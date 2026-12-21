import axios from 'axios';

const isLocalHost = (host: string) => {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    host.startsWith('172.')
  );
};

// Always use configured demo API URL, same-origin /api, or local dev backend.
// Never falls back to any live/production client backend.
const getApiBaseUrl = () => {
  if (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.trim() !== '') {
    return import.meta.env.VITE_API_URL.trim();
  }

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (isLocalHost(host)) {
      if (window.location.port === '5000' || !window.location.port) {
        return '/api';
      }
      return `http://${host}:5000/api`;
    }
    return '/api';
  }

  return '/api';
};

export const getBackendHost = () => {
  if (import.meta.env.VITE_API_URL && import.meta.env.VITE_API_URL.trim() !== '') {
    try {
      const url = new URL(import.meta.env.VITE_API_URL);
      return `${url.protocol}//${url.host}`;
    } catch {
      // fallback to window.location.origin
    }
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (isLocalHost(host)) {
      if (window.location.port === '5000' || !window.location.port) {
        return window.location.origin;
      }
      return `http://${host}:5000`;
    }
    return window.location.origin;
  }
  return '';
};

export const getMediaUrl = (url?: string | null): string => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  const base = getBackendHost();
  const cleanPath = url.startsWith('/') ? url : `/${url}`;
  return `${base}${cleanPath}`;
};

const API_BASE_URL = getApiBaseUrl();

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  const ownerToken = sessionStorage.getItem('ownerToken');
  if (ownerToken) {
    config.headers['x-owner-token'] = ownerToken;
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const isOwnerBrandVerification = error.config?.url?.includes('/owner-brand');
      if (!isOwnerBrandVerification) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        localStorage.removeItem('vendor');
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;
