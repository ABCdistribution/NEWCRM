import {
  ChangementLogistique,
  GROUPES_STATUT,
  GroupeStatut,
  OrdreLogistique,
  PageChangements,
  PageCommandes,
  StatutApi,
} from './logistique.types';

/** Limites de taille : les textes sont stockés comme du texte brut, jamais interprétés. */
const MAX_COURT = 200;
const OL_RE = /^[A-Za-z0-9_-]{1,40}$/;

type Obj = Record<string, unknown>;
const estObjet = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Texte nettoyé : sans caractère de contrôle (le NUL fait échouer Postgres), rogné, borné ; vide = null. */
export function texte(v: unknown, max = MAX_COURT): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (s === '') return null;
  return s.length > max ? s.slice(0, max) : s;
}

function nombre(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** Entier plausible (colis, jours) ; hors bornes d'un INTEGER Postgres = null. */
function entier(v: unknown): number | null {
  const n = nombre(v);
  if (n === null) return null;
  const r = Math.round(n);
  return Math.abs(r) <= 2_000_000_000 ? r : null;
}

const formatParis = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });

function jourValide(a: number, m: number, j: number): Date | null {
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d : null;
}

/**
 * Jour calendaire (Date UTC à minuit) d'une date ISO de l'API : `AAAA-MM-JJ`, ou `AAAA-MM-JJThh:mm:ss+01:00`. Une date
 * seule ou une date-heure sans fuseau se lit telle quelle (fuseau Paris supposé) ; une date-heure avec fuseau explicite
 * (`Z`, `+00:00`…) est ramenée au jour de Paris. Illisible = null.
 */
export function jourParis(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|[+-]\d{2}:?\d{2})?)?$/.exec(s);
  if (!m) return null;
  const [, a, mo, j, heure, fuseau] = m;
  if (heure && fuseau) {
    const t = Date.parse(s.replace(' ', 'T'));
    if (Number.isNaN(t)) return null;
    const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(formatParis.format(new Date(t)));
    return p ? jourValide(Number(p[1]), Number(p[2]), Number(p[3])) : null;
  }
  return jourValide(Number(a), Number(mo), Number(j));
}

function dateHeure(v: unknown): Date | null {
  if (typeof v !== 'string') return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : new Date(t);
}

/** Checkpoint de l'API : entier positif, lu en nombre ou en chaîne, conservé en chaîne. */
export function lireCheckpoint(v: unknown): string | null {
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) return String(v);
  if (typeof v === 'string' && /^\d{1,18}$/.test(v.trim())) return v.trim();
  return null;
}

/** Identifiant d'OL : uniquement une chaîne (un nombre aurait perdu ses zéros initiaux). */
export function lireOl(v: unknown): string | null {
  return typeof v === 'string' && OL_RE.test(v.trim()) ? v.trim() : null;
}

function groupe(v: unknown): GroupeStatut {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return (GROUPES_STATUT as readonly string[]).includes(s) ? (s as GroupeStatut) : 'UNKNOWN';
}

/**
 * Commande de livraison normalisée, ou null si `olNumber` est absent ou invalide (seul champ obligatoire).
 * Un champ inconnu est ignoré ; un champ manquant ou illisible vaut null.
 */
export function normaliserOrdre(brut: unknown, fluxParDefaut: string | null = null): OrdreLogistique | null {
  if (!estObjet(brut)) return null;
  const ol = lireOl(brut.olNumber);
  if (!ol) return null;
  return {
    ol,
    flow: (texte(brut.flow, 40) ?? fluxParDefaut ?? '').toLowerCase(),
    commercialType: texte(brut.commercialType, 40),
    commandeInitiale: texte(brut.initialOrder, 40),
    numeroErp: texte(brut.erpOrderNumber, 40),
    codeClient: texte(brut.customerCode, 40),
    referenceClient: texte(brut.customerReference),
    statut: texte(brut.status),
    groupeStatut: groupe(brut.statusGroup),
    transporteur: texte(brut.carrier),
    dateExpedition: jourParis(brut.shipmentDate),
    dateLivraisonPrevue: jourParis(brut.plannedDeliveryDate),
    dateRendezVous: jourParis(brut.appointmentDate),
    dateLivraison: jourParis(brut.deliveryDate),
    nbColis: nombre(brut.parcels),
    nbPalettes: nombre(brut.pallets),
    poids: nombre(brut.weight),
    colisLivres: entier(brut.dpdDeliveredParcels),
    colisTotal: entier(brut.dpdTotalParcels),
    retardJoursOuvres: entier(brut.deliveryDelayBusinessDays),
  };
}

/** Enveloppe `{ ok: true, … }` ; null si inutilisable. */
function enveloppe(brut: unknown): Obj | null {
  return estObjet(brut) && brut.ok !== false ? brut : null;
}

/** `GET /status`. */
export function normaliserStatut(brut: unknown): StatutApi | null {
  const e = enveloppe(brut);
  if (!e) return null;
  const staleFlows = Array.isArray(e.staleFlows)
    ? e.staleFlows.map((f) => texte(f, 40)?.toLowerCase()).filter((f): f is string => !!f)
    : [];
  return { checkpoint: lireCheckpoint(e.checkpoint), publishedAt: dateHeure(e.publishedAt), stale: e.stale === true, staleFlows };
}

/** `GET /orders` ; null si l'enveloppe est inutilisable (la synchro doit alors échouer, jamais conclure à « vide »). */
export function normaliserPageCommandes(brut: unknown, flux: string): PageCommandes | null {
  const e = enveloppe(brut);
  if (!e || !Array.isArray(e.items)) return null;
  const ordres: OrdreLogistique[] = [];
  let invalides = 0;
  for (const it of e.items) {
    const o = normaliserOrdre(it, flux);
    if (o) ordres.push(o);
    else invalides++;
  }
  const nextCursor = typeof e.nextCursor === 'string' && e.nextCursor !== '' ? e.nextCursor : null;
  return { checkpoint: lireCheckpoint(e.checkpoint), publishedAt: dateHeure(e.publishedAt), ordres, invalides, nextCursor };
}

/** `GET /changes` ; null si l'enveloppe est inutilisable. */
export function normaliserPageChangements(brut: unknown): PageChangements | null {
  const e = enveloppe(brut);
  if (!e || !Array.isArray(e.changes) || typeof e.hasMore !== 'boolean') return null;
  const changements: ChangementLogistique[] = [];
  let invalides = 0;
  for (const c of e.changes) {
    if (!estObjet(c)) {
      invalides++;
      continue;
    }
    const ol = lireOl(c.olNumber);
    if (!ol) {
      invalides++;
    } else if (c.op === 'remove') {
      changements.push({ operation: 'remove', ol });
    } else if (c.op === 'upsert') {
      const ordre = normaliserOrdre(c.item);
      if (ordre && ordre.ol === ol) changements.push({ operation: 'upsert', ol, ordre });
      else invalides++;
    } else {
      invalides++; // opération inconnue : ignorée
    }
  }
  return { checkpoint: lireCheckpoint(e.checkpoint), hasMore: e.hasMore, changements, invalides };
}
