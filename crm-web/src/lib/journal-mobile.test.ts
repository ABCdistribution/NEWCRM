import { describe, expect, it } from 'vitest';
import {
  basculerNiveau,
  formaterContexte,
  hrefJournal,
  paramsApiJournal,
  validerNiveaux,
  validerQueryJournal,
} from './journal-mobile';

const UUID = '123e4567-e89b-12d3-a456-426614174000';

describe('validation de la query du journal mobile', () => {
  it('valeurs par défaut', () => {
    expect(validerQueryJournal({})).toEqual({
      userId: undefined, niveau: undefined, type: undefined, idAppareil: undefined,
      depuis: undefined, jusqua: undefined, q: undefined, page: 1, limit: 50,
    });
  });
  it('userId doit être un UUID', () => {
    expect(validerQueryJournal({ userId: UUID }).userId).toBe(UUID);
    expect(validerQueryJournal({ userId: '../x' }).userId).toBeUndefined();
  });
  it('niveaux : liste blanche, dédoublonnée, ordre canonique', () => {
    expect(validerNiveaux('plantage,ERREUR,ERREUR,bidon')).toBe('ERREUR,PLANTAGE');
    expect(validerNiveaux('bidon')).toBeUndefined();
  });
  it('type et appareil : jetons simples seulement', () => {
    expect(validerQueryJournal({ type: 'sync.echec' }).type).toBe('sync.echec');
    expect(validerQueryJournal({ type: 'a b&c=1' }).type).toBeUndefined();
    expect(validerQueryJournal({ idAppareil: 'abc/../d' }).idAppareil).toBeUndefined();
  });
  it('jours réels uniquement, page et limit bornées', () => {
    const q = validerQueryJournal({ depuis: '2026-02-30', jusqua: '2026-03-01', page: '0', limit: '999' });
    expect(q.depuis).toBeUndefined();
    expect(q.jusqua).toBe('2026-03-01');
    expect(q.page).toBe(1);
    expect(q.limit).toBe(200);
  });
});

describe('paramètres envoyés à l’API', () => {
  it('jusqua devient le début du lendemain', () => {
    const p = paramsApiJournal(validerQueryJournal({ depuis: '2026-12-01', jusqua: '2026-12-31', niveau: 'PLANTAGE', q: 'oom' }));
    expect(p.depuis).toBe('2026-12-01T00:00:00.000Z');
    expect(p.jusqua).toBe('2027-01-01T00:00:00.000Z');
    expect(p.niveau).toBe('PLANTAGE');
    expect(p.q).toBe('oom');
  });
});

describe('liens et bascules', () => {
  it('hrefJournal garde onglet et vue, ignore les vides', () => {
    expect(hrefJournal({ userId: UUID })).toBe(`/admin?onglet=mobile&vue=journal&userId=${UUID}`);
    expect(hrefJournal()).toBe('/admin?onglet=mobile&vue=journal');
  });
  it('basculerNiveau ajoute puis retire', () => {
    expect(basculerNiveau(undefined, 'ERREUR')).toBe('ERREUR');
    expect(basculerNiveau('ERREUR', 'PLANTAGE')).toBe('ERREUR,PLANTAGE');
    expect(basculerNiveau('ERREUR', 'ERREUR')).toBeUndefined();
  });
  it('formaterContexte', () => {
    expect(formaterContexte(null)).toBe('—');
    expect(formaterContexte({ a: 1 })).toBe('{\n  "a": 1\n}');
  });
});
