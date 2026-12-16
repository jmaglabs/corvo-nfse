import { PlatformSignupsService } from './platform-signups.service';

const actor = { authUserId: 'admin', email: 'boss@x.com', ipHash: null };
const missing = { response: { code: 'RESOURCE_NOT_FOUND' } };

function build(signupApproval: 'pending' | 'rejected' | null) {
  const users = {
    findById: jest.fn().mockResolvedValue({
      id: 'u1',
      email: 'maria@x.com',
      name: '',
      signupApproval,
      createdAt: new Date('2026-12-16T12:00:00Z'),
    }),
    approveSignup: jest.fn().mockResolvedValue(true),
    rejectSignup: jest.fn().mockResolvedValue(true),
  };
  const audit = { insert: jest.fn().mockResolvedValue({}) };
  const email = { enqueueWelcome: jest.fn().mockResolvedValue(undefined) };
  const service = new PlatformSignupsService(
    users as never,
    audit as never,
    email as never,
  );
  return { service, users, audit, email };
}

describe('PlatformSignupsService', () => {
  it('approves a pending account, records who did it and tells the person', async () => {
    const { service, users, audit, email } = build('pending');
    await service.approve(actor, 'u1');
    expect(audit.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'signup_approved',
        actorEmail: 'boss@x.com',
        targetUserId: 'u1',
      }),
    );
    expect(users.approveSignup).toHaveBeenCalledWith('u1');
    expect(email.enqueueWelcome).toHaveBeenCalledWith({
      to: 'maria@x.com',
      name: '',
    });
  });

  it('keeps the approval when the e-mail cannot be queued', async () => {
    const { service, email } = build('rejected');
    email.enqueueWelcome.mockRejectedValue(new Error('queue down'));
    await expect(service.approve(actor, 'u1')).resolves.toBeUndefined();
  });

  it('changes nothing when the audit row cannot be written', async () => {
    const { service, users, audit } = build('pending');
    audit.insert.mockRejectedValue(new Error('db down'));
    await expect(service.approve(actor, 'u1')).rejects.toThrow('db down');
    expect(users.approveSignup).not.toHaveBeenCalled();
  });

  it('has nothing to decide on an approved account', async () => {
    const { service, audit } = build(null);
    await expect(service.approve(actor, 'u1')).rejects.toMatchObject(missing);
    await expect(service.reject(actor, 'u1')).rejects.toMatchObject(missing);
    expect(audit.insert).not.toHaveBeenCalled();
  });

  it('rejects only a pending request, and sends no e-mail', async () => {
    const { service, users, email } = build('pending');
    await service.reject(actor, 'u1');
    expect(users.rejectSignup).toHaveBeenCalledWith('u1');
    expect(email.enqueueWelcome).not.toHaveBeenCalled();
    await expect(
      build('rejected').service.reject(actor, 'u1'),
    ).rejects.toMatchObject(missing);
  });
});
