import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../app/admin/apk/[nom]/route';
import { type Role } from './roles';

const mocks = vi.hoisted(() => ({ serverFetch: vi.fn(), exigerRole: vi.fn() }));
vi.mock('@/lib/api', () => ({ serverFetch: mocks.serverFetch }));
vi.mock('@/lib/roles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./roles')>()),
  exigerRole: mocks.exigerRole,
}));

const appel = (nom: string) => GET(new Request('http://x/admin/apk/' + nom), { params: Promise.resolve({ nom }) });

beforeEach(() => {
  mocks.serverFetch.mockReset();
  mocks.exigerRole.mockReset();
  mocks.exigerRole.mockResolvedValue({ role: 'ADMIN' });
  mocks.serverFetch.mockImplementation(async () => new Response('apk', { status: 200 }));
});

describe('GET /admin/apk/[nom]', () => {
  it('exige ADMIN seul', async () => {
    await appel('next-crm-1.0.apk');
    expect(mocks.exigerRole.mock.calls[0][0] as readonly Role[]).toEqual(['ADMIN']);
  });
  it('nom invalide : 404 sans appel API', async () => {
    expect((await appel('..%2Fetc')).status).toBe(404);
    expect((await appel('x.zip')).status).toBe(404);
    expect(mocks.serverFetch).not.toHaveBeenCalled();
  });
  it('relaie vers la route API de la version', async () => {
    const res = await appel('next-crm-1.0.apk');
    expect(mocks.serverFetch.mock.calls[0][0]).toBe('/admin/apk/telecharger/next-crm-1.0.apk');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="next-crm.apk"');
  });
});
