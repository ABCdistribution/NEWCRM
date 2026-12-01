import { describe, expect, it } from 'vitest';
import {
  detailLivraison,
  groupeLivraison,
  GROUPES_LIVRAISON,
  jourMois,
  jourMoisAnnee,
  libelleLivraison,
} from './livraison-logistique';

describe('libellés et couleurs par groupe', () => {
  it('donne le libellé français de chaque groupe', () => {
    expect(libelleLivraison({ groupe: 'DELIVERED', partielle: false })).toBe('Livrée');
    expect(libelleLivraison({ groupe: 'IN_TRANSIT', partielle: false })).toBe('En transit');
    expect(libelleLivraison({ groupe: 'LATE', partielle: false })).toBe('En retard');
    expect(libelleLivraison({ groupe: 'NOT_SHIPPED', partielle: false })).toBe('En préparation');
    expect(libelleLivraison({ groupe: 'UNKNOWN', partielle: false })).toBe('En cours');
  });

  it('ajoute « partielle » en gardant le groupe', () => {
    expect(libelleLivraison({ groupe: 'IN_TRANSIT', partielle: true })).toBe('En transit · partielle');
  });

  it('colore en vert, rouge, ambre ou neutre selon le groupe', () => {
    expect(GROUPES_LIVRAISON.DELIVERED.classes).toContain('emerald');
    for (const g of ['LATE', 'ANOMALY', 'DISPUTE'] as const) expect(GROUPES_LIVRAISON[g].classes).toContain('red');
    expect(GROUPES_LIVRAISON.RETURNED.classes).toContain('amber');
    expect(GROUPES_LIVRAISON.CANCELLED.classes).toContain('neutral');
  });

  it('replie un groupe inconnu sur « En cours »', () => {
    expect(groupeLivraison('AUTRE').label).toBe('En cours');
  });
});

describe('dates', () => {
  it('formate sans décalage de fuseau', () => {
    expect(jourMois('2026-03-07')).toBe('07/03');
    expect(jourMois('2026-03-07T23:30:00.000Z')).toBe('07/03');
    expect(jourMoisAnnee('2026-03-07')).toBe('07/03/2026');
    expect(jourMois(null)).toBeNull();
    expect(jourMois('n/a')).toBeNull();
  });
});

describe('ligne de détail', () => {
  const base = { transporteur: null, dateLivraison: null, datePrevue: null, colisLivres: null, colisTotal: null };

  it('est vide sans information', () => {
    expect(detailLivraison(base)).toBe('');
  });

  it('préfère la date de livraison à la date prévue', () => {
    expect(
      detailLivraison({ ...base, transporteur: 'DHL', dateLivraison: '2026-03-10', datePrevue: '2026-03-09', colisLivres: 5, colisTotal: 5 }),
    ).toBe('DHL · Livrée le 10/03 · 5/5 colis');
  });

  it('affiche la date prévue et les colis partiels', () => {
    expect(detailLivraison({ ...base, datePrevue: '2026-03-12', colisLivres: 2, colisTotal: 5 })).toBe(
      'Prévue le 12/03 · 2/5 colis',
    );
  });

  it('compte 0 colis livré si le nombre est inconnu', () => {
    expect(detailLivraison({ ...base, colisTotal: 3 })).toBe('0/3 colis');
  });
});
