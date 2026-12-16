import { describe, expect, it } from 'vitest';
import { ONGLET_CLIENT_PAR_DEFAUT, ongletsClientDisponibles, parseOngletClient } from './client-onglets';

describe('onglets de la fiche client', () => {
  it("l'onglet par défaut est la vue d'ensemble et existe pour tous", () => {
    expect(ONGLET_CLIENT_PAR_DEFAUT).toBe('apercu');
    expect(ongletsClientDisponibles(true)[0].id).toBe('apercu');
    expect(ongletsClientDisponibles(false)[0].id).toBe('apercu');
  });
  it('valeur absente, inconnue ou répétée : onglet par défaut', () => {
    expect(parseOngletClient(undefined, true)).toBe('apercu');
    expect(parseOngletClient('nimporte', true)).toBe('apercu');
    expect(parseOngletClient(['visites', 'commandes'], true)).toBe('apercu');
  });
  it('accepte chaque onglet proposé', () => {
    for (const o of ongletsClientDisponibles(true)) expect(parseOngletClient(o.id, true)).toBe(o.id);
  });
  it("Visites, Commandes et Performances n'existent que pour les rôles de l'historique", () => {
    expect(ongletsClientDisponibles(false).map((o) => o.id)).toEqual(['apercu', 'informations']);
    expect(parseOngletClient('visites', false)).toBe('apercu');
    expect(parseOngletClient('commandes', false)).toBe('apercu');
    expect(parseOngletClient('performances', false)).toBe('apercu');
    expect(parseOngletClient('informations', false)).toBe('informations');
  });
});

describe('libelleOngletClient', () => {
  it('ajoute le compteur aux seuls onglets Visites et Commandes', async () => {
    const { libelleOngletClient, ONGLETS_CLIENT } = await import('./client-onglets');
    const c = { visites: 10, commandes: 12 };
    const lib = (id: string) => libelleOngletClient(ONGLETS_CLIENT.find((o) => o.id === id)!, c);
    expect(lib('visites')).toBe('Visites (10)');
    expect(lib('commandes')).toBe('Commandes (12)');
    expect(lib('performances')).toBe('Performances');
    expect(libelleOngletClient(ONGLETS_CLIENT[1], null)).toBe('Visites');
  });
});
