import { UserRole, type User } from '@prisma/client';
import { prisma } from '@/db/prisma';
import { env } from '@/config/env';
import { ApiError } from '@/utils/ApiError';
import { DUMMY_HASH, hashPassword, verifyPassword } from '@/utils/password';
import { signAccessToken } from '@/utils/jwt';
import { generateRefreshToken, hashToken } from '@/utils/tokens';
import { PASSWORD_RESET_TTL_MS, REFRESH_TOKEN_TTL_MS } from '@/config/constants';
import {
  clearedState,
  isLocked,
  lockUntil,
  reachedLockThreshold,
  type LockoutPolicy,
} from './lockout';
import { twoFactorService } from './twoFactor.service';
import type { LoginInput, PlatformLoginInput } from './auth.validation';

const lockoutPolicy = (): LockoutPolicy => ({
  maxAttempts: env.MAX_FAILED_LOGINS,
  lockoutMs: env.LOGIN_LOCKOUT_MINUTES * 60 * 1000,
});

/**
 * Finds a sign-in account by email within one school, or among the platform
 * owners (who have no school) when `schoolCode` is null.
 */
const findAccount = (schoolCode: string | null, email: string) =>
  prisma.user.findFirst({
    where:
      schoolCode === null
        ? { email, schoolId: null, role: UserRole.SUPER_ADMIN }
        : { email, school: { slug: schoolCode } },
    include: { school: { select: { isActive: true } } },
  });

/** Blocks disabled accounts and everyone in a school that has been switched off. */
const assertCanSignIn = (user: User & { school: { isActive: boolean } | null }): void => {
  if (!user.isActive) throw ApiError.forbidden('Account is disabled');
  if (user.school && !user.school.isActive) {
    throw ApiError.forbidden('This school is currently switched off. Please contact support.');
  }
};

/** Public, safe-to-serialize view of a user. */
export interface PublicUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: User['role'];
  schoolId: string | null;
}

/** Request metadata stored with a session for auditing/management. */
export interface SessionContext {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface AuthResult {
  user: PublicUser;
  accessToken: string;
  /** Raw refresh token — set by the controller as an httpOnly cookie. */
  refreshToken: string;
}

/** Returned by login when the password is correct but a 2FA code is still needed. */
export interface TwoFactorChallenge {
  twoFactorRequired: true;
}

export const isTwoFactorChallenge = (
  result: AuthResult | TwoFactorChallenge,
): result is TwoFactorChallenge => 'twoFactorRequired' in result;

/** Atomically records a failed login and locks the account at the threshold. */
const recordLoginFailure = async (
  userId: string,
  now: Date,
  policy: LockoutPolicy,
): Promise<void> => {
  const { failedLoginAttempts } = await prisma.user.update({
    where: { id: userId },
    data: { failedLoginAttempts: { increment: 1 } },
    select: { failedLoginAttempts: true },
  });
  if (reachedLockThreshold(failedLoginAttempts, policy)) {
    await prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: 0, lockedUntil: lockUntil(now, policy) },
    });
  }
};

const toPublicUser = (user: User): PublicUser => ({
  id: user.id,
  email: user.email,
  firstName: user.firstName,
  lastName: user.lastName,
  role: user.role,
  schoolId: user.schoolId,
});

/** Issues an access token plus a persisted, rotating refresh token (one per session). */
const issueTokens = async (user: User, context?: SessionContext): Promise<AuthResult> => {
  const accessToken = signAccessToken({
    sub: user.id,
    role: user.role,
    schoolId: user.schoolId,
  });

  const refreshToken = generateRefreshToken();
  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      userId: user.id,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      userAgent: context?.userAgent ?? null,
      ipAddress: context?.ipAddress ?? null,
      lastUsedAt: new Date(),
    },
  });

  return { user: toPublicUser(user), accessToken, refreshToken };
};

export const authService = {
  /**
   * Authenticates with email + password (+ 2FA), within a school when a school
   * code is given and as a platform owner otherwise.
   */
  async login(
    input: LoginInput | PlatformLoginInput,
    context?: SessionContext,
  ): Promise<AuthResult | TwoFactorChallenge> {
    const now = new Date();
    const policy = lockoutPolicy();
    const user = await findAccount('schoolCode' in input ? input.schoolCode : null, input.email);

    // Reject while locked. Still run a comparison so the response time matches
    // the normal path (the 429 vs 401 status is an accepted enumeration
    // tradeoff — lockout inherently reveals a real account; provisioning is
    // admin-only, so enumeration value is low).
    if (user && isLocked(user.lockedUntil, now)) {
      await verifyPassword(input.password, DUMMY_HASH);
      throw ApiError.tooManyRequests(
        'Account temporarily locked after too many failed attempts. Try again later.',
      );
    }

    // Constant-ish response: always run a comparison to limit user enumeration.
    const passwordOk = user
      ? await verifyPassword(input.password, user.passwordHash)
      : await verifyPassword(input.password, DUMMY_HASH);

    if (!user || !passwordOk) {
      // Count the failure atomically so parallel guesses can't collapse into a
      // single increment. Disabled accounts aren't counted (they can't log in).
      if (user && user.isActive) await recordLoginFailure(user.id, now, policy);
      throw ApiError.unauthorized('Invalid credentials');
    }
    assertCanSignIn(user);

    // Second factor: password is correct, but a 2FA-enabled account must also
    // present a valid TOTP or single-use backup code.
    if (user.totpEnabled) {
      if (!input.totpCode && !input.backupCode) {
        return { twoFactorRequired: true };
      }
      const ok = await twoFactorService.verifySecondFactor(user, {
        totpCode: input.totpCode,
        backupCode: input.backupCode,
      });
      if (!ok) {
        // A wrong code counts toward lockout to bound brute force of the code.
        await recordLoginFailure(user.id, now, policy);
        throw ApiError.unauthorized('Invalid two-factor code');
      }
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { ...clearedState(), lastLoginAt: now },
    });

    return issueTokens(user, context);
  },

  /** Rotates a refresh token: validates, revokes the old, issues a new pair. */
  async refresh(rawToken: string, context?: SessionContext): Promise<AuthResult> {
    const tokenHash = hashToken(rawToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { school: { select: { isActive: true } } } } },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw ApiError.unauthorized('Invalid or expired session');
    }
    assertCanSignIn(stored.user);

    // Single-use rotation: the atomic revoke is the gate, so two concurrent
    // requests with the same token can't both mint a new session — only the
    // one that flips revokedAt proceeds.
    const revoked = await prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) {
      throw ApiError.unauthorized('Invalid or expired session');
    }

    return issueTokens(stored.user, {
      userAgent: context?.userAgent ?? stored.userAgent,
      ipAddress: context?.ipAddress ?? stored.ipAddress,
    });
  },

  /** Revokes a refresh token (logout). Idempotent. */
  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  /** Returns the current user's public profile. */
  async me(userId: string): Promise<PublicUser> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw ApiError.notFound('User not found');
    }
    return toPublicUser(user);
  },

  // ---- Password reset ----
  /**
   * Creates a single-use reset token for the matching user. Returns the raw
   * token and user id, or null when no user matches (caller must not reveal which).
   */
  async requestPasswordReset(
    schoolCode: string | null,
    email: string,
  ): Promise<{ rawToken: string; userId: string; schoolId: string | null } | null> {
    const user = await findAccount(schoolCode, email);
    if (!user || !user.isActive) return null;

    const rawToken = generateRefreshToken();
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: hashToken(rawToken),
        userId: user.id,
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      },
    });
    return { rawToken, userId: user.id, schoolId: user.schoolId };
  },

  /** Consumes a reset token, sets a new password, and revokes all sessions. */
  async resetPassword(rawToken: string, newPassword: string): Promise<string> {
    const tokenHash = hashToken(rawToken);
    const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw ApiError.badRequest('Invalid or expired reset token');
    }

    const passwordHash = await hashPassword(newPassword);
    await prisma.$transaction([
      prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return record.userId;
  },

  /** Changes the password for an authenticated user, keeping the current session. */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentRawToken: string | undefined,
  ): Promise<void> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiError.notFound('User not found');

    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) throw ApiError.badRequest('Current password is incorrect');

    const passwordHash = await hashPassword(newPassword);
    const currentHash = currentRawToken ? hashToken(currentRawToken) : '';
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      // Revoke every other session for safety.
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null, NOT: { tokenHash: currentHash } },
        data: { revokedAt: new Date() },
      }),
    ]);
  },

  // ---- Session management ----
  async listSessions(userId: string, currentRawToken: string | undefined) {
    const currentHash = currentRawToken ? hashToken(currentRawToken) : '';
    const sessions = await prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: [{ lastUsedAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        lastUsedAt: true,
        createdAt: true,
        tokenHash: true,
      },
    });
    return sessions.map(({ tokenHash, ...s }) => ({ ...s, isCurrent: tokenHash === currentHash }));
  },

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const result = await prisma.refreshToken.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) throw ApiError.notFound('Session not found');
  },

  async revokeOtherSessions(userId: string, currentRawToken: string | undefined): Promise<void> {
    const currentHash = currentRawToken ? hashToken(currentRawToken) : '';
    await prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null, NOT: { tokenHash: currentHash } },
      data: { revokedAt: new Date() },
    });
  },
};
