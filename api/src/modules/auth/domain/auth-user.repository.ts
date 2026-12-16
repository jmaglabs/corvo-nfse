import { AuthUser, SignupApproval } from './auth-user';

export abstract class IAuthUserRepository {
  abstract findById(id: string): Promise<AuthUser | null>;
  abstract findByIdsAndTenantId(
    ids: string[],
    tenantId: string,
  ): Promise<AuthUser[]>;
  abstract findByEmail(email: string): Promise<AuthUser | null>;
  abstract insertIfEmailAbsent(user: AuthUser): Promise<AuthUser | null>;
  abstract save(user: AuthUser): Promise<AuthUser>;
  abstract update(user: AuthUser): Promise<AuthUser>;
  abstract updateLastLoginAt(authUserId: string, at: Date): Promise<void>;
  abstract updateWeeklySummary(
    authUserId: string,
    enabled: boolean,
  ): Promise<void>;
  /** Accounts still pending or rejected, pending first, newest first. */
  abstract listUnapproved(limit: number): Promise<AuthUser[]>;
  /** Changes the approval only if it is still one of `from`; false when it was not. */
  abstract updateSignupApproval(
    authUserId: string,
    approval: SignupApproval | null,
    from: SignupApproval[],
  ): Promise<boolean>;
}
