import type { Request, RequestHandler } from 'express';
import rateLimit, { type Options } from 'express-rate-limit';
import {
  API_LIMIT_PER_ADDRESS,
  API_LIMIT_PER_USER,
  CREDENTIAL_LIMIT_PER_ACCOUNT,
  FAILED_LOGIN_LIMIT_PER_ADDRESS,
  PASSWORD_RESET_LIMIT_PER_ADDRESS,
  RATE_LIMIT_WINDOW_MS,
} from '@/config/constants';
import { readAccessToken } from './auth.middleware';

// A whole school usually shares one public address, so limits follow the user or
// account where possible. Address limits stay high and only stop wide abuse.

const limiter = (options: Partial<Options>): RequestHandler =>
  rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests, please try again later' },
    ...options,
  });

const addressKey = (req: Request): string => `address:${req.ip}`;

/** Every API call: counted per signed-in user, or per address when signed out. */
export const apiLimiter = (): RequestHandler =>
  limiter({
    keyGenerator: (req) => {
      const user = readAccessToken(req);
      return user ? `user:${user.sub}` : addressKey(req);
    },
    limit: (req) => (readAccessToken(req) ? API_LIMIT_PER_USER : API_LIMIT_PER_ADDRESS),
  });

/** Wrong guesses from one address, across any number of accounts. */
export const failedLoginAddressLimiter = (): RequestHandler =>
  limiter({
    keyGenerator: addressKey,
    limit: FAILED_LOGIN_LIMIT_PER_ADDRESS,
    skipSuccessfulRequests: true,
  });

/** Password-reset requests from one address. These always succeed, so all are counted. */
export const passwordResetAddressLimiter = (): RequestHandler =>
  limiter({ keyGenerator: addressKey, limit: PASSWORD_RESET_LIMIT_PER_ADDRESS });

/** Attempts on one account from anywhere. Must run after the body is validated. */
export const accountLimiter = (): RequestHandler =>
  limiter({
    keyGenerator: (req) => {
      const { schoolCode, email } = req.body as { schoolCode?: string; email: string };
      return `account:${schoolCode ?? 'platform'}:${email.toLowerCase()}`;
    },
    limit: CREDENTIAL_LIMIT_PER_ACCOUNT,
  });

/** Sensitive actions by a signed-in user. Must run after `authenticate`. */
export const signedInCredentialLimiter = (): RequestHandler =>
  limiter({
    keyGenerator: (req) => `user:${req.user?.id}`,
    limit: CREDENTIAL_LIMIT_PER_ACCOUNT,
  });
