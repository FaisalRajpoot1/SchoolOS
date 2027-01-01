import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '@prisma/client';
import { verifyAccessToken, type AccessTokenPayload } from '@/utils/jwt';
import { ApiError } from '@/utils/ApiError';

/** Returns the claims of a valid bearer token, or null. */
export const readAccessToken = (req: Request): AccessTokenPayload | null => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    return verifyAccessToken(header.slice('Bearer '.length).trim());
  } catch {
    return null;
  }
};

/**
 * Authenticates a request from its `Authorization: Bearer <token>` header.
 * Populates `req.user` or throws 401.
 */
export const authenticate = (req: Request, _res: Response, next: NextFunction): void => {
  if (!req.headers.authorization?.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Missing or malformed Authorization header');
  }
  const payload = readAccessToken(req);
  if (!payload) throw ApiError.unauthorized('Invalid or expired access token');

  req.user = { id: payload.sub, role: payload.role, schoolId: payload.schoolId };
  next();
};

/**
 * Restricts a route to the given roles. Must run after `authenticate`.
 */
export const authorize =
  (...roles: UserRole[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) {
      throw ApiError.unauthorized();
    }
    if (roles.length > 0 && !roles.includes(req.user.role)) {
      throw ApiError.forbidden('Insufficient permissions');
    }
    next();
  };
