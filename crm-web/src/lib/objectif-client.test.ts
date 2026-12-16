import { describe, expect, it } from 'vitest';
import { calculerObjectifClient, objectifRetenu } from './objectif-client';

describe('objectifRetenu', () => {
  it('année en cours d’abord, sinon la première année suivante, jamais une année passée', () => {
    expect(objectifRetenu([{ annee: 2027, cibleCa: 36000 }, { annee: 2026, cibleCa: 24000 }], 2026)?.annee).toBe(2026);
    expect(objectifRetenu([{ annee: 2028, cibleCa: 60000 }, { annee: 2027, cibleCa: 36000 }], 2026)?.annee).toBe(2027);
    expect(objectifRetenu([{ annee: 2025, cibleCa: 1000 }], 2026)).toBeNull();
  });
  it('ignore les objectifs nuls, négatifs ou illisibles', () => {
    expect(objectifRetenu([{ annee: 2026, cibleCa: 0 }], 2026)).toBeNull();
    expect(objectifRetenu([{ annee: 2026, cibleCa: Number('x') }], 2026)).toBeNull();
    expect(objectifRetenu(undefined, 2026)).toBeNull();
  });
});

describe('calculerObjectifClient', () => {
  const courbe = [1000, 2000, 3000, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  it('réalisé cumulé et du mois sur l’objectif annuel et son douzième', () => {
    const r = calculerObjectifClient({ objectifs: [{ annee: 2026, cibleCa: 12000 }], anneeCourante: 2026, mois: 3, courbeN: courbe });
    expect(r).toMatchObject({ annee: 2026, annuel: 12000, mensuel: 1000, caAnnee: 6000, caMois: 3000, tauxAnnee: 50, tauxMois: 300, anneeCa: 2026, memeAnnee: true });
  });
  it('objectif 2027 seul en 2026 : retenu, mais le réalisé 2026 est signalé comme d’une autre année', () => {
    const r = calculerObjectifClient({ objectifs: [{ annee: 2027, cibleCa: 12000 }], anneeCourante: 2026, mois: 12, courbeN: courbe, anneeCa: 2026 });
    expect(r).toMatchObject({ annee: 2027, anneeCa: 2026, memeAnnee: false, annuel: 12000 });
  });
  it('sans objectif : rien', () => {
    expect(calculerObjectifClient({ objectifs: [], anneeCourante: 2026, mois: 3, courbeN: courbe })).toBeNull();
  });
});
