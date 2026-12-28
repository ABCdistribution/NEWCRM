import { describe, expect, it } from 'vitest';
import {
  libelleStatutApk,
  lienDetailCommande,
  parseSource,
  parseLivraison,
  FILTRES_LIVRAISON,
} from './commandes-filtres';

describe('parseSource', () => {
  it('accepte CRM et EDI, ignore le reste (= toutes les sources)', () => {
    expect(parseSource('CRM')).toBe('CRM');
    expect(parseSource('EDI')).toBe('EDI');
    for (const v of [undefined, '', 'crm', 'edi', 'autre', ['CRM'], null, 1]) expect(parseSource(v)).toBeUndefined();
  });
});

describe('statut et livraison', () => {
  it('libellés des statuts appli', () => {
    expect([libelleStatutApk('EN_ATTENTE'), libelleStatutApk('VALIDEE')]).toEqual(['En attente', 'Confirmée']);
  });

  it('parseLivraison : accepte les choix du filtre, ignore le reste', () => {
    for (const f of FILTRES_LIVRAISON) expect(parseLivraison(f.id)).toBe(f.id);
    for (const v of [undefined, '', 'EXPEDIEE', 'livree', ['LIVREE'], null]) expect(parseLivraison(v)).toBeUndefined();
  });
});

describe('lienDetailCommande', () => {
  const id = '3f2b8c1e-0a4d-4c55-9e1b-7d6a5c4b3a21';
  it('ERP : /commandes/<id>', () => {
    expect(lienDetailCommande({ detailType: 'erp', detailId: id })).toBe(`/commandes/${id}`);
  });
  it('appli : /commandes/apk/<id>, et un id douteux est encodé', () => {
    expect(lienDetailCommande({ detailType: 'apk', detailId: id })).toBe(`/commandes/apk/${id}`);
    expect(lienDetailCommande({ detailType: 'apk', detailId: '../x' })).toBe('/commandes/apk/..%2Fx');
  });
});
