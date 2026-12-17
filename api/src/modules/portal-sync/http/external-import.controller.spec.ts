import 'reflect-metadata';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { REQUIRED_TENANT_PERMISSION } from '@/modules/auth/require-permission.decorator';
import {
  ConfigureExternalImportDto,
  ExternalImportController,
} from './external-import.controller';

const ID = '5d0c8a52-2f4b-4c1b-8d0d-0d6c1a9e1b02';
const req = {
  authContext: {
    activeTenantId: 'tenant-1',
    executionEnvironment: 'live',
    scope: 'live',
  },
} as never;

describe('ExternalImportController', () => {
  const status = jest.fn();
  const configure = jest.fn();
  const syncNow = jest.fn();
  const controller = new ExternalImportController({
    status,
    configure,
    syncNow,
  } as never);

  beforeEach(() => jest.resetAllMocks());

  it('GET answers how the import is going in the data envelope', async () => {
    status.mockResolvedValue({ enabled: true });
    await expect(controller.get(ID, req)).resolves.toEqual({
      data: { enabled: true },
    });
    expect(status).toHaveBeenCalledWith('tenant-1', expect.anything(), ID);
  });

  it('PUT turns the import on or off', async () => {
    configure.mockResolvedValue({ enabled: true });
    const body = { enabled: true, from: '2026-10-01' };
    await expect(controller.configure(ID, body, req)).resolves.toEqual({
      data: { enabled: true },
    });
    expect(configure).toHaveBeenCalledWith(
      'tenant-1',
      expect.anything(),
      ID,
      body,
    );
  });

  it('POST sync asks for a read', async () => {
    syncNow.mockResolvedValue({ enabled: true });
    await controller.sync(ID, req);
    expect(syncNow).toHaveBeenCalledWith('tenant-1', expect.anything(), ID);
  });

  it('uses the permissions of the other company routes: view to read, manage to write', () => {
    const permission = (name: keyof ExternalImportController) =>
      Reflect.getMetadata(
        REQUIRED_TENANT_PERMISSION,
        ExternalImportController.prototype[name],
      ) as unknown;
    expect(permission('get')).toBe('nfse.companies.view');
    expect(permission('configure')).toBe('nfse.companies.manage');
    expect(permission('sync')).toBe('nfse.companies.manage');
  });

  it('validates the body', async () => {
    const body = (value: object) =>
      validate(plainToInstance(ConfigureExternalImportDto, value));
    expect(await body({ enabled: true, from: '2026-10-01' })).toHaveLength(0);
    expect(await body({ enabled: false })).toHaveLength(0);
    expect(await body({ from: '2026-10-01' })).not.toHaveLength(0);
    expect(await body({ enabled: true, from: '01/10/2026' })).not.toHaveLength(
      0,
    );
    expect(await body({ enabled: true, from: '2026-13-01' })).not.toHaveLength(
      0,
    );
  });
});
