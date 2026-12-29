/// Planning de la semaine : maquette `etapes` (lignes de planning) et `tourneeSales` (tournée du promoteur).
library;

/// Nature d'une ligne de planning.
enum CiblePlanning {
  client('client', 'Client'),
  prospect('prospect', 'Prospect'),
  adm('adm', 'ADM'),
  libre('libre', 'Libre');

  const CiblePlanning(this.code, this.libelle);
  final String code;
  final String libelle;
}

/// Dernière commande du magasin : arrivée ou non (`livraison` de `GET /plannings`).
class LivraisonMagasin {
  const LivraisonMagasin(this.etat, {this.datePrevue});

  /// « LIVRE », « PAS_LIVRE » ou « PROBLEME ».
  final String etat;

  /// « yyyy-mm-dd », quand elle est connue.
  final String? datePrevue;

  /// « Pas livré · 30/12 ».
  String get libelle {
    final base = switch (etat) {
      'LIVRE' => 'Livré',
      'PAS_LIVRE' => 'Pas livré',
      _ => 'Problème de livraison',
    };
    final d = datePrevue;
    return d != null && d.length >= 10
        ? '$base · ${d.substring(8, 10)}/${d.substring(5, 7)}'
        : base;
  }
}

/// Une ligne du planning (RDV, visite, tâche administrative…).
class EtapePlanning {
  const EtapePlanning({
    required this.id,
    required this.jour,
    required this.heure,
    required this.cible,
    required this.titre,
    this.ref,
    this.visite = true,
    this.acc = false,
    this.rdv = false,
    this.appel = false,
    this.remp = false,
    this.soiree = false,
    this.soireeLieu,
    this.soireeAdr,
    this.note = '',
    this.fait = false,
    this.sem,
    this.classe = '',
    this.livraison,
  });

  final String id;

  /// 0 = lundi … 4 = vendredi.
  final int jour;

  /// « 09:30 » (peut être vide).
  final String heure;
  final CiblePlanning cible;

  /// Id du magasin ou du prospect visé (nul pour « Libre » et « ADM »).
  final String? ref;
  final String titre;
  final bool visite;

  /// Accompagnement.
  final bool acc;
  final bool rdv;

  /// Appel téléphonique.
  final bool appel;

  /// Visite de remplacement.
  final bool remp;

  /// Soirée étape (lieu et adresse obligatoires).
  final bool soiree;
  final String? soireeLieu;
  final String? soireeAdr;
  final String note;
  final bool fait;

  /// Décalage de semaine (planning d'un promoteur ouvert par son encadrement) ; nul = semaine courante.
  final int? sem;

  /// Classe du client visé d'après le CRM (« A » à « G »), vide si inconnue ou si la ligne ne vise pas un client.
  final String classe;

  /// Nul quand le CRM n'a pas d'information, ou que la ligne ne vise pas un client.
  final LivraisonMagasin? livraison;

  EtapePlanning copyWith({
    int? jour,
    String? heure,
    CiblePlanning? cible,
    String? ref,
    String? titre,
    bool? visite,
    bool? acc,
    bool? rdv,
    bool? appel,
    bool? remp,
    bool? soiree,
    String? soireeLieu,
    String? soireeAdr,
    String? note,
    bool? fait,
    int? sem,
    String? classe,
  }) {
    return EtapePlanning(
      id: id,
      jour: jour ?? this.jour,
      heure: heure ?? this.heure,
      cible: cible ?? this.cible,
      ref: ref ?? this.ref,
      titre: titre ?? this.titre,
      visite: visite ?? this.visite,
      acc: acc ?? this.acc,
      rdv: rdv ?? this.rdv,
      appel: appel ?? this.appel,
      remp: remp ?? this.remp,
      soiree: soiree ?? this.soiree,
      soireeLieu: soireeLieu ?? this.soireeLieu,
      soireeAdr: soireeAdr ?? this.soireeAdr,
      note: note ?? this.note,
      fait: fait ?? this.fait,
      sem: sem ?? this.sem,
      classe: classe ?? this.classe,
      livraison: livraison,
    );
  }
}

/// Une étape de la tournée du jour du promoteur (`tourneeSales`).
class TourneeVisite {
  const TourneeVisite({
    required this.id,
    required this.magasinId,
    required this.heure,
    required this.type,
    this.nom = '',
    this.classe = '',
    this.livraison,
  });

  final String id;
  final String magasinId;
  final String heure;

  /// « Planifiée », « Appel client », « Passage opportunité », « Urgence »…
  final String type;

  /// Nom et classe donnés par le planning du CRM : servent quand le magasin n'est pas dans le portefeuille.
  final String nom;
  final String classe;

  final LivraisonMagasin? livraison;
}
