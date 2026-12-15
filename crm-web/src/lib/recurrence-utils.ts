// Fonctions pures des règles de récurrence du planning de l'équipe (tableau et formulaire de création).

export const JOURS_COURTS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
export const JOURS_NOMS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
/** Fréquences proposées, en semaines (l'API accepte de 1 à 8). */
export const FREQUENCES_SEMAINES = [1, 2, 3, 4, 5, 6, 7, 8];

/** Jours d'une règle (CSV ISO « 1,4 », 1 = lundi … 6 = samedi) : entiers valides, sans doublon, du lundi au samedi. */
export function joursDe(csv: string): number[] {
  return [...new Set(csv.split(',').map(Number))].filter((n) => Number.isInteger(n) && n >= 1 && n <= 6).sort((a, b) => a - b);
}

export function libelleFrequence(semaines: number): string {
  return semaines === 1 ? 'Chaque semaine' : `Toutes les ${semaines} semaines`;
}

/** « Une visite sera automatiquement planifiée le mardi et jeudi, toutes les 2 semaines. » ; nul sans jour choisi. */
export function resumeRegle(jours: number[], semaines: number): string | null {
  const noms = [...new Set(jours)].sort((a, b) => a - b).map((j) => JOURS_NOMS[j - 1]).filter(Boolean);
  if (noms.length === 0) return null;
  const liste = noms.length === 1 ? noms[0] : `${noms.slice(0, -1).join(', ')} et ${noms[noms.length - 1]}`;
  const rythme = semaines === 1 ? 'chaque semaine' : `toutes les ${semaines} semaines`;
  return `Une visite sera automatiquement planifiée le ${liste}, ${rythme}.`;
}

const JOUR_MS = 86_400_000;
const enMs = (iso: string) => {
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(a, m - 1, j);
};
const enIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const lundiDe = (ms: number) => ms - ((new Date(ms).getUTCDay() + 6) % 7) * JOUR_MS;

/**
 * Prochaine visite générée par une règle à partir d'aujourd'hui (aaaa-mm-jj, inclus), nulle si la règle est finie.
 * Même calcul que le serveur : une semaine compte quand son écart avec la semaine de début est un multiple de la
 * fréquence, et aucune visite n'est générée avant la date de début ni après la date de fin.
 */
export function prochaineOccurrence(regle: { jours: string; recurrence: number; dateDebut: string; dateFin: string | null }, aujourdhui: string): string | null {
  const jours = joursDe(regle.jours);
  if (jours.length === 0 || !(regle.recurrence >= 1)) return null;
  const debut = enMs(regle.dateDebut);
  const fin = regle.dateFin ? enMs(regle.dateFin) : null;
  const depart = Math.max(enMs(aujourdhui), debut);
  const ancre = lundiDe(debut);
  for (let s = 0; s <= 60; s++) {
    const semaine = lundiDe(depart) + s * 7 * JOUR_MS;
    if (((semaine - ancre) / (7 * JOUR_MS)) % regle.recurrence !== 0) continue;
    for (const j of jours) {
      const jour = semaine + (j - 1) * JOUR_MS;
      if (jour < depart) continue;
      if (fin !== null && jour > fin) return null;
      return enIso(jour);
    }
  }
  return null;
}

/** Rang d'une classe client pour le tri (A++ d'abord), les classes inconnues à la fin. */
export function rangClasse(classe: string | null): number {
  const i = ['A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].indexOf((classe ?? '').trim().toUpperCase());
  return i === -1 ? 99 : i;
}
