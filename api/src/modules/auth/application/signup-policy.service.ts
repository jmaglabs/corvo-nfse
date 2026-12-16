import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { runAsSystem } from '@/infra/persistence/typeorm/tenant-context.storage';
import type { SignupApproval } from '../domain/auth-user';
import { ITenantInvitationRepository } from '../domain/tenant-invitation.repository';
import { AuthUserService } from './auth-user.service';
import { parsePlatformAdminEmails } from './platform-admin.policy';

export type SignupMode = 'open' | 'approval' | 'allowlist' | 'closed';

/** Lowercased, trimmed entries: `maria@x.com` or `@x.com`. Empty or missing means nobody. */
export function parseSignupAllowlist(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

function isListed(email: string, entries: readonly string[]): boolean {
  const domain = email.slice(email.lastIndexOf('@'));
  return entries.some((entry) =>
    entry.startsWith('@') ? entry === domain : entry === email,
  );
}

/**
 * Who may create a new account (AUTH_SIGNUP_MODE). It only gates new people:
 * an existing account always signs in.
 *  - open: anyone who proves an e-mail.
 *  - approval (self_hosted default): anyone who proves an e-mail asks for an account, and it only
 *    signs in after a platform admin approves it.
 *  - allowlist: e-mails or @domains in AUTH_SIGNUP_ALLOWLIST.
 *  - closed: nobody new, except what is below.
 * In approval, allowlist and closed, the platform admins (PLATFORM_ADMIN_EMAILS, so the
 * first admin of a fresh instance can get in) and e-mails with an open
 * invitation sent by a platform admin get in directly. An invitation sent by
 * anyone else only adds people who already have an account: otherwise every
 * workspace admin could bring outsiders into the instance.
 */
@Injectable()
export class SignupPolicyService {
  constructor(
    private readonly config: ConfigService,
    private readonly invitations: ITenantInvitationRepository,
    private readonly users: AuthUserService,
  ) {}

  mode(): SignupMode {
    return (
      this.config.get<SignupMode>('AUTH_SIGNUP_MODE') ??
      (this.config.get<string>('DEPLOYMENT_MODE') === 'self_hosted'
        ? 'approval'
        : 'open')
    );
  }

  private platformAdminEmails(): ReadonlySet<string> {
    return parsePlatformAdminEmails(
      this.config.get<string>('PLATFORM_ADMIN_EMAILS'),
    );
  }

  /** Platform admin or allowlisted: may sign up without any invitation. */
  private mayRegisterWithoutInvitation(email: string): boolean {
    if (this.platformAdminEmails().has(email)) return true;
    return (
      this.mode() === 'allowlist' &&
      isListed(
        email,
        parseSignupAllowlist(this.config.get<string>('AUTH_SIGNUP_ALLOWLIST')),
      )
    );
  }

  /**
   * Call before creating an auth user: throws 403 SIGNUP_DISABLED when this e-mail may not sign up,
   * and returns `pending` when the account may be created but still needs a platform admin.
   */
  async assertMayRegister(
    rawEmail: string,
  ): Promise<SignupApproval | undefined> {
    if (this.mode() === 'open') return;
    const email = rawEmail.trim().toLowerCase();
    if (this.mayRegisterWithoutInvitation(email)) return;
    const invited = await runAsSystem('signup-policy', () =>
      this.invitations.hasOpenInvitationForEmail(email, new Date(), [
        ...this.platformAdminEmails(),
      ]),
    );
    if (invited) return;
    if (this.mode() === 'approval') return 'pending';
    throw new ForbiddenException({
      code: 'SIGNUP_DISABLED',
      message: 'New accounts are not open here. Ask an administrator.',
    });
  }

  /** Call before opening a session: a pending or rejected account does not sign in. */
  assertApproved(user: {
    email: string;
    signupApproval?: SignupApproval | null;
  }): void {
    if (!user.signupApproval) return;
    if (this.platformAdminEmails().has(user.email.trim().toLowerCase())) return;
    const pending = user.signupApproval === 'pending';
    throw new ForbiddenException({
      code: pending ? 'ACCOUNT_PENDING_APPROVAL' : 'ACCOUNT_REJECTED',
      message: pending
        ? 'This account is waiting for an administrator to approve it.'
        : 'This account request was not approved.',
    });
  }

  /**
   * Call before sending an invitation. Where signup is not open, only a
   * platform admin may invite an e-mail that has no account yet.
   */
  async assertMayInvite(
    inviterUserId: string,
    rawEmail: string,
  ): Promise<void> {
    if (this.mode() === 'open') return;
    const email = rawEmail.trim().toLowerCase();
    if (this.mayRegisterWithoutInvitation(email)) return;
    if (await this.users.findByEmail(email)) return;
    const inviter = await this.users.findById(inviterUserId);
    if (
      inviter?.emailVerifiedAt &&
      this.platformAdminEmails().has(inviter.email.trim().toLowerCase())
    )
      return;
    throw new ForbiddenException({
      code: 'SIGNUP_DISABLED',
      message:
        'New accounts are not open here. Only a platform administrator can invite someone who has no account yet.',
    });
  }
}
