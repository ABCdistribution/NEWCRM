import { describe, expect, it } from 'vitest';
import {
  libelleStatutApk,
  ongletParDefaut,
  parseOngletCommandes,
  parseStatutApk,
  STATUTS_COMMANDE_APK,
} from './commandes-onglets';

describe('onglet par défaut', () => {
  it('COMMERCIAL : commandes promoteurs', () => {
    expect(ongletParDefaut('COMMERCIAL')).toBe('promoteurs');
  });

  it.each(['ADMIN', 'DIRECTION', 'DIRECTEUR_REGIONAL', 'CHEF_SECTEUR', 'ADV', 'MARKETING'] as const)(
    '%s : commandes EDI',
    (role) => {
      expect(ongletParDefaut(role)).toBe('edi');
    },
  );
});

describe('parseOngletCommandes', () => {
  it('valeurs valides : conservées quel que soit le rôle', () => {
    expect(parseOngletCommandes('edi', 'COMMERCIAL')).toBe('edi');
    expect(parseOngletCommandes('promoteurs', 'ADMIN')).toBe('promoteurs');
  });

  it.each([undefined, '', 'EDI', 'autre', ['edi', 'promoteurs'], null, 1])(
    'valeur %j : onglet par défaut du rôle',
    (valeur) => {
      expect(parseOngletCommandes(valeur, 'COMMERCIAL')).toBe('promoteurs');
      expect(parseOngletCommandes(valeur, 'DIRECTION')).toBe('edi');
    },
  );
});

describe('statut des commandes saisies sur l\'appli', () => {
  it('libellés : En attente / Confirmée', () => {
    expect(libelleStatutApk('EN_ATTENTE')).toBe('En attente');
    expect(libelleStatutApk('VALIDEE')).toBe('Confirmée');
    expect(STATUTS_COMMANDE_APK.map((s) => s.label)).toEqual(['En attente', 'Confirmée']);
  });

  it('parseStatutApk : accepte les deux statuts, ignore le reste', () => {
    expect(parseStatutApk('EN_ATTENTE')).toBe('EN_ATTENTE');
    expect(parseStatutApk('VALIDEE')).toBe('VALIDEE');
    for (const v of [undefined, '', 'validee', 'ANNULEE', ['VALIDEE'], null]) {
      expect(parseStatutApk(v)).toBeUndefined();
    }
  });
});
