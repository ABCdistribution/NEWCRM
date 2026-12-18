import { describe, expect, it } from 'vitest';
import {
  libelleStatutApk,
  lienDetailCommande,
  parseSource,
  parseStatutApk,
  STATUTS_COMMANDE_APK,
} from './commandes-filtres';

describe('parseSource', () => {
  it('accepte CRM et EDI, ignore le reste (= toutes les sources)', () => {
    expect(parseSource('CRM')).toBe('CRM');
    expect(parseSource('EDI')).toBe('EDI');
    for (const v of [undefined, '', 'crm', 'edi', 'autre', ['CRM'], null, 1]) expect(parseSource(v)).toBeUndefined();
  });
});

describe("statut des commandes saisies sur l'appli", () => {
  it('libellés : En attente / Confirmée', () => {
    expect(libelleStatutApk('EN_ATTENTE')).toBe('En attente');
    expect(libelleStatutApk('VALIDEE')).toBe('Confirmée');
    expect(STATUTS_COMMANDE_APK.map((s) => s.label)).toEqual(['En attente', 'Confirmée']);
  });

  it('parseStatutApk : accepte les deux statuts, ignore le reste', () => {
    expect(parseStatutApk('EN_ATTENTE')).toBe('EN_ATTENTE');
    expect(parseStatutApk('VALIDEE')).toBe('VALIDEE');
    for (const v of [undefined, '', 'validee', 'ANNULEE', ['VALIDEE'], null]) expect(parseStatutApk(v)).toBeUndefined();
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
