import { describe, expect, it } from 'vitest';
import { lienItineraire } from './itineraire';

describe('lienItineraire', () => {
  it('encode l’adresse dans la requête', () => {
    const l = lienItineraire('124 rue de la Wantzenau, 67000 Strasbourg & co');
    expect(l).toBe('https://www.google.com/maps/search/?api=1&query=124%20rue%20de%20la%20Wantzenau%2C%2067000%20Strasbourg%20%26%20co');
  });
  it('nul sans adresse', () => {
    expect(lienItineraire('  ')).toBeNull();
    expect(lienItineraire(null)).toBeNull();
    expect(lienItineraire(undefined)).toBeNull();
  });
});
