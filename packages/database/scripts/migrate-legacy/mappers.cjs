/**
 * Correspondance ancien CRM (MySQL « gescom ») -> nouveau schéma Prisma (Postgres) : fonctions PURES, partagées par
 *  - l'import unique       packages/database/scripts/migrate-legacy/index.cjs
 *  - la synchro incrémentale packages/database/scripts/sync-ancien-crm/index.cjs
 *
 * Chaque `mapXxx(ligne, ctx, ...)` renvoie soit l'objet à écrire (clés = colonnes Prisma), soit `{ _skip: 'motif' }`.
 * Les identifiants sont des UUID v5 déterministes dérivés des clés legacy : c'est ce qui rend l'import relançable et
 * permet à la synchro de reconnaître une ligne « d'origine ancien CRM » (les lignes créées dans le nouveau CRM portent
 * des UUID v4 aléatoires et ne sont jamais adressées).
 *
 * `ctx` = { userById, userByRepr, userByLogin, client, article, secteur, region } (Map legacy -> uuid), voir loadMaps.
 */
const crypto = require('node:crypto');

const NS = Buffer.from('6f1d2c1e9a4b4c7e8d3a5b7c9e0f1a2b', 'hex');

const uuid5 = (name) => {
  const h = crypto.createHash('sha1').update(NS).update(String(name)).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
};
const s = (v) => (v === null || v === undefined ? null : String(v).trim() || null);
const ts = (v) => (!v || String(v).startsWith('0000') ? null : String(v));
const int = (v) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
};
const skip = (motif) => ({ _skip: motif });

const ROLE_BY_PROFILE = { 1: 'COMMERCIAL', 2: 'ADMIN', 4: 'CHEF_SECTEUR', 5: 'DIRECTION', 6: 'DIRECTEUR_REGIONAL', 7: 'ADV', 8: 'MARKETING', 9: 'CHEF_SECTEUR', 10: 'COMMERCIAL', 11: 'ADV' };
const NIVEAU = { A: 'A', 'A+': 'A', 'A++': 'A', B: 'B', C: 'C', D: 'D', E: 'E', F: 'F', G: 'G' };

/** Lundi (yyyy-mm-dd) de la semaine ISO `week` de l'année `annee`. */
const isoMonday = (annee, week) => {
  const d = new Date(Date.UTC(annee, 0, 4));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) + (week - 1) * 7);
  return d.toISOString().slice(0, 10);
};
/** Date yyyy-mm-dd depuis trois champs année / mois / jour, ou null si incohérente. */
const dateYmd = (y, m, d) => {
  const yy = int(y), mm = int(m), dd = int(d);
  return yy && yy > 1900 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31 ? `${String(yy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}` : null;
};
/** id_commande_apk legacy zéro-complété ('000128752') -> '128752' (comme commandes_apk.idCommandeApk). */
const apkNum = (v) => { const t = s(v); return t && /^\d+$/.test(t) && int(t) > 0 ? String(int(t)) : null; };

// ---------------------------------------------------------------- utilisateurs
/** Colonnes de `users` écrites à la création (les rôles/régions vivants viennent de l'AD à la connexion). */
const USER_COLS = ['id', 'username', 'email', 'displayName', 'role', 'isActive', 'idRepr', 'poste', 'secteurId', 'createdAt', 'updatedAt'];
/** `used` = { email: Set, repr: Set } (unicité). Renvoie la ligne à créer (ne modifie pas `used`). */
function mapUserNouveau(u, ctx, used) {
  const login = s(u.login)?.toLowerCase();
  if (!login) return skip('login vide');
  const repr = s(u.id_repr);
  const mail = s(u.mail)?.toLowerCase();
  return {
    id: uuid5(`user:${u.id}`),
    username: login,
    email: mail && !used.email.has(mail) ? mail : null,
    displayName: s(u.displayname) || [s(u.givenname), s(u.name)].filter(Boolean).join(' ') || login,
    role: ROLE_BY_PROFILE[u.id_profile] ?? 'COMMERCIAL',
    isActive: !!u.actif && !u.deleted,
    idRepr: repr && !used.repr.has(repr) ? repr : null,
    poste: s(u.poste),
    secteurId: ctx.secteur.get(s(u.secteur)) ?? null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

// ---------------------------------------------------------------- clients
function mapClient(c, ctx) {
  const code = s(c.id_as400);
  if (!code) return skip('id_as400 vide');
  return {
    id: uuid5(`client:${code}`), codeAs400: code, enseigne: s(c.enseigne) ?? '', raisonSociale: s(c.raison_sociale) ?? '',
    adresse1: s(c.adresse1), adresse2: s(c.adresse2), adresse3: s(c.adresse3), codePostal: s(c.code_postal), codePostal2: s(c.code_postal_2),
    ville: s(c.ville), pays: s(c.pays), langue: s(c.langue), devise: s(c.devise), siret: s(c.siret), formeEntreprise: s(c.forme_entreprise),
    eanClient: s(c.ean_client), tel1: s(c.tel1), tel2: s(c.tel2), contact1: s(c.contact_1), contact2: s(c.contact_2), contact3: s(c.contact_3),
    idCommercial1: s(c.id_commercial_1), idCommercial2: s(c.id_commercial_2), actif: !!c.actif, niveauClass: NIVEAU[c.niveau_class] ?? null,
    statutCommande: s(c.statut_commande_par), statutLivre: s(c.statut_livre), statutFacture: s(c.statut_facture),
    creeParId: c.id_createur ? ctx.userById.get(c.id_createur) ?? null : null,
    createdAt: ts(c.date_creation) ?? new Date(), updatedAt: ts(c.date_modification) ?? new Date(),
  };
}

function mapPeriodicite(r, ctx, perMap) {
  const client = ctx.client.get(s(r.id_client_as400));
  const p = perMap.get(r.id_periodicite);
  if (!client || !p) return skip(!client ? 'client introuvable' : 'périodicité introuvable');
  return { id: uuid5(`clientper:${r.id}`), clientId: client, periodiciteId: p, affecteParId: ctx.userById.get(r.id_user) ?? null, createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date() };
}
function mapContact(r, ctx) {
  const client = ctx.client.get(s(r.id_ref_client));
  if (!client) return skip('client introuvable');
  return { id: uuid5(`contact:${r.id}`), clientId: client, prenom: s(r.prenom), nom: s(r.nom) ?? '(sans nom)', poste: s(r.poste), typePoste: s(r.type_poste), fixe: s(r.fixe), portable: s(r.portable), mail: s(r.mail), creeParId: ctx.userById.get(r.id_user) ?? null, createdAt: new Date(), updatedAt: new Date() };
}
function mapNote(r, ctx) {
  const client = ctx.client.get(s(r.id_as400));
  if (!client || !s(r.remarque)) return skip(!client ? 'client introuvable' : 'remarque vide');
  return { id: uuid5(`note:${r.id}`), clientId: client, remarque: s(r.remarque), idApk: null, auteurId: ctx.userById.get(r.id_repr) ?? null, createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date() };
}

// ---------------------------------------------------------------- visites
const visiteId = (id) => uuid5(`visite:${id}`);
/** `idApk` : identifiant mobile retenu (unicité gérée par l'appelant), null sinon. */
function mapVisite(v, ctx, idApk) {
  const promoteur = ctx.userById.get(v.id_user);
  const client = ctx.client.get(s(v.id_client));
  if (!promoteur || !client) return skip(!promoteur ? 'promoteur introuvable' : 'client introuvable');
  return {
    id: visiteId(v.id), promoteurId: promoteur, clientId: client, idApk, pmcEtat: v.pmc_state ? String(v.pmc_state) : null, pmcCommentaire: s(v.pmc_coms),
    dnAbc: int(v.dn_abc), dnConcurrence: int(v.dn_concurence), pem: !!v.pem, queueDate: ts(s(v.queue_date)), alerteRaison: s(v.alerte_raison), alerteObs: s(v.alerte_obs),
    createdAt: ts(v.date_creation) ?? new Date(), updatedAt: ts(v.date_modification) ?? ts(v.date_creation) ?? new Date(), deletedAt: v.deleted ? ts(v.date_modification) ?? new Date() : null,
  };
}
function mapVisiteDn(r, okVisites) {
  const vid = visiteId(r.id_visite);
  if (!okVisites.has(vid)) return skip('visite introuvable');
  return { id: uuid5(`visitedn:${r.id}`), visiteId: vid, type: String(r.type).toUpperCase() === 'ABC' ? 'ABC' : 'CONCURRENCE', marque: s(r.marque), gamme: s(r.gamme), metrage: Number.isFinite(parseFloat(r.metrage)) ? parseFloat(r.metrage) : null, createdAt: ts(r.date_creation) ?? new Date() };
}
function mapVisitePhoto(r, okVisites) {
  const vid = visiteId(r.id_visite);
  if (!okVisites.has(vid) || !s(r.file)) return skip(!okVisites.has(vid) ? 'visite introuvable' : 'fichier vide');
  return { id: uuid5(`visitephoto:${r.id}`), visiteId: vid, fichier: s(r.file), taille: r.size ?? null, idVisiteApk: s(r.id_visite_apk), appName: s(r.app_name), createdAt: ts(r.date_creation) ?? new Date() };
}
function mapVisiteStep(r, okVisites) {
  const vid = visiteId(r.id_visite);
  if (!okVisites.has(vid)) return skip('visite introuvable');
  return { id: uuid5(`visitestep:${r.id}`), visiteId: vid, etape: r.step_nb === null ? null : String(r.step_nb), horodatage: ts(s(r.date_step)), createdAt: new Date() };
}
function mapVisitePromo(r, ctx, okVisites) {
  const vid = visiteId(r.id_visite);
  if (!okVisites.has(vid)) return skip('visite introuvable');
  return { id: uuid5(`visitepromo:${r.id}`), visiteId: vid, articleId: ctx.article.get(s(r.id_as400)) ?? null, createdAt: new Date() };
}

// ---------------------------------------------------------------- planning
function mapPlannification(r, ctx) {
  const promoteur = ctx.userByRepr.get(s(r.id_repr));
  const client = ctx.client.get(s(r.id_client));
  if (!promoteur || !client) return skip(!promoteur ? 'promoteur introuvable' : 'client introuvable');
  const debut = r.annee && r.start ? isoMonday(r.annee, r.start) : String(r.date_creation).slice(0, 10);
  return { id: uuid5(`plannification:${r.unique_id || r.id}`), promoteurId: promoteur, clientId: client, jours: s(r.days) ?? '', recurrence: r.rec || 1, dateDebut: debut, dateFin: null, createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date(), deletedAt: r.deleted ? ts(r.date_modification) ?? new Date() : null };
}
/** Id de la récurrence référencée par un planning (planning.id_plannification = plannification.unique_id). */
const plannificationIdDe = (uniqueId) => (s(uniqueId) ? uuid5(`plannification:${s(uniqueId)}`) : null);
/** planning.id_repr = user.id (SCHEMA_BDD §2.3), mais certaines lignes portent le code représentant : repli. */
function mapPlanning(r, ctx, plannificationId) {
  const promoteur = ctx.userById.get(r.id_repr) ?? ctx.userByRepr.get(String(r.id_repr));
  const client = ctx.client.get(s(r.id_magasin));
  if (!promoteur || !client) return skip(!promoteur ? 'promoteur introuvable' : 'client introuvable');
  return { id: uuid5(`planning:${r.id}`), promoteurId: promoteur, clientId: client, datePassage: ts(r.date_passage), fait: !!r.green, raison: s(r.raison), plannificationId: plannificationId ?? null, createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date(), deletedAt: r.deleted ? ts(r.date_modification) ?? new Date() : null };
}
function mapTournee(r, ctx) {
  const promoteur = ctx.userById.get(r.id_repr) ?? ctx.userByRepr.get(String(r.id_repr));
  const client = ctx.client.get(s(r.id_as400));
  if (!promoteur || !client) return skip(!promoteur ? 'promoteur introuvable' : 'client introuvable');
  return { id: uuid5(`tournee:${r.id}`), promoteurId: promoteur, clientId: client, jours: s(r.days), semaines: r.weeks === null ? null : String(r.weeks), semaineDebut: r.start ?? null, annee: r.annee ?? null, createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date(), deletedAt: r.deleted ? ts(r.date_modification) ?? new Date() : null };
}

// ---------------------------------------------------------------- commandes
/** Commande mobile (commande_apk) : idCommandeApk = commande_apk.id (≤ 10 car.), `user` = login. */
function mapCommandeApk(r, ctx) {
  const promoteur = ctx.userByLogin.get(String(r.user).toLowerCase());
  const client = ctx.client.get(s(r.id_magasin));
  if (!promoteur || !client) return skip(!promoteur ? 'promoteur introuvable' : 'client introuvable');
  return { id: uuid5(`commandeapk:${r.id}`), idCommandeApk: String(r.id), promoteurId: promoteur, clientId: client, commentaire: s(r.remarque), dateCommande: ts(s(r.date_creation_apk)) ?? ts(r.date_creation) ?? new Date(), createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? ts(r.date_creation) ?? new Date() };
}
function mapCommandeApkLigne(r, ctx, commandeApkId, ordre) {
  const article = ctx.article.get(s(r.id_produit));
  if (!commandeApkId || !article) return skip(!commandeApkId ? 'commande introuvable' : 'article introuvable');
  return { id: uuid5(`commandeapkligne:${r.id}`), commandeApkId, ordre, articleId: article, quantite: r.quantite ?? 0, prixIndicatif: r.prix_unitaire ?? null };
}
/** En-tête de commande ERP (une par numéro) ; `h.ck` = MAX(CONCAT(checky, checkm, checkd)) du numéro. */
function mapCommandeEntete(h, ctx) {
  return {
    id: uuid5(`commande:${h.numero}`), numero: s(h.numero), clientId: ctx.client.get(s(h.code_client_cmd)) ?? null,
    raisonSocialeCmd: s(h.raison_sociale_cmd), idRepr: s(h.id_repr), typeCmd: s(h.type_cmd), idCommandeApk: apkNum(h.id_commande_apk),
    dateCommande: dateYmd(h.annee_annul, h.mois_annul, h.jour_annul) ?? ts(h.date_creation),
    dateAnnulation: h.ck && !/^0+$/.test(h.ck) ? dateYmd(h.ck.slice(0, 4), h.ck.slice(4, 6), h.ck.slice(6, 8)) : null,
    createdAt: ts(h.date_creation) ?? new Date(), updatedAt: ts(h.date_modification) ?? new Date(),
  };
}
function mapCommandeLigne(r, ctx, commandeId) {
  if (!commandeId) return skip('commande introuvable');
  const no = String(int(r.no_ligne) ?? s(r.no_ligne) ?? '0');
  return { id: uuid5(`commandeligne:${r.numero}:${no}`), commandeId, noLigne: no, articleId: ctx.article.get(s(r.code_article)) ?? null, libelleArticle: s(r.libelle_article), quantite: r.quantite ?? 0, montant: r.montant ?? 0, createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date() };
}

// ---------------------------------------------------------------- prospects (absents de l'import unique)
/**
 * Prospect legacy -> `prospects`. `clientsDejaLies` = Set des clientId déjà portés par un autre prospect (unicité).
 * Étape : à valider avec le métier (question 18) — un prospect rattaché à un client (id_as400 / code_client) est
 * « GAGNE », les autres « NOUVEAU ». Secteur = celui du créateur (`ctx.secteurDeUser`).
 */
function mapProspect(r, ctx, clientsDejaLies) {
  const enseigne = s(r.enseigne) ?? s(r.nom);
  if (!enseigne) return skip('enseigne et nom vides');
  const createdById = ctx.userById.get(r.id_user) ?? null;
  const codeClient = s(r.id_as400) ?? s(r.code_client);
  let clientId = codeClient ? ctx.client.get(codeClient) ?? null : null;
  if (clientId && clientsDejaLies.has(clientId)) clientId = null;
  const assigne = r.id_commercial ? ctx.userById.get(r.id_commercial) ?? ctx.userByRepr.get(String(r.id_commercial)) ?? null : null;
  const ca = parseFloat(r.ca_potentiel);
  return {
    id: uuid5(`prospect:${r.id}`), raisonSociale: s(r.nom) ?? enseigne, enseigne, adresse1: s(r.adresse), codePostal: s(r.cp), ville: s(r.ville),
    telephone: s(r.telephone), email: s(r.email)?.toLowerCase() ?? null, secteurId: createdById ? ctx.secteurDeUser?.get(createdById) ?? null : null,
    assignedToId: assigne, createdById, statut: clientId ? 'GAGNE' : 'NOUVEAU', potentielCaAnnuel: Number.isFinite(ca) && ca > 0 ? ca : null,
    source: 'TERRAIN', clientId, idApk: s(r.appid),
    lastActivityAt: ts(r.date_modification) ?? ts(r.date_creation) ?? new Date(),
    createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? ts(r.date_creation) ?? new Date(),
    deletedAt: r.deleted ? ts(r.date_modification) ?? new Date() : null,
  };
}

/** HTML de l'ancien CRM -> texte brut (le nouveau CRM affiche les news en texte, jamais en HTML). */
function htmlEnTexte(h) {
  const ent = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", laquo: '«', raquo: '»', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', euro: '€' };
  return String(h ?? '')
    .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/(p|div|ul|ol|h[1-6])\s*>/gi, '\n').replace(/<\s*li[^>]*>/gi, '- ')
    .replace(/<\/li\s*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&([a-z]+);/gi, (m, n) => ent[n.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** News du siège. `createur` = id de l'utilisateur de l'ancien CRM ; l'image (id_photo) n'est pas reprise (fichier sur le disque de l'ancien CRM). */
function mapNews(r, ctx) {
  const titre = s(r.titre);
  if (!titre) return skip('titre vide');
  const auteurId = ctx.userById.get(int(r.createur));
  if (!auteurId) return skip('auteur introuvable');
  const auteur = ctx.userNomById?.get(auteurId) ?? null;
  const publiee = !!r.published && !r.deleted;
  return {
    id: uuid5(`news:${r.id}`), titre, contenu: htmlEnTexte(r.contenu) || titre, imageUrl: null, publiee,
    publieeAt: publiee ? ts(r.date_publication) ?? ts(r.date_creation) ?? new Date() : null,
    auteurId, auteurNom: auteur,
    createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? ts(r.date_creation) ?? new Date(),
    deletedAt: r.deleted ? ts(r.date_modification) ?? new Date() : null,
  };
}

module.exports = {
  NS, uuid5, s, ts, int, skip, ROLE_BY_PROFILE, NIVEAU, isoMonday, dateYmd, apkNum, visiteId, plannificationIdDe,
  USER_COLS, mapUserNouveau, mapClient, mapPeriodicite, mapContact, mapNote,
  mapVisite, mapVisiteDn, mapVisitePhoto, mapVisiteStep, mapVisitePromo,
  mapPlannification, mapPlanning, mapTournee,
  mapCommandeApk, mapCommandeApkLigne, mapCommandeEntete, mapCommandeLigne, mapProspect, mapNews, htmlEnTexte,
};
