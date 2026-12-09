import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  formaterDateComplete,
  formaterRelatif,
  hrefAppareils,
  tronquerMessage,
  validerQueryAppareils,
} from './appareils';
import { ONGLETS, ongletValide } from '@/components/admin/onglets';

describe('validation de la query des appareils', () => {
  it('valeurs par défaut', () => {
    expect(validerQueryAppareils({})).toEqual({ statut: undefined, search: undefined, page: 1, limit: 25 });
  });
  it('liste blanche de statut', () => {
    expect(validerQueryAppareils({ statut: 'enRetard' }).statut).toBe('enRetard');
    expect(validerQueryAppareils({ statut: 'versionObsolete' }).statut).toBe('versionObsolete');
    expect(validerQueryAppareils({ statut: 'nimporte' }).statut).toBeUndefined();
    expect(validerQueryAppareils({ statut: '../x' }).statut).toBeUndefined();
  });
  it('page et limit bornées, non numériques ignorées', () => {
    expect(validerQueryAppareils({ page: '0' }).page).toBe(1);
    expect(validerQueryAppareils({ page: '-3' }).page).toBe(1);
    expect(validerQueryAppareils({ page: 'abc' }).page).toBe(1);
    expect(validerQueryAppareils({ page: '3' }).page).toBe(3);
    expect(validerQueryAppareils({ limit: '0' }).limit).toBe(1);
    expect(validerQueryAppareils({ limit: '500' }).limit).toBe(100);
    expect(validerQueryAppareils({ limit: '1.5' }).limit).toBe(25);
  });
  it('recherche rognée à 100 caractères', () => {
    expect(validerQueryAppareils({ search: ` ${'a'.repeat(150)} ` }).search).toHaveLength(100);
    expect(validerQueryAppareils({ search: '   ' }).search).toBeUndefined();
  });
});

describe('formatage des appareils', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  it('relatif', () => {
    expect(formaterRelatif('2026-12-09T11:59:40Z', now)).toBe("à l'instant");
    expect(formaterRelatif('2026-12-09T11:30:00Z', now)).toBe('il y a 30 min');
    expect(formaterRelatif('2026-12-09T09:00:00Z', now)).toBe('il y a 3 h');
    expect(formaterRelatif('2026-12-06T12:00:00Z', now)).toBe('il y a 3 j');
    expect(formaterRelatif(null, now)).toBe('—');
    expect(formaterRelatif('nope', now)).toBe('—');
  });
  it('date complète', () => {
    expect(formaterDateComplete('2026-12-09T10:00:00Z')).toContain('2026');
    expect(formaterDateComplete(undefined)).toBe('—');
  });
  it('message tronqué', () => {
    expect(tronquerMessage('court')).toBe('court');
    expect(tronquerMessage('x'.repeat(200))).toHaveLength(80);
    expect(tronquerMessage(null)).toBe('');
  });
  it('liens des cartes', () => {
    expect(hrefAppareils({})).toBe('/admin?onglet=mobile');
    expect(hrefAppareils({ statut: 'enErreur', search: 'a b' })).toBe('/admin?onglet=mobile&statut=enErreur&search=a+b');
  });
});

describe('onglet mobile', () => {
  it('est actif (plus « bientôt »)', () => {
    expect(ONGLETS.find((o) => o.id === 'mobile')?.bientot).toBeFalsy();
    expect(ongletValide('mobile')).toBe('mobile');
  });
  it("la page /admin reste réservée à l'ADMIN et route l'onglet", () => {
    const src = readFileSync('src/app/(app)/(direction)/admin/page.tsx', 'utf8');
    expect(src).toContain("requireRole(['ADMIN'])");
    expect(src).toContain("case 'mobile'");
  });
});
