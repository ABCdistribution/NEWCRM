import { describe, expect, it } from 'vitest';
import { joursDe, libelleFrequence, prochaineOccurrence, rangClasse, resumeRegle } from './recurrence-utils';

describe('règles de récurrence : fonctions pures', () => {
  it('joursDe : entiers valides, sans doublon, triés', () => {
    expect(joursDe('4,1,4,7,0,x')).toEqual([1, 4]);
    expect(joursDe('')).toEqual([]);
  });

  it('libelleFrequence', () => {
    expect(libelleFrequence(1)).toBe('Chaque semaine');
    expect(libelleFrequence(7)).toBe('Toutes les 7 semaines');
  });

  it('resumeRegle : une phrase selon les jours et la fréquence', () => {
    expect(resumeRegle([], 1)).toBeNull();
    expect(resumeRegle([2, 4], 2)).toBe('Une visite sera automatiquement planifiée le mardi et jeudi, toutes les 2 semaines.');
    expect(resumeRegle([1], 1)).toBe('Une visite sera automatiquement planifiée le lundi, chaque semaine.');
    expect(resumeRegle([4, 1, 2], 3)).toBe('Une visite sera automatiquement planifiée le lundi, mardi et jeudi, toutes les 3 semaines.');
  });

  it('prochaineOccurrence : chaque semaine, le jour même compte', () => {
    // 2026-12-15 est un mardi.
    const r = { jours: '2,4', recurrence: 1, dateDebut: '2026-11-02T00:00:00.000Z', dateFin: null };
    expect(prochaineOccurrence(r, '2026-12-15')).toBe('2026-12-15');
    expect(prochaineOccurrence(r, '2026-12-16')).toBe('2026-12-17');
    expect(prochaineOccurrence(r, '2026-12-18')).toBe('2026-12-22');
  });

  it('prochaineOccurrence : toutes les 2 semaines à partir de la semaine de début', () => {
    // Début lundi 2026-12-14 : semaines du 14 et du 28 décembre.
    const r = { jours: '1', recurrence: 2, dateDebut: '2026-12-14', dateFin: null };
    expect(prochaineOccurrence(r, '2026-12-15')).toBe('2026-12-28');
    expect(prochaineOccurrence(r, '2026-12-28')).toBe('2026-12-28');
  });

  it('prochaineOccurrence : rien avant le début (la première visite est à la date de début), rien après la fin', () => {
    const r = { jours: '1,3', recurrence: 1, dateDebut: '2026-12-16', dateFin: '2026-12-31' };
    expect(prochaineOccurrence(r, '2026-12-01')).toBe('2026-12-16'); // mercredi de la semaine de début
    expect(prochaineOccurrence(r, '2026-12-31')).toBeNull(); // plus de lundi ni de mercredi avant la fin
    expect(prochaineOccurrence({ ...r, jours: '' }, '2026-12-01')).toBeNull();
  });

  it('rangClasse : A++ d’abord, inconnues à la fin', () => {
    const ordre = ['A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].map(rangClasse);
    expect([...ordre].sort((a, b) => a - b)).toEqual(ordre);
    expect(rangClasse(null)).toBe(99);
    expect(rangClasse('Z')).toBe(99);
  });
});
