import { Router } from 'express';
import { validate } from '@/middlewares/validate.middleware';
import { authenticate } from '@/middlewares/auth.middleware';
import {
  accountLimiter,
  failedLoginAddressLimiter,
  passwordResetAddressLimiter,
  signedInCredentialLimiter,
} from '@/middlewares/rateLimit.middleware';
import { authController } from './auth.controller';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  platformForgotPasswordSchema,
  platformLoginSchema,
  resetPasswordSchema,
  sessionIdParamSchema,
  twoFactorCodeSchema,
  twoFactorDisableSchema,
} from './auth.validation';

const loginAddressLimiter = failedLoginAddressLimiter();
const loginAccountLimiter = accountLimiter();
const resetAddressLimiter = passwordResetAddressLimiter();
const resetAccountLimiter = accountLimiter();
const twoFactorLimiter = signedInCredentialLimiter();

const router = Router();

// Public credential endpoints. Account provisioning is admin-driven (see the
// students/teachers/parents modules), so there is no public self-registration.
router.post(
  '/login',
  loginAddressLimiter,
  validate({ body: loginSchema }),
  loginAccountLimiter,
  authController.login,
);
router.post(
  '/platform/login',
  loginAddressLimiter,
  validate({ body: platformLoginSchema }),
  loginAccountLimiter,
  authController.login,
);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);
router.post(
  '/forgot-password',
  resetAddressLimiter,
  validate({ body: forgotPasswordSchema }),
  resetAccountLimiter,
  authController.forgotPassword,
);
router.post(
  '/platform/forgot-password',
  resetAddressLimiter,
  validate({ body: platformForgotPasswordSchema }),
  resetAccountLimiter,
  authController.forgotPassword,
);
router.post(
  '/reset-password',
  resetAddressLimiter,
  validate({ body: resetPasswordSchema }),
  authController.resetPassword,
);

// Authenticated account + session management.
router.get('/me', authenticate, authController.me);
router.post(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  authController.changePassword,
);
router.get('/sessions', authenticate, authController.listSessions);
router.delete(
  '/sessions/:sessionId',
  authenticate,
  validate({ params: sessionIdParamSchema }),
  authController.revokeSession,
);
router.post('/sessions/revoke-others', authenticate, authController.revokeOtherSessions);

// Two-factor auth (TOTP). Setup/enable/regenerate are rate-limited like other
// credential operations.
router.get('/2fa', authenticate, authController.twoFactorStatus);
router.post('/2fa/setup', authenticate, twoFactorLimiter, authController.twoFactorSetup);
router.post(
  '/2fa/enable',
  authenticate,
  twoFactorLimiter,
  validate({ body: twoFactorCodeSchema }),
  authController.twoFactorEnable,
);
router.post(
  '/2fa/disable',
  authenticate,
  twoFactorLimiter,
  validate({ body: twoFactorDisableSchema }),
  authController.twoFactorDisable,
);
router.post(
  '/2fa/backup-codes',
  authenticate,
  twoFactorLimiter,
  validate({ body: twoFactorCodeSchema }),
  authController.twoFactorRegenerate,
);

export const authRoutes = router;
