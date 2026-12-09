import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'cloudtask_token';

// Relative '/api' works seamlessly with Vite's dev proxy locally
// and with Nginx reverse proxying in AWS production.
const apiClient = axios.create({
  baseURL: '/api',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isAuthAttempt =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthAttempt) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.dispatchEvent(new Event('cloudtask:unauthorized'));
    }

    return Promise.reject(error);
  }
);

export function getApiErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const data = error?.response?.data;
  if (data?.errors && typeof data.errors === 'object') {
    const firstFieldError = Object.values(data.errors)[0];
    if (typeof firstFieldError === 'string') {
      return firstFieldError;
    }
  }
  if (typeof data?.message === 'string' && data.message.trim()) {
    return data.message;
  }
  if (error?.message === 'Network Error') {
    return 'Unable to reach the server. Please verify the backend is running.';
  }
  return fallback;
}

export default apiClient;
