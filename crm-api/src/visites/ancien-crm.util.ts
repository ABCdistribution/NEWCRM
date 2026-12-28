import { createHash } from 'node:crypto';

/**
 * Les visites reprises de l'ancien CRM n'ont pas leurs photos dans le nouveau : on renvoie vers leur fiche d'origine.
 * Leur identifiant est un UUID v5 dérivé du numéro ancien (`visiteId` de
 * `packages/database/scripts/migrate-legacy/mappers.cjs`, à garder identique) : on le retrouve en recalculant la
 * suite des numéros, au fur et à mesure des besoins.
 */
const URL_ANCIEN_CRM = 'https://crm.abcosmetique.com';
const NS = Buffer.from('6f1d2c1e9a4b4c7e8d3a5b7c9e0f1a2b', 'hex');
const PAS = 20_000;
const NUMERO_MAX = 1_000_000;

export function uuidVisiteAncienne(numero: number): string {
  const h = createHash('sha1').update(NS).update(`visite:${numero}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

const numeros = new Map<string, number>();
let calcules = 0;

/** Adresse de la fiche dans l'ancien CRM ; null pour une visite créée dans le nouveau (UUID v4). */
export function lienVisiteAncienCrm(id: string): string | null {
  const cle = id.toLowerCase();
  if (cle[14] !== '5') return null;
  while (!numeros.has(cle) && calcules < NUMERO_MAX) {
    for (const fin = calcules + PAS; calcules < fin; ) {
      calcules += 1;
      numeros.set(uuidVisiteAncienne(calcules), calcules);
    }
  }
  const numero = numeros.get(cle);
  return numero === undefined ? null : `${URL_ANCIEN_CRM}/Visites/${numero}`;
}
