export type UserRole =
  | 'SUPER_ADMIN'
  | 'SCHOOL_ADMIN'
  | 'TEACHER'
  | 'STUDENT'
  | 'PARENT'
  | 'ACCOUNTANT'
  | 'LIBRARIAN'
  | 'RECEPTIONIST'
  | 'HR';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  schoolId: string | null;
}

export interface LoginPayload {
  email: string;
  password: string;
  /** Left out when a platform owner signs in. */
  schoolCode?: string;
  totpCode?: string;
  backupCode?: string;
}

/** Login response when the password is correct but a 2FA code is still needed. */
export interface TwoFactorRequired {
  twoFactorRequired: true;
}

export interface RegisterPayload extends LoginPayload {
  firstName: string;
  lastName: string;
}

export interface AuthResponseData {
  user: AuthUser;
  accessToken: string;
}
