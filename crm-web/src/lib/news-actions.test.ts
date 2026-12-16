import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ID_EXEMPLE } from '@/test/pages-reelles';
import { saveNews } from './news-actions';

const mocks = vi.hoisted(() => ({ serverFetch: vi.fn(), exigerRole: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('./api', () => ({ serverFetch: mocks.serverFetch }));
vi.mock('./roles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./roles')>()),
  exigerRole: mocks.exigerRole,
}));

const json = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'content-type': 'application/json' } });

function formulaire(extra: Record<string, string | File> = {}): FormData {
  const f = new FormData();
  f.set('titre', 'Titre');
  f.set('contenu', 'Contenu');
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return f;
}
const pdf = (taille = 100, type = 'application/pdf') => new File([new Uint8Array(taille)], 'doc.pdf', { type });

beforeEach(() => {
  mocks.serverFetch.mockReset();
  mocks.exigerRole.mockReset();
  mocks.exigerRole.mockResolvedValue({ role: 'MARKETING' });
});

describe('saveNews avec fichier', () => {
  it('contrôle le fichier avant toute écriture (type, taille)', async () => {
    const r1 = await saveNews({ error: null }, formulaire({ fichier: pdf(10, 'text/html') }));
    expect(r1.error).toMatch(/non accepté/);
    const r2 = await saveNews({ error: null }, formulaire({ fichier: pdf(10 * 1024 * 1024 + 1) }));
    expect(r2.error).toMatch(/10 Mo/);
    expect(mocks.serverFetch).not.toHaveBeenCalled();
  });

  it("création : envoie le fichier à l'id de la news créée", async () => {
    mocks.serverFetch
      .mockResolvedValueOnce(json({ id: ID_EXEMPLE }, 201))
      .mockResolvedValueOnce(json({ nom: 'doc.pdf', mime: 'application/pdf', taille: 100 }, 201));
    const r = await saveNews({ error: null }, formulaire({ fichier: pdf() }));
    expect(r).toEqual({ error: null, ok: true });
    expect(mocks.serverFetch.mock.calls[0][0]).toBe('/news');
    expect(mocks.serverFetch.mock.calls[1][0]).toBe(`/news/${ID_EXEMPLE}/fichier`);
    expect(mocks.serverFetch.mock.calls[1][1].method).toBe('POST');
    expect(mocks.serverFetch.mock.calls[1][1].body).toBeInstanceOf(FormData);
  });

  it("création : si le fichier échoue, la news existe et l'id est renvoyé (pas de doublon)", async () => {
    mocks.serverFetch
      .mockResolvedValueOnce(json({ id: ID_EXEMPLE }, 201))
      .mockResolvedValueOnce(json({ message: 'Fichier illisible.' }, 400));
    const r = await saveNews({ error: null }, formulaire({ fichier: pdf() }));
    expect(r.ok).toBeFalsy();
    expect(r.newsId).toBe(ID_EXEMPLE);
    expect(r.error).toContain('La news a été créée');
    expect(r.error).toContain('Fichier illisible.');
  });

  it('modification : retrait du fichier par DELETE', async () => {
    mocks.serverFetch.mockResolvedValueOnce(json({ id: ID_EXEMPLE })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    const r = await saveNews({ error: null }, formulaire({ id: ID_EXEMPLE, retirerFichier: 'on' }));
    expect(r.ok).toBe(true);
    expect(mocks.serverFetch.mock.calls[1][0]).toBe(`/news/${ID_EXEMPLE}/fichier`);
    expect(mocks.serverFetch.mock.calls[1][1].method).toBe('DELETE');
  });

  it('un nouveau fichier prime sur la case « Retirer »', async () => {
    mocks.serverFetch.mockResolvedValueOnce(json({ id: ID_EXEMPLE })).mockResolvedValueOnce(json({}, 201));
    await saveNews({ error: null }, formulaire({ id: ID_EXEMPLE, retirerFichier: 'on', fichier: pdf() }));
    expect(mocks.serverFetch.mock.calls[1][1].method).toBe('POST');
  });

  it('sans fichier : un seul appel, comme avant', async () => {
    mocks.serverFetch.mockResolvedValueOnce(json({ id: ID_EXEMPLE }, 201));
    const r = await saveNews({ error: null }, formulaire({ fichier: new File([], '') }));
    expect(r.ok).toBe(true);
    expect(mocks.serverFetch).toHaveBeenCalledTimes(1);
  });

  it('rôle refusé : aucun appel', async () => {
    mocks.exigerRole.mockRejectedValue(new Error('refusé'));
    const r = await saveNews({ error: null }, formulaire({ fichier: pdf() }));
    expect(r.error).toBeTruthy();
    expect(mocks.serverFetch).not.toHaveBeenCalled();
  });
});
