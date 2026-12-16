import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ID_EXEMPLE } from '@/test/pages-reelles';
import { GET } from '../app/news-fichier/[id]/route';
import { ErreurServiceIndisponible, TOUS_ROLES } from './roles';

const mocks = vi.hoisted(() => ({ serverFetch: vi.fn(), exigerRole: vi.fn() }));
vi.mock('@/lib/api', () => ({ serverFetch: mocks.serverFetch }));
vi.mock('@/lib/roles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./roles')>()),
  exigerRole: mocks.exigerRole,
}));

const appeler = (id: string) =>
  GET(new Request(`http://localhost:3001/news-fichier/${id}`), { params: Promise.resolve({ id }) });

const repondre = (type: string, status = 200) =>
  mocks.serverFetch.mockImplementation(async () => new Response('octets', { status, headers: { 'content-type': type } }));

beforeEach(() => {
  mocks.serverFetch.mockReset();
  mocks.exigerRole.mockReset();
  mocks.exigerRole.mockResolvedValue({ role: 'COMMERCIAL' });
  repondre('image/png');
});

describe('GET /news-fichier/[id]', () => {
  it('exige un rôle connu (les news sont lisibles par tous)', async () => {
    await appeler(ID_EXEMPLE);
    expect(mocks.exigerRole).toHaveBeenCalledWith(TOUS_ROLES);
  });

  it("rôle refusé : 404 sans appeler l'API ; API indisponible : 503", async () => {
    mocks.exigerRole.mockRejectedValue(new Error('refusé'));
    expect((await appeler(ID_EXEMPLE)).status).toBe(404);
    mocks.exigerRole.mockRejectedValue(new ErreurServiceIndisponible());
    expect((await appeler(ID_EXEMPLE)).status).toBe(503);
    expect(mocks.serverFetch).not.toHaveBeenCalled();
  });

  it('identifiant non UUID : 404 avant toute garde', async () => {
    expect((await appeler('../../users')).status).toBe(404);
    expect(mocks.exigerRole).not.toHaveBeenCalled();
    expect(mocks.serverFetch).not.toHaveBeenCalled();
  });

  it("appelle l'API sur le chemin du fichier de la news", async () => {
    await appeler(ID_EXEMPLE);
    expect(mocks.serverFetch).toHaveBeenCalledWith(`/news/${ID_EXEMPLE}/fichier`);
  });

  it('une image est servie en ligne, nosniff, avec une CSP restrictive', async () => {
    const ok = await appeler(ID_EXEMPLE);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/png');
    expect(ok.headers.get('content-disposition')).toBe('inline');
    expect(ok.headers.get('x-content-type-options')).toBe('nosniff');
    expect(ok.headers.get('content-security-policy')).toContain("default-src 'none'");
  });

  it('un PDF est servi en ligne (ouvert dans un nouvel onglet)', async () => {
    repondre('application/pdf; charset=binary');
    const ok = await appeler(ID_EXEMPLE);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('application/pdf');
    expect(ok.headers.get('content-disposition')).toBe('inline');
  });

  it.each(['text/html', 'image/svg+xml', 'application/octet-stream', ''])('type « %s » : refusé (404)', async (type) => {
    repondre(type);
    expect((await appeler(ID_EXEMPLE)).status).toBe(404);
  });

  it("refus de l'API : le statut est repris ; panne réseau : 502", async () => {
    repondre('image/png', 404);
    expect((await appeler(ID_EXEMPLE)).status).toBe(404);
    mocks.serverFetch.mockRejectedValue(new Error('réseau'));
    expect((await appeler(ID_EXEMPLE)).status).toBe(502);
  });
});
