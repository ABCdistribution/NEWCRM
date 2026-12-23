import { Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { open, readdir, readFile, stat } from 'fs/promises';
import type { FileHandle } from 'fs/promises';
import { join } from 'path';

export interface ApkInfo {
  disponible: boolean;
  nom?: string;
  tailleOctets?: number;
  modifieLe?: string;
  sha256?: string;
  version?: string;
  commit?: string;
  construitLe?: string;
}

const NOM_APK = 'crm-app.apk';

/** Nombre de versions conservées par le dépôt (le workflow build-apk purge au-delà). */
const NB_VERSIONS = 5;

/** Version archivée du dépôt (`<nom>.apk` + `<nom>.apk.json`). */
export interface ApkVersion {
  nom: string;
  version?: string;
  commit?: string;
  construitLe?: string;
  tailleOctets: number;
  modifieLe: string;
}

/** Nom proposé au téléchargement quand le dépôt n'en donne pas (ou un nom invalide). */
const NOM_TELECHARGEMENT = 'next-crm.apk';
const NOM_VALIDE = /^[A-Za-z0-9._-]{1,80}\.apk$/;

/** APK de crm-app déposé par le workflow build-apk (lecture seule, chemin fixe côté serveur). */
@Injectable()
export class ApkService {
  private cache: { cle: string; sha256: string } | null = null;

  private get dossier(): string {
    return process.env.APK_DIR || join(process.env.IMPORT_DIR || '/imports', 'apk');
  }

  private get chemin(): string {
    return join(this.dossier, NOM_APK);
  }

  /** Ouvre un APK une seule fois : taille et contenu viennent du même descripteur. */
  private async ouvrirFichier(chemin: string = this.chemin): Promise<FileHandle | null> {
    let fh: FileHandle | null = null;
    try {
      fh = await open(chemin, 'r');
      if ((await fh.stat()).isFile()) return fh;
    } catch {
      /* absent ou illisible */
    }
    await fh?.close().catch(() => undefined);
    return null;
  }

  private sha256(fh: FileHandle, taille: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const h = createHash('sha256');
      // La borne `end` fige la lecture sur la taille mesurée, même si le fichier grossit entre-temps.
      fh.createReadStream({ start: 0, end: Math.max(taille - 1, 0), autoClose: false, emitClose: false })
        .on('data', (c) => h.update(c))
        .on('error', reject)
        .on('end', () => resolve(h.digest('hex')));
    });
  }

  private async meta(): Promise<Pick<ApkInfo, 'version' | 'commit' | 'construitLe' | 'nom'>> {
    try {
      const j: unknown = JSON.parse(await readFile(`${this.chemin}.json`, 'utf8'));
      if (!j || typeof j !== 'object') return {};
      const o = j as Record<string, unknown>;
      const t = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : undefined);
      const nom = t(o.nom);
      return {
        version: t(o.version),
        commit: t(o.commit),
        construitLe: t(o.construitLe),
        nom: nom && NOM_VALIDE.test(nom) ? nom : undefined,
      };
    } catch {
      return {};
    }
  }

  async info(): Promise<ApkInfo> {
    const fh = await this.ouvrirFichier();
    if (!fh) return { disponible: false };
    try {
      const s = await fh.stat();
      const cle = `${s.mtimeMs}:${s.size}`;
      let sha256: string | undefined;
      if (this.cache?.cle === cle) sha256 = this.cache.sha256;
      else {
        try {
          sha256 = await this.sha256(fh, s.size);
          this.cache = { cle, sha256 };
        } catch {
          return { disponible: false };
        }
      }
      const meta = await this.meta();
      return {
        disponible: true,
        tailleOctets: s.size,
        modifieLe: s.mtime.toISOString(),
        sha256,
        ...meta,
        nom: meta.nom ?? NOM_TELECHARGEMENT,
      };
    } finally {
      await fh.close().catch(() => undefined);
    }
  }

  async ouvrir() {
    const fh = await this.ouvrirFichier();
    if (!fh) throw new NotFoundException("Aucun APK n'est disponible sur le serveur.");
    const { size } = await fh.stat();
    // Le flux est borné à la taille mesurée : Content-Length colle au corps envoyé ; il ferme le descripteur.
    const { nom } = await this.meta();
    return { flux: fh.createReadStream({ start: 0, end: Math.max(size - 1, 0) }), taille: size, nom: nom ?? NOM_TELECHARGEMENT };
  }

  /** Versions archivées (5 plus récentes, la plus récente d'abord) ; liste vide si le dossier est absent. */
  async versions(): Promise<ApkVersion[]> {
    let noms: string[];
    try {
      noms = await readdir(this.dossier);
    } catch {
      return [];
    }
    const jeu = new Set(noms);
    const liste: ApkVersion[] = [];
    for (const f of noms) {
      if (!f.endsWith('.json')) continue;
      const nom = f.slice(0, -'.json'.length);
      if (nom === NOM_APK || !NOM_VALIDE.test(nom) || !jeu.has(nom)) continue;
      try {
        const s = await stat(join(this.dossier, nom));
        if (!s.isFile()) continue;
        const j: unknown = JSON.parse(await readFile(join(this.dossier, f), 'utf8'));
        const o = j && typeof j === 'object' ? (j as Record<string, unknown>) : {};
        const t = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : undefined);
        liste.push({
          nom,
          version: t(o.version),
          commit: t(o.commit),
          construitLe: t(o.construitLe),
          tailleOctets: s.size,
          modifieLe: s.mtime.toISOString(),
        });
      } catch {
        /* entrée illisible : ignorée */
      }
    }
    const date = (v: ApkVersion) => v.construitLe ?? v.modifieLe;
    return liste.sort((a, b) => date(b).localeCompare(date(a))).slice(0, NB_VERSIONS);
  }

  /**
   * Ouvre une version archivée. Le nom reçu n'est jamais utilisé pour construire un chemin :
   * il sert uniquement à retrouver l'entrée de la liste lue dans le dossier.
   */
  async ouvrirVersion(nomDemande: string) {
    const trouvee = NOM_VALIDE.test(nomDemande) ? (await this.versions()).find((v) => v.nom === nomDemande) : undefined;
    const fh = trouvee ? await this.ouvrirFichier(join(this.dossier, trouvee.nom)) : null;
    if (!trouvee || !fh) throw new NotFoundException("Cette version de l'APK n'est pas disponible.");
    const { size } = await fh.stat();
    return { flux: fh.createReadStream({ start: 0, end: Math.max(size - 1, 0) }), taille: size, nom: trouvee.nom };
  }
}
