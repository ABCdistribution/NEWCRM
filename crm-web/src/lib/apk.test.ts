import { describe, expect, it } from 'vitest';
import { cheminTelechargementVersion, formaterDateApk, formaterTailleMo, nomApkValide, tronquerEmpreinte } from './apk';
import { ONGLETS, ongletValide } from '@/components/admin/onglets';

describe('formatage APK', () => {
  it('taille en Mo avec virgule', () => {
    expect(formaterTailleMo(1024 * 1024 * 42.5).replace(/\s/g, ' ')).toBe('42,5 Mo');
    expect(formaterTailleMo(undefined)).toBe('—');
    expect(formaterTailleMo(-1)).toBe('—');
    expect(formaterTailleMo(Number.NaN)).toBe('—');
  });
  it('empreinte tronquée, courte inchangée', () => {
    const sha = 'a'.repeat(32) + 'b'.repeat(32);
    expect(tronquerEmpreinte(sha)).toBe(`${'a'.repeat(12)}…${'b'.repeat(8)}`);
    expect(tronquerEmpreinte('abc')).toBe('abc');
    expect(tronquerEmpreinte(undefined)).toBe('—');
  });
  it('date : invalide ou absente donne un tiret', () => {
    expect(formaterDateApk(undefined)).toBe('—');
    expect(formaterDateApk('pas une date')).toBe('—');
    expect(formaterDateApk('2026-12-09T10:00:00Z')).toContain('2026');
  });
});

describe('onglet apk', () => {
  it('est déclaré et reconnu', () => {
    expect(ONGLETS.find((o) => o.id === 'apk')?.label).toBe('Application mobile');
    expect(ongletValide('apk')).toBe('apk');
  });
});

describe('nom de version APK', () => {
  it('accepte les noms sûrs', () => {
    expect(nomApkValide('next-crm-1.2.3.apk')).toBe(true);
    expect(nomApkValide('next-crm-manuel-12.apk')).toBe(true);
  });
  it('refuse chemins, extensions et types invalides', () => {
    for (const n of ['../x.apk', 'a/b.apk', 'a\\b.apk', 'a..b.apk', 'abc.zip', '.apk x', '', 'a b.apk', 'x'.repeat(90) + '.apk', null, 42, undefined])
      expect(nomApkValide(n)).toBe(false);
  });
  it('chemin de téléchargement encodé, null si invalide', () => {
    expect(cheminTelechargementVersion('next-crm-1.0.apk')).toBe('/admin/apk/telecharger/next-crm-1.0.apk');
    expect(cheminTelechargementVersion('../etc/passwd')).toBeNull();
  });
});
