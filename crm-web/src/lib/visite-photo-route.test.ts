import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ID_EXEMPLE, ID_EXEMPLE_2 } from '@/test/pages-reelles';
import { GET } from '../app/visite-photo/[id]/[photoId]/route';
import { ErreurServiceIndisponible, ROLES_COMMANDES_VISITES } from './roles';

const mocks = vi.hoisted(() => ({ serverFetch: vi.fn(), exigerRole: vi.fn() }));
vi.mock('@/lib/api', () => ({ serverFetch: mocks.serverFetch }));
vi.mock('@/lib/roles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./roles')>()),
  exigerRole: mocks.exigerRole,
}));

const appeler = (id: string, photoId: string) =>
  GET(new Request(`http://localhost:3001/visite-photo/${id}/${photoId}`), { params: Promise.resolve({ id, photoId }) });

beforeEach(() => {
  mocks.serverFetch.mockReset();
  mocks.exigerRole.mockReset();
  mocks.exigerRole.mockResolvedValue({ role: 'COMMERCIAL' });
  mocks.serverFetch.mockImplementation(
    async () => new Response('octets', { status: 200, headers: { 'content-type': 'image/jpeg' } }),
  );
});

describe('GET /visite-photo/[id]/[photoId]', () => {
  it('exige les rôles de la liste des visites', async () => {
    await appeler(ID_EXEMPLE, ID_EXEMPLE_2);
    expect(mocks.exigerRole).toHaveBeenCalledWith(ROLES_COMMANDES_VISITES);
  });

  it('rôle refusé : 404 sans appeler l\'API ; API indisponible : 503', async () => {
    mocks.exigerRole.mockRejectedValue(new Error('refusé'));
    expect((await appeler(ID_EXEMPLE, ID_EXEMPLE_2)).status).toBe(404);
    mocks.exigerRole.mockRejectedValue(new ErreurServiceIndisponible());
    expect((await appeler(ID_EXEMPLE, ID_EXEMPLE_2)).status).toBe(503);
    expect(mocks.serverFetch).not.toHaveBeenCalled();
  });

  it('identifiants non UUID : 404 avant toute garde', async () => {
    expect((await appeler('../../users', ID_EXEMPLE_2)).status).toBe(404);
    expect(mocks.exigerRole).not.toHaveBeenCalled();
  });

  it('une image est servie en ligne, nosniff ; un autre type est refusé', async () => {
    const ok = await appeler(ID_EXEMPLE, ID_EXEMPLE_2);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/jpeg');
    expect(ok.headers.get('content-disposition')).toBe('inline');
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff');

    mocks.serverFetch.mockImplementation(
      async () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }),
    );
    expect((await appeler(ID_EXEMPLE, ID_EXEMPLE_2)).status).toBe(404);
  });

  it('refus de l\'API (hors périmètre) : le statut est repris', async () => {
    mocks.serverFetch.mockImplementation(async () => new Response(null, { status: 404 }));
    expect((await appeler(ID_EXEMPLE, ID_EXEMPLE_2)).status).toBe(404);
  });
});
