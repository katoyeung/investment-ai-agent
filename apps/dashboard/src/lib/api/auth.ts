import axios from 'axios';

const AUTH_API_URL = process.env.NEXT_PUBLIC_AUTH_URL || 'http://localhost:3008/api';

// Token storage helpers
const TOKEN_KEY = 'investment-ai-access-token';
const REFRESH_TOKEN_KEY = 'investment-ai-refresh-token';

export const getAccessToken = () => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
};

export const getRefreshToken = () => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
};

export const setTokens = (accessToken: string, refreshToken: string) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
};

export const clearTokens = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
};

export const authApi = axios.create({
  baseURL: AUTH_API_URL,
  withCredentials: true, // Important for cookies
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000, // Add timeout
});

// Suppress 401 errors in console for profile endpoint (expected for unauthenticated users)
authApi.interceptors.response.use(
  (response) => response,
  (error) => {
    // Silence 401 errors for profile endpoint - expected for guest users
    if (error.config?.url?.includes('/auth/profile') && error.response?.status === 401) {
      return Promise.reject({ ...error, silent: true });
    }
    return Promise.reject(error);
  }
);

// Types
export interface LoginInput {
  email: string;
}

export interface RegisterInput {
  email: string;
  password: string;
}

export interface User {
  id: string;
  email: string;
  telegramChatId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface ProfileResponse extends User {}

// Auth API functions
export const authApiCalls = {
  async register(input: RegisterInput): Promise<AuthResponse> {
    const { data } = await authApi.post<AuthResponse>('/auth/register', input);
    // Store tokens for use with other services
    setTokens(data.accessToken, data.refreshToken);
    return data;
  },

  async login(input: LoginInput): Promise<AuthResponse> {
    const { data } = await authApi.post<AuthResponse>('/auth/login', input);
    // Store tokens for use with other services
    setTokens(data.accessToken, data.refreshToken);
    return data;
  },

  async logout(): Promise<{ message: string }> {
    const { data } = await authApi.post<{ message: string }>('/auth/logout');
    clearTokens();
    return data;
  },

  async getProfile(): Promise<ProfileResponse> {
    const { data } = await authApi.get<ProfileResponse>('/auth/profile');
    return data;
  },
};
