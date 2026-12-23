import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../app/admin/apk/route';
import { ErreurServiceIndisponible, type Role } from './roles';

const mocks = vi.hoisted(() => ({ serverFetch: vi.fn(), exigerRole: vi.fn() }));
vi.mock('@/lib/api', () => ({ serverFetch: mocks.serverFetch }));
vi.mock('@/lib/roles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./roles')>()),
  exigerRole: mocks.exigerRole,
}));

beforeEach(() => {
  mocks.serverFetch.mockReset();
  mocks.exigerRole.mockReset();
  mocks.exigerRole.mockResolvedValue({ role: 'ADMIN' });
  mocks.serverFetch.mockImplementation(
    async () => new Response('apk', { status: 200, headers: { 'content-length': '3' } }),
  );
});

describe('GET /admin/apk', () => {
  it('exige ADMIN seul', async () => {
    await GET();
    expect(mocks.exigerRole.mock.calls[0][0] as readonly Role[]).toEqual(['ADMIN']);
  });

  it('rôle refusé : 404 sans appel API', async () => {
    mocks.exigerRole.mockRejectedValue(new Error('refusé'));
    const res = await GET();
    expect(res.status).toBe(404);
    expect(mocks.serverFetch).not.toHaveBeenCalled();
  });

  it('API indisponible à la garde : 503', async () => {
    mocks.exigerRole.mockRejectedValue(new ErreurServiceIndisponible());
    expect((await GET()).status).toBe(503);
  });

  it('relaie le flux avec les bons en-têtes', async () => {
    const res = await GET();
    expect(mocks.serverFetch.mock.calls[0][0]).toBe('/admin/apk/telecharger');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/vnd.android.package-archive');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="next-crm.apk"');
    expect(res.headers.get('content-length')).toBe('3');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.text()).toBe('apk');
  });

  it('404 de l\'API relayé, réseau en panne : 502', async () => {
    mocks.serverFetch.mockImplementation(async () => new Response(null, { status: 404 }));
    expect((await GET()).status).toBe(404);
    mocks.serverFetch.mockRejectedValue(new Error('réseau'));
    expect((await GET()).status).toBe(502);
  });
});
