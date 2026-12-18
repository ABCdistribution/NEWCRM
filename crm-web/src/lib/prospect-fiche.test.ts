import { describe, expect, it } from 'vitest';
import { aPhotoContrat, dateJour, dnConcurrenceAffichage, estImageAffichable } from './prospect-fiche';

describe('estImageAffichable', () => {
  it('accepte jpeg, png et webp, avec paramètres ou casse différente', () => {
    expect(estImageAffichable('image/jpeg')).toBe(true);
    expect(estImageAffichable('image/png')).toBe(true);
    expect(estImageAffichable('image/webp')).toBe(true);
    expect(estImageAffichable('IMAGE/JPEG; charset=binary')).toBe(true);
  });

  it('refuse les autres types (svg, gif, pdf, vide)', () => {
    expect(estImageAffichable('image/svg+xml')).toBe(false);
    expect(estImageAffichable('image/gif')).toBe(false);
    expect(estImageAffichable('application/pdf')).toBe(false);
    expect(estImageAffichable('')).toBe(false);
    expect(estImageAffichable(null)).toBe(false);
    expect(estImageAffichable(undefined)).toBe(false);
  });
});

describe('dateJour', () => {
  it('formate en jj/mm/aaaa dans le fuseau de Paris', () => {
    expect(dateJour('2026-12-02T10:00:00.000Z')).toBe('02/12/2026');
    // 23h30 UTC = lendemain à Paris
    expect(dateJour('2026-12-02T23:30:00.000Z')).toBe('03/12/2026');
  });

  it('renvoie une chaîne vide si absente ou invalide', () => {
    expect(dateJour(null)).toBe('');
    expect(dateJour(undefined)).toBe('');
    expect(dateJour('pas une date')).toBe('');
  });
});

describe('dnConcurrenceAffichage', () => {
  it('renvoie null quand la valeur est absente', () => {
    expect(dnConcurrenceAffichage({})).toBeNull();
    expect(dnConcurrenceAffichage({ dnConcurrence: null, dnConcurrenceLe: '2026-12-02T10:00:00Z' })).toBeNull();
  });

  it('affiche zéro (valeur renseignée)', () => {
    expect(dnConcurrenceAffichage({ dnConcurrence: 0 })).toEqual({ valeur: '0', date: '', par: '' });
  });

  it('renvoie valeur, date et auteur', () => {
    expect(
      dnConcurrenceAffichage({
        dnConcurrence: 12,
        dnConcurrenceLe: '2026-12-02T10:00:00Z',
        dnConcurrencePar: { displayName: 'Marie Durand' },
      }),
    ).toEqual({ valeur: '12', date: '02/12/2026', par: 'Marie Durand' });
  });
});

describe('aPhotoContrat', () => {
  it('vrai si au moins une pièce jointe est une image', () => {
    expect(aPhotoContrat([{ mime: 'application/pdf' }, { mime: 'image/jpeg' }])).toBe(true);
  });
  it('faux sans image, liste vide ou absente', () => {
    expect(aPhotoContrat([{ mime: 'application/pdf' }])).toBe(false);
    expect(aPhotoContrat([])).toBe(false);
    expect(aPhotoContrat(null)).toBe(false);
  });
});
