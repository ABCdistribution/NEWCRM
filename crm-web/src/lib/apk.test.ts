import { describe, expect, it } from 'vitest';
import { formaterDateApk, formaterTailleMo, tronquerEmpreinte } from './apk';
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
