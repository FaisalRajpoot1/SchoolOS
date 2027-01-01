import { z } from 'zod';

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters');

/** The school's short code (its slug), typed by users when they sign in. */
const schoolCode = z.string().trim().toLowerCase().min(1).max(60);

/** Sign-in for platform owners, who belong to no school. */
export const platformLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  // Optional second factor (required only when the account has 2FA enabled).
  totpCode: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code').optional(),
  backupCode: z.string().trim().min(1).max(32).optional(),
});

export const loginSchema = platformLoginSchema.extend({ schoolCode });

export const twoFactorCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const twoFactorDisableSchema = z.object({
  password: z.string().min(1),
});

export const platformForgotPasswordSchema = z.object({ email: z.string().email() });

export const forgotPasswordSchema = platformForgotPasswordSchema.extend({ schoolCode });

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: password,
});

export const sessionIdParamSchema = z.object({ sessionId: z.string().uuid() });

export type LoginInput = z.infer<typeof loginSchema>;
export type PlatformLoginInput = z.infer<typeof platformLoginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
