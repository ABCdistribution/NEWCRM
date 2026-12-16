import { describe, expect, it } from 'vitest';
import {
  ACCEPT_FICHIER_NEWS,
  FICHIER_NEWS_TAILLE_MAX,
  erreurFichierNews,
  estImageNews,
  estPdfNews,
  tailleLisible,
  urlFichierNews,
} from './news-fichier';

describe('erreurFichierNews', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'IMAGE/PNG'])('accepte %s', (type) => {
    expect(erreurFichierNews({ size: 1000, type })).toBeNull();
  });

  it('accepte exactement 10 Mo, refuse au-delà', () => {
    expect(erreurFichierNews({ size: FICHIER_NEWS_TAILLE_MAX, type: 'application/pdf' })).toBeNull();
    expect(erreurFichierNews({ size: FICHIER_NEWS_TAILLE_MAX + 1, type: 'application/pdf' })).toBe(
      'Fichier trop volumineux (10 Mo maximum).',
    );
  });

  it('refuse un fichier vide', () => {
    expect(erreurFichierNews({ size: 0, type: 'image/png' })).toBe('Le fichier est vide.');
  });

  it.each(['image/svg+xml', 'text/html', 'application/zip', 'application/msword', ''])('refuse %s', (type) => {
    expect(erreurFichierNews({ size: 10, type })).toMatch(/non accepté/);
  });
});

describe('aides', () => {
  it("l'attribut accept liste les cinq types", () => {
    expect(ACCEPT_FICHIER_NEWS.split(',')).toEqual([
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'application/pdf',
    ]);
  });

  it('distingue images et PDF', () => {
    expect(estImageNews({ nom: 'a.png', mime: 'image/png', taille: 1 })).toBe(true);
    expect(estImageNews({ nom: 'a.pdf', mime: 'application/pdf', taille: 1 })).toBe(false);
    expect(estPdfNews({ nom: 'a.pdf', mime: 'application/pdf', taille: 1 })).toBe(true);
    expect(estImageNews(null)).toBe(false);
    expect(estPdfNews(null)).toBe(false);
  });

  it('tailleLisible', () => {
    expect(tailleLisible(850)).toBe('850 o');
    expect(tailleLisible(12 * 1024)).toBe('12 Ko');
    expect(tailleLisible(2.4 * 1024 * 1024)).toBe('2,4 Mo');
  });

  it("urlFichierNews encode l'id et la version", () => {
    expect(urlFichierNews('abc', '2026-12-16T10:00:00Z-5')).toBe('/news-fichier/abc?v=2026-12-16T10%3A00%3A00Z-5');
  });
});
