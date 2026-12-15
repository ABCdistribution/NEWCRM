/// Commande et suivi de livraison : maquette `COMMANDES`, `STATUTS_LIV`.
library;

/// Statut de livraison (`STATUTS_LIV`) : en préparation, expédiée ou livrée.
enum StatutLivraison {
  enPreparation('EN_PREPARATION', 'En préparation'),
  expediee('EXPEDIEE', 'Expédiée'),
  livree('LIVREE', 'Livrée');

  const StatutLivraison(this.code, this.libelle);
  final String code;
  final String libelle;

  /// Statut d'après celui du CRM : « livrée partiellement » reste « expédiée » tant que tout n'est pas livré, et un
  /// statut inconnu compte pour « en préparation ».
  static StatutLivraison depuisApi(Object? code) => switch (code) {
    'LIVREE' => livree,
    'EXPEDIEE' || 'LIVREE_PARTIELLE' => expediee,
    _ => enPreparation,
  };

  /// Ordre d'affichage : les commandes pas encore livrées d'abord (`ordreLiv`).
  int get ordre => this == livree ? 1 : 0;
}

/// Un événement du suivi de transport (« Expédiée », « 3 nov. 18:40 · Geodis »).
class EvenementTransport {
  const EvenementTransport(this.libelle, this.detail);
  final String libelle;
  final String detail;
}

/// Suivi de livraison donné par la logistique (DeliveryFlow) pour une commande : résumé de ses ordres de livraison.
class LivraisonLogistique {
  const LivraisonLogistique({
    required this.groupe,
    this.transporteur,
    this.datePrevue,
    this.dateLivraison,
    this.colisLivres,
    this.colisTotal,
    this.partielle = false,
    this.perime = false,
  });

  /// DELIVERED, IN_TRANSIT, LATE, ANOMALY, DISPUTE, RETURNED, CANCELLED, NOT_SHIPPED ou UNKNOWN.
  final String groupe;
  final String? transporteur;
  final DateTime? datePrevue;
  final DateTime? dateLivraison;
  final int? colisLivres;
  final int? colisTotal;

  /// Une partie seulement des ordres de livraison est au statut affiché.
  final bool partielle;

  /// Les données de la logistique sont en retard de mise à jour.
  final bool perime;

  bool get livree => groupe == 'DELIVERED';

  /// Libellé français du groupe (« En transit · partielle »).
  String get libelle {
    final base = switch (groupe) {
      'DELIVERED' => 'Livrée',
      'IN_TRANSIT' => 'En transit',
      'LATE' => 'En retard',
      'ANOMALY' => 'Anomalie',
      'DISPUTE' => 'Litige',
      'RETURNED' => 'Retournée',
      'CANCELLED' => 'Annulée',
      'NOT_SHIPPED' => 'En préparation',
      _ => 'En cours',
    };
    return partielle ? '$base · partielle' : base;
  }
}

class Commande {
  const Commande({
    required this.id,
    required this.magasinId,
    required this.date,
    required this.ht,
    required this.lignes,
    required this.statut,
    required this.eta,
    required this.colis,
    required this.evenements,
    this.src,
    this.transporteur,
    this.suivi,
    this.par,
    this.auteurId,
    this.auteurNom,
    this.pasAvant,
    this.motifPas,
    this.note,
    this.logistique,
  });

  /// « CDE-2041 ».
  final String id;
  final String magasinId;

  /// « 3 nov. ».
  final String date;

  /// Montant HT déjà formaté (« 1 540,00 € »).
  final String ht;

  /// Nombre de références.
  final int lignes;
  final StatutLivraison statut;

  /// Date de livraison prévue ou réalisée, en texte (« ven. 6 nov. », « livrée le 22 oct. »).
  final String eta;
  final int colis;
  final List<EvenementTransport> evenements;

  /// Origine : « EDI », « Appli » ou nulle (commande de la maquette sans origine).
  final String? src;
  final String? transporteur;
  final String? suivi;

  /// Auteur si la commande a été saisie dans l'appli (sinon voir `parMagasin`).
  final String? par;

  /// Promoteur à qui le CRM rattache la commande (par son code représentant), pour l'activité par promoteur.
  final String? auteurId;
  final String? auteurNom;

  /// Consigne « Ne pas livrer avant » : date ISO `aaaa-mm-jj` et motif.
  final String? pasAvant;
  final String? motifPas;
  final String? note;

  /// Suivi de la logistique, quand le CRM le connaît (nul sinon : seul le statut saisi à la main existe).
  final LivraisonLogistique? logistique;

  /// Statut à afficher : celui de la logistique, sinon « Pas livrée » / « Livrée ».
  String get libelleStatut => logistique?.libelle ?? statut.libelle;

  bool get estEdi => src == 'EDI';

  /// Préfixe de l'identifiant interne d'une commande saisie sur le téléphone en session réelle : le CRM n'a pas encore
  /// donné son numéro, on ne l'invente pas.
  static const String prefixeLocal = 'LOCAL-';

  /// Vrai quand le CRM n'a pas encore donné de numéro à cette commande.
  bool get numeroInconnu => id.startsWith(prefixeLocal);

  /// Numéro à afficher : vide tant que le CRM n'a pas donné le sien.
  String get numero => numeroInconnu ? '' : id;
}
