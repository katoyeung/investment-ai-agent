/**
 * Authentication token utilities
 * Handles multiple token storage keys for backward compatibility
 */

const TOKEN_KEYS = ['investment-ai-access-token', 'token'] as const;
const ACCESS_TOKEN_KEY = 'investment-ai-access-token';
const REFRESH_TOKEN_KEY = 'investment-ai-refresh-token';

/**
 * Get the access token from localStorage
 * Checks multiple possible keys for backward compatibility
 */
export const getAccessToken = (): string | null => {
  if (typeof window === 'undefined') return null;

  // Try all possible token keys
  for (const key of TOKEN_KEYS) {
    const token = localStorage.getItem(key);
    if (token) {
      // Normalize to the preferred key
      if (key !== ACCESS_TOKEN_KEY) {
        localStorage.setItem(ACCESS_TOKEN_KEY, token);
      }
      return token;
    }
  }

  return null;
};

/**
 * Get the refresh token from localStorage
 */
export const getRefreshToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
};

/**
 * Set both access and refresh tokens
 */
export const setTokens = (accessToken: string, refreshToken: string): void => {
  if (typeof window === 'undefined') return;

  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);

  // Also set 'token' for backward compatibility
  localStorage.setItem('token', accessToken);
};

/**
 * Clear all tokens from localStorage
 */
export const clearTokens = (): void => {
  if (typeof window === 'undefined') return;

  TOKEN_KEYS.forEach(key => {
    localStorage.removeItem(key);
  });

  localStorage.removeItem(REFRESH_TOKEN_KEY);
};

/**
 * Check if user is authenticated
 */
export const isAuthenticated = (): boolean => {
  return !!getAccessToken();
};
