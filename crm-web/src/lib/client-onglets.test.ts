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
