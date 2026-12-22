import { describe, expect, it } from 'vitest';
import { etapesRealisees, heure, libelleEtape, photosParEtape, reponseLisible } from './visite-detail';

describe('détail de visite', () => {
  it('les étapes réalisées suivent l\'ordre du parcours, pas celui des horodatages', () => {
    const r = etapesRealisees([
      { etape: 'rayonFin', horodatage: '2026-12-01T10:30:00.000Z' },
      { etape: 'arrivee', horodatage: '2026-12-01T10:00:00.000Z' },
      { etape: 'inconnue', horodatage: null },
    ]);
    expect(r.map((e) => e.cle)).toEqual(['arrivee', 'rayonFin']);
  });

  it('les photos sont groupées par étape, les photos sans étape à la fin', () => {
    const g = photosParEtape([
      { id: '1', etape: 'rayonFin', createdAt: '' },
      { id: '2', etape: 'rayonArrivee', createdAt: '' },
      { id: '3', etape: 'rayonArrivee', createdAt: '' },
      { id: '4', etape: null, createdAt: '' },
    ]);
    expect(g.map((x) => [x.etape, x.photos.length])).toEqual([
      ['rayonArrivee', 2],
      ['rayonFin', 1],
      [null, 1],
    ]);
  });

  it('libellés et réponses lisibles', () => {
    expect(libelleEtape('dn')).toBe('Vérification DN');
    expect(libelleEtape('autre')).toBe('autre');
    expect(reponseLisible({ type: 'CASE_A_COCHER', valeur: 'true' })).toBe('Oui');
    expect(reponseLisible({ type: 'CASE_A_COCHER', valeur: 'false' })).toBe('Non');
    expect(reponseLisible({ type: 'NOTE_1_5', valeur: '4' })).toBe('4/5');
    expect(reponseLisible({ type: 'TEXTE', valeur: 'ok' })).toBe('ok');
    expect(reponseLisible({ type: 'CHOIX_MULTIPLE', valeur: '["Rupture","Prix"]' })).toBe('Rupture, Prix');
    expect(reponseLisible({ type: 'CHOIX_MULTIPLE', valeur: '[]' })).toBe('—');
    expect(reponseLisible({ type: 'CHOIX_MULTIPLE', valeur: '' })).toBe('—');
    expect(reponseLisible({ type: 'CHOIX_MULTIPLE', valeur: 'illisible' })).toBe('illisible');
    expect(heure(null)).toBeNull();
    expect(heure('pas une date')).toBeNull();
  });
});
