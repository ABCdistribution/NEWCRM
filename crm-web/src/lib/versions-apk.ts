/**
 * Nouveautés de chaque version de l'application mobile, de la plus récente à la plus ancienne. L'onglet « Application
 * mobile » de `/admin` affiche celles de l'APK déposé et tout l'historique.
 * À chaque construction d'APK (tag `apk-*`), ajouter une entrée en tête, avec le nom du tag, AVANT de poser le tag.
 * Une reconstruction sans nouveauté (simple changement de numéro) ne crée pas d'entrée : remplacer le tag de la précédente.
 */
export type VersionApk = { tag: string; date: string; nouveautes: string[] };

export const VERSIONS_APK: VersionApk[] = [
  {
    tag: 'apk-20261229-3',
    date: '2026-12-29',
    nouveautes: [
      'Version 1.0.8',
      'Accueil du promoteur : la tuile « CA » s’appelle « Objectif »',
      'Accueil du promoteur : lien « Voir l’historique des commandes » retiré',
    ],
  },
  {
    tag: 'apk-20261229-2',
    date: '2026-12-29',
    nouveautes: [
      'Version 1.0.7',
      'Accueil du promoteur simplifié : le CA sur toute la largeur et les visites du jour (avec la pastille de livraison)',
    ],
  },
  {
    tag: 'apk-20261229-1',
    date: '2026-12-29',
    nouveautes: ['Version 1.0.6', 'Planning et accueil : pastille camion « Livré / Pas livré » sur chaque magasin'],
  },
  {
    tag: 'apk-20261223-6',
    date: '2026-12-23',
    nouveautes: [
      'Version 1.0.5',
      '« Ne pas livrer avant » remplace la date de livraison souhaitée',
      'Les news sont triées de la plus récente à la plus ancienne',
    ],
  },
  {
    tag: 'apk-20261223-5',
    date: '2026-12-23',
    nouveautes: ['Version 1.0.4', 'Les photos des news s’affichent dans la liste et dans le détail'],
  },
  {
    tag: 'apk-20261223-4',
    date: '2026-12-23',
    nouveautes: [
      'Version 1.0.3',
      'L’application s’appelle next-crm',
      'Libellé des articles sur une seule ligne',
      'Une commande quittée par retour reste visible et reprenable',
    ],
  },
  {
    tag: 'apk-20261223-3',
    date: '2026-12-23',
    nouveautes: [
      'Version 1.0.2',
      'Date de livraison souhaitée obligatoire pour envoyer une commande (à ABC ou par mail)',
      'Panier : « Mettre en attente » sur sa ligne, les deux envois en dessous',
      'Icône d’agenda pour l’onglet Planning',
      'Cadre vide supprimé sous la remarque pour l’ADV',
    ],
  },
  {
    tag: 'apk-20261223-1',
    date: '2026-12-23',
    nouveautes: [
      'Bip et vibration au scan, avec la quantité cumulée du produit',
      'Panier : le dernier article scanné en haut',
      'Date de livraison souhaitée sur la commande',
      'Listes clients et produits dans une carte unique',
      'L’écran reste allumé tant que l’appli est ouverte',
    ],
  },
  {
    tag: 'apk-20261222-5',
    date: '2026-12-22',
    nouveautes: [
      'Scanner plusieurs fois le même produit',
      '« Envoyer à ABC » et envoi par mail, puis retour à l’accueil',
    ],
  },
  {
    tag: 'apk-20261222-4',
    date: '2026-12-22',
    nouveautes: [
      'Une commande envoyée n’est plus modifiable',
      'Les photos d’une ancienne visite ne réapparaissent plus dans une nouvelle',
    ],
  },
  {
    tag: 'apk-20261222-3',
    date: '2026-12-22',
    nouveautes: [
      '+ et − avancent d’un colisage',
      'La commande en cours est conservée si l’appli est fermée',
      'Le scan reste ouvert pour enchaîner les produits',
    ],
  },
  {
    tag: 'apk-20261222-2',
    date: '2026-12-22',
    nouveautes: [
      'Mise en attente et envoi par mail ouverts à tous les profils',
    ],
  },
  {
    tag: 'apk-20261222-1',
    date: '2026-12-22',
    nouveautes: [
      'Questionnaire : questions à choix multiple',
    ],
  },
  {
    tag: 'apk-20261221-6',
    date: '2026-12-21',
    nouveautes: [
      'Journal de suivi remonté au CRM (plantages, erreurs, envois)',
    ],
  },
  {
    tag: 'apk-20261221-5',
    date: '2026-12-21',
    nouveautes: [
      'Une visite en cours est conservée si l’appli est fermée',
    ],
  },
  {
    tag: 'apk-20261221-4',
    date: '2026-12-21',
    nouveautes: [
      'Icône de l’application recadrée',
    ],
  },
  {
    tag: 'apk-20261221-3',
    date: '2026-12-21',
    nouveautes: [
      'Nouvelle icône de l’application',
    ],
  },
  {
    tag: 'apk-20261221-2',
    date: '2026-12-21',
    nouveautes: [
      'Correction de l’adresse du serveur',
    ],
  },
  {
    tag: 'apk-20261221-1',
    date: '2026-12-21',
    nouveautes: [
      'Commande pour un client hors de son portefeuille',
    ],
  },
  {
    tag: 'apk-20261219-1',
    date: '2026-12-19',
    nouveautes: [
      'Objectif du mois en cours',
      'Feuille de signature du prospect (photo du contrat et commercial)',
    ],
  },
  {
    tag: 'apk-20261218-2',
    date: '2026-12-18',
    nouveautes: [
      'Bouton « Commander » sur la fiche client',
    ],
  },
  {
    tag: 'apk-20261218-1',
    date: '2026-12-18',
    nouveautes: [
      'Relevés kilométriques des promoteurs',
      'Menu « Mon véhicule »',
      'Nouveaux fonds de couleur selon le profil',
    ],
  },
  {
    tag: 'apk-20261216-4',
    date: '2026-12-16',
    nouveautes: [
      'Planning du promoteur refait : tournée numérotée, itinéraire, démarrage de visite',
    ],
  },
  {
    tag: 'apk-20261216-3',
    date: '2026-12-16',
    nouveautes: [
      'Accueil promoteur refait : planning, clients à visiter, raccourcis',
    ],
  },
  {
    tag: 'apk-20261216-2',
    date: '2026-12-16',
    nouveautes: [
      'Animations plus marquées entre les écrans',
    ],
  },
  {
    tag: 'apk-20261216-1',
    date: '2026-12-16',
    nouveautes: [
      'Statut de livraison réel des commandes',
      'CA et objectif du mois sur la fiche client',
      'Filtre « Mes clients / Tous les clients » et code client dans la liste',
      'Recherche du client à la création d’une commande',
    ],
  },
  {
    tag: 'apk-20261209-4',
    date: '2026-12-09',
    nouveautes: [
      'Filtre par classe (A++ à G) sur la liste des clients',
    ],
  },
  {
    tag: 'apk-20261209-3',
    date: '2026-12-09',
    nouveautes: [
      'Les classes A++ et A+ sont conservées à la synchronisation',
    ],
  },
  {
    tag: 'apk-20261209-2',
    date: '2026-12-09',
    nouveautes: [
      'Correction technique de construction',
    ],
  },
  {
    tag: 'apk-20261209',
    date: '2026-12-09',
    nouveautes: [
      'Supervision des téléphones depuis l’administration',
    ],
  },
  {
    tag: 'apk-20261208',
    date: '2026-12-08',
    nouveautes: [
      'Première version : parcours de visite, commandes en attente, PEM, indispensables, photos, suivi des livraisons, prospects, notes',
    ],
  },
];
