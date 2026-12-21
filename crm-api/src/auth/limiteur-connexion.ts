import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const FENETRE_MS = 15 * 60 * 1000;
const MAX_PAR_LOGIN_IP = 5;
const MAX_PAR_IP = 30;
const TAILLE_MAX_AVANT_BALAYAGE = 5000;

/**
 * Limite les échecs de connexion, en mémoire (une seule instance d'API) :
 * 5 échecs par identifiant et par IP, 30 par IP, sur 15 minutes glissantes.
 * Au-delà : 429 jusqu'à ce que la fenêtre expire. La tentative est comptée avant l'appel à l'AD ; une connexion réussie remet
 * à zéro le compteur identifiant + IP, une panne de l'AD ne compte pas. Reste volontairement sous le seuil de
 * verrouillage de l'AD pour qu'un tiers ne puisse pas verrouiller des comptes.
 */
@Injectable()
export class LimiteurConnexion {
  private readonly echecs = new Map<string, number[]>();

  private purger(cle: string, maintenant: number): number[] {
    const liste = (this.echecs.get(cle) ?? []).filter((t) => maintenant - t < FENETRE_MS);
    if (liste.length) this.echecs.set(cle, liste);
    else this.echecs.delete(cle);
    return liste;
  }

  private cles(login: string, ip: string) {
    return { cleLogin: `l:${ip}:${login.trim().toLowerCase().slice(0, 100)}`, cleIp: `i:${ip}` };
  }

  /** Balaye les clés expirées quand la table grossit (logins variés qui ne reviennent pas). */
  private balayer(maintenant: number): void {
    if (this.echecs.size < TAILLE_MAX_AVANT_BALAYAGE) return;
    for (const cle of [...this.echecs.keys()]) this.purger(cle, maintenant);
  }

  /**
   * Contrôle puis réserve la tentative AVANT l'appel à l'AD, pour que des requêtes
   * parallèles ne dépassent pas le plafond. Lève 429 si une limite est atteinte.
   */
  reserver(login: string, ip: string, maintenant = Date.now()): void {
    this.balayer(maintenant);
    const { cleLogin, cleIp } = this.cles(login, ip);
    const parLogin = this.purger(cleLogin, maintenant);
    const parIp = this.purger(cleIp, maintenant);
    const bloque =
      parLogin.length >= MAX_PAR_LOGIN_IP ? parLogin[0] : parIp.length >= MAX_PAR_IP ? parIp[0] : null;
    if (bloque !== null) {
      const minutes = Math.max(1, Math.ceil((bloque + FENETRE_MS - maintenant) / 60000));
      throw new HttpException(
        `Trop de tentatives de connexion. Réessayez dans ${minutes} minute${minutes > 1 ? 's' : ''}.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    parLogin.push(maintenant);
    parIp.push(maintenant);
    this.echecs.set(cleLogin, parLogin);
    this.echecs.set(cleIp, parIp);
  }

  /** Connexion réussie : efface les échecs de l'identifiant et rend la tentative à l'IP. */
  succes(login: string, ip: string): void {
    const { cleLogin, cleIp } = this.cles(login, ip);
    this.echecs.delete(cleLogin);
    this.retirerUne(cleIp);
  }

  /** Échec qui n'est pas un refus d'authentification (panne AD) : la tentative ne compte pas. */
  annuler(login: string, ip: string): void {
    const { cleLogin, cleIp } = this.cles(login, ip);
    this.retirerUne(cleLogin);
    this.retirerUne(cleIp);
  }

  private retirerUne(cle: string): void {
    const liste = this.echecs.get(cle);
    if (!liste) return;
    liste.pop();
    if (!liste.length) this.echecs.delete(cle);
  }
}
