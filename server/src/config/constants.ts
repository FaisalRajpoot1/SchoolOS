/** Lifetime of a refresh token in milliseconds (7 days). */
export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Lifetime of a password-reset token in milliseconds (1 hour). */
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

/** Name of the httpOnly cookie carrying the refresh token. */
export const REFRESH_COOKIE_NAME = 'schoolos_rt';

/** Library late-return fine per day, in whole currency units. */
export const LIBRARY_FINE_PER_DAY = 10;

/** Window shared by every rate limit below. */
export const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

/** API calls per window for one signed-in user. */
export const API_LIMIT_PER_USER = 1500;

/** API calls per window from one address without a valid session. */
export const API_LIMIT_PER_ADDRESS = 3000;

/** Login or reset attempts per window on one account. */
export const CREDENTIAL_LIMIT_PER_ACCOUNT = 20;

/**
 * Failed logins per window from one address. Kept high because everyone in a
 * school shares it; CREDENTIAL_LIMIT_PER_ACCOUNT is what stops guessing.
 */
export const FAILED_LOGIN_LIMIT_PER_ADDRESS = 500;

/** Password-reset requests per window from one address. */
export const PASSWORD_RESET_LIMIT_PER_ADDRESS = 100;
