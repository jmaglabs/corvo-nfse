import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { IAuthUserRepository } from '../domain/auth-user.repository';
import { AuthUser, SignupApproval } from '../domain/auth-user';
import { AuthIdentityProvider } from '../domain/auth-identity';

@Injectable()
export class AuthUserService {
  constructor(
    @Inject(IAuthUserRepository)
    private readonly users: IAuthUserRepository,
  ) {}

  async createUser(input: {
    email: string;
    name?: string;
    signupApproval?: SignupApproval;
  }): Promise<AuthUser> {
    const email = normalizeEmail(input.email);
    const existing = await this.users.findByEmail(email);
    if (existing) return existing;

    const now = new Date();
    return this.users.save({
      id: randomUUID(),
      email,
      name: input.name || '',
      emailVerifiedAt: null,
      primaryIdentityType: null,
      signupApproval: input.signupApproval ?? null,
      createdAt: now,
      updatedAt: now,
    });
  }

  async findById(id: string): Promise<AuthUser | null> {
    return this.users.findById(id);
  }

  findByEmail(email: string): Promise<AuthUser | null> {
    return this.users.findByEmail(normalizeEmail(email));
  }

  async getUsersByIds(
    ids: string[],
    tenantId: string,
  ): Promise<Map<string, AuthUser>> {
    const users = await this.users.findByIdsAndTenantId(ids, tenantId);
    const map = new Map<string, AuthUser>();
    for (const user of users) {
      map.set(user.id, user);
    }
    return map;
  }

  /** The name the person gave; an empty name means they were never asked. */
  async updateName(userId: string, name: string): Promise<AuthUser> {
    const user = await this.users.findById(userId);
    if (!user) throw new Error('User not found');
    return this.users.update({
      ...user,
      name: name.trim(),
      updatedAt: new Date(),
    });
  }

  async markEmailVerified(
    userId: string,
    verifiedAt = new Date(),
  ): Promise<AuthUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }
    return this.users.update({
      ...user,
      emailVerifiedAt: verifiedAt,
      updatedAt: new Date(),
    });
  }

  async setPrimaryIdentity(
    userId: string,
    type: AuthIdentityProvider,
  ): Promise<AuthUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }
    return this.users.update({
      ...user,
      primaryIdentityType: type,
      updatedAt: new Date(),
    });
  }

  /** The person's own choice about the weekly summary e-mail. */
  async setWeeklySummary(userId: string, enabled: boolean): Promise<void> {
    await this.users.updateWeeklySummary(userId, enabled);
  }

  listUnapproved(limit: number): Promise<AuthUser[]> {
    return this.users.listUnapproved(limit);
  }

  /** Lets a pending or rejected account sign in; false when it was neither. */
  approveSignup(userId: string): Promise<boolean> {
    return this.users.updateSignupApproval(userId, null, [
      'pending',
      'rejected',
    ]);
  }

  /** Refuses a pending request. The account is kept, so it can still be approved later. */
  rejectSignup(userId: string): Promise<boolean> {
    return this.users.updateSignupApproval(userId, 'rejected', ['pending']);
  }

  async markLogin(authUserId: string, now = new Date()): Promise<void> {
    await this.users.updateLastLoginAt(authUserId, now);
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
