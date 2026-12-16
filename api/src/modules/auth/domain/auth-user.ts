import { AuthIdentityProvider } from './auth-identity';

/** An account a platform admin has not approved: it cannot sign in. */
export type SignupApproval = 'pending' | 'rejected';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  emailVerifiedAt: Date | null;
  primaryIdentityType: AuthIdentityProvider | null;
  lastLoginAt?: Date | null;
  /** Gets the weekly summary e-mail. Missing means on. */
  weeklySummaryEnabled?: boolean;
  /** Missing or null means approved. */
  signupApproval?: SignupApproval | null;
  createdAt: Date;
  updatedAt: Date;
};
