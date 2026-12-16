import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AuthUserService } from '@/modules/auth/application/auth-user.service';
import type { AuthUser } from '@/modules/auth/domain/auth-user';
import { EmailService } from '@/modules/email/application/email.service';
import { PlatformAdminAuditRepository } from '../infra/platform-admin-audit.repository';
import type { PlatformSignup } from '../platform-admin.contract';
import type { PlatformAdminActor } from '../platform-admin.guard';

/** Requests shown at once; pending ones come first. */
const LIST_LIMIT = 200;

const notFound = () =>
  new NotFoundException({
    code: 'RESOURCE_NOT_FOUND',
    message: 'Resource not found',
  });

/** Account requests waiting for a platform admin, and the decision on each (audited). */
@Injectable()
export class PlatformSignupsService {
  private readonly logger = new Logger(PlatformSignupsService.name);

  constructor(
    private readonly users: AuthUserService,
    private readonly audit: PlatformAdminAuditRepository,
    private readonly email: EmailService,
  ) {}

  async list(): Promise<PlatformSignup[]> {
    const users = await this.users.listUnapproved(LIST_LIMIT);
    return users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      status: user.signupApproval!,
      createdAt: user.createdAt.toISOString(),
    }));
  }

  /** `404` when the account does not exist or is already approved. */
  async approve(actor: PlatformAdminActor, userId: string): Promise<void> {
    const user = await this.unapproved(userId);
    await this.record(actor, 'signup_approved', user);
    if (!(await this.users.approveSignup(userId))) throw notFound();
    try {
      await this.email.enqueueWelcome({ to: user.email, name: user.name });
    } catch (error) {
      // The account is approved either way; the notice is only a courtesy.
      this.logger.warn(
        `Approval email not enqueued for ${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** `404` when the account is not pending. */
  async reject(actor: PlatformAdminActor, userId: string): Promise<void> {
    const user = await this.unapproved(userId);
    if (user.signupApproval !== 'pending') throw notFound();
    await this.record(actor, 'signup_rejected', user);
    if (!(await this.users.rejectSignup(userId))) throw notFound();
  }

  private async unapproved(userId: string): Promise<AuthUser> {
    const user = await this.users.findById(userId);
    if (!user?.signupApproval) throw notFound();
    return user;
  }

  /** The audit row comes first: if it cannot be written, nothing changes. */
  private async record(
    actor: PlatformAdminActor,
    action: 'signup_approved' | 'signup_rejected',
    user: AuthUser,
  ): Promise<void> {
    await this.audit.insert({
      actorUserId: actor.authUserId,
      actorEmail: actor.email,
      action,
      targetUserId: user.id,
      payload: { email: user.email },
      success: true,
      ipHash: actor.ipHash,
    });
  }
}
