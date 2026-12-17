import { ExternalImportService } from './external-import.service';

const TENANT = 'tenant-a';
const COMPANY = 'company-1';
const NOW = new Date('2026-12-10T15:00:00Z');

function setup(
  over: {
    cursor?: Record<string, unknown> | null;
    targets?: Array<{ companyId: string; environment: string }>;
  } = {},
) {
  const repository = {
    findCursor: jest.fn().mockResolvedValue(
      over.cursor === undefined
        ? {
            externalImportFrom: '2026-10-01',
            lastRunAt: new Date('2026-12-10T14:00:00Z'),
            lastError: null,
          }
        : over.cursor,
    ),
    listTargets: jest
      .fn()
      .mockResolvedValue(
        over.targets ?? [{ companyId: COMPANY, environment: 'live' }],
      ),
    externalImportCounts: jest
      .fn()
      .mockResolvedValue({ imported: 12, pending: 0 }),
    setExternalImport: jest.fn().mockResolvedValue(undefined),
    requestRun: jest.fn().mockResolvedValue(undefined),
  };
  const companies = { findById: jest.fn().mockResolvedValue({}) };
  return {
    service: new ExternalImportService(repository as never, companies as never),
    repository,
    companies,
  };
}

describe('ExternalImportService', () => {
  it('tells how the import is going', async () => {
    const { service } = setup();

    await expect(service.status(TENANT, 'live', COMPANY)).resolves.toEqual({
      available: true,
      enabled: true,
      from: '2026-10-01',
      certificateReady: true,
      lastRunAt: '2026-12-10T14:00:00.000Z',
      lastError: null,
      imported: 12,
      pending: 0,
    });
  });

  it('is off for a company with no cursor yet, and warns when there is no certificate', async () => {
    const { service } = setup({ cursor: null, targets: [] });

    await expect(
      service.status(TENANT, 'live', COMPANY),
    ).resolves.toMatchObject({
      enabled: false,
      from: null,
      certificateReady: false,
      lastRunAt: null,
    });
  });

  it('answers 404 for a company that is not the caller’s', async () => {
    const { service, companies, repository } = setup();
    companies.findById.mockRejectedValue(new Error('not found'));

    await expect(service.status(TENANT, 'live', COMPANY)).rejects.toThrow(
      'not found',
    );
    await expect(
      service.configure(TENANT, 'live', COMPANY, {
        enabled: true,
        from: '2026-10-01',
      }),
    ).rejects.toThrow('not found');
    expect(repository.setExternalImport).not.toHaveBeenCalled();
  });

  it('turns the import on from the chosen day', async () => {
    const { service, repository } = setup();

    await service.configure(
      TENANT,
      'live',
      COMPANY,
      { enabled: true, from: '2026-10-01' },
      NOW,
    );

    expect(repository.setExternalImport).toHaveBeenCalledWith(
      TENANT,
      { companyId: COMPANY, environment: 'live' },
      '2026-10-01',
      NOW,
    );
  });

  it('accepts today, by the calendar of Brasília', async () => {
    const { service, repository } = setup();
    // 01:00 UTC on the 11th is still the 10th in Brasília.
    const late = new Date('2026-12-11T01:00:00Z');

    await service.configure(
      TENANT,
      'live',
      COMPANY,
      { enabled: true, from: '2026-12-10' },
      late,
    );

    expect(repository.setExternalImport).toHaveBeenCalled();
  });

  it('refuses a day in the future, a missing day, and the test environment', async () => {
    const { service, repository } = setup();

    await expect(
      service.configure(
        TENANT,
        'live',
        COMPANY,
        { enabled: true, from: '2026-12-11' },
        NOW,
      ),
    ).rejects.toThrow('future');
    await expect(
      service.configure(TENANT, 'live', COMPANY, { enabled: true }, NOW),
    ).rejects.toThrow('Choose the day');
    await expect(
      service.configure(
        TENANT,
        'test',
        COMPANY,
        { enabled: true, from: '2026-10-01' },
        NOW,
      ),
    ).rejects.toThrow('live');
    expect(repository.setExternalImport).not.toHaveBeenCalled();
  });

  it('turns it off whatever date comes along', async () => {
    const { service, repository } = setup();

    await service.configure(
      TENANT,
      'live',
      COMPANY,
      { enabled: false, from: '2026-10-01' },
      NOW,
    );

    expect(repository.setExternalImport).toHaveBeenCalledWith(
      TENANT,
      { companyId: COMPANY, environment: 'live' },
      null,
      NOW,
    );
  });

  it('asks for a read soon', async () => {
    const { service, repository } = setup();

    await service.syncNow(TENANT, 'live', COMPANY, NOW);

    expect(repository.requestRun).toHaveBeenCalledWith(
      TENANT,
      { companyId: COMPANY, environment: 'live' },
      NOW,
    );
  });
});
