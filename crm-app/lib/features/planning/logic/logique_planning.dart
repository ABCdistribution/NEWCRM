/// Calculs propres au lot planning : signature des lignes, détail d'une carte, rapport de la semaine 45,
/// clients proposés pour le planning d'un promoteur. Fonctions pures.
library;

import '../../../core/data/data.dart';
import '../../../core/data/planning_serveur.dart';
import '../../../core/logic/logic.dart';
import '../../../core/models/models.dart';
import '../data/rapports_demo.dart';

/// Signature d'une ligne (`sigLigne`) : ce qui compte pour savoir si la prévision enregistrée est à jour.
String signatureLigne(EtapePlanning e) => [
  e.id,
  e.jour,
  e.heure,
  e.titre,
  e.visite,
  e.acc,
  e.rdv,
  e.soiree,
].join('|');

/// Vrai si les lignes du planning ont changé depuis l'enregistrement de la prévision (`prevuSale`).
bool previsionModifiee(
  List<EtapePlanning>? prevision,
  List<EtapePlanning> etapes,
) {
  if (prevision == null) return false;
  final a = prevision.map(signatureLigne).toList()..sort();
  final b = etapes.map(signatureLigne).toList()..sort();
  return a.join(';') != b.join(';');
}

/// Deuxième ligne d'une carte du planning : « Accompagnement · RDV · Soirée étape (Versailles) · Négociation ».
///
/// `lectureSeule` : planning du promoteur, où « Visite simple » n'est jamais affiché (`roMode === true`).
String detailLigne(EtapePlanning e, {required bool lectureSeule}) => [
  if (e.acc)
    'Accompagnement'
  else if (e.visite && !lectureSeule)
    'Visite simple',
  if (e.rdv) 'RDV',
  if (e.appel) 'Appel téléphonique',
  if (e.remp) 'Visite de remplacement',
  if (e.soiree) 'Soirée étape (${e.soireeLieu ?? ''})',
  if (e.note.isNotEmpty) e.note,
].join(' · ');

/// « 3 lignes », « 1 ligne ».
String nbLignes(int n) => '$n ligne${n > 1 ? 's' : ''}';

/// Une ligne qui compte comme visite : un client ou un prospect (ADM et lignes libres n'en sont pas).
bool estVisitePlanning(EtapePlanning e) =>
    e.cible == CiblePlanning.client || e.cible == CiblePlanning.prospect;

/// Avancement des visites d'un ensemble de lignes : combien sont faites sur combien.
class ProgressionVisites {
  const ProgressionVisites({required this.faites, required this.total});

  final int faites;
  final int total;

  /// Part faite, entre 0 et 1 (0 sans visite).
  double get ratio => total == 0 ? 0 : faites / total;

  /// « 2 / 4 visites », « 0 / 1 visite ».
  String get libelle => '$faites / $total visite${total > 1 ? 's' : ''}';
}

/// Avancement des visites parmi `lignes` (les lignes ADM et libres ne comptent pas).
ProgressionVisites progressionVisites(List<EtapePlanning> lignes) {
  final visites = lignes.where(estVisitePlanning).toList();
  return ProgressionVisites(
    faites: visites.where((e) => e.fait).length,
    total: visites.length,
  );
}

/// Chiffres d'une semaine du planning : visites prévues et faites, clients distincts à voir.
class ResumeSemaine {
  const ResumeSemaine({required this.visites, required this.clients});

  final ProgressionVisites visites;

  /// Nombre de clients différents visés par les lignes « client » de la semaine.
  final int clients;
}

/// Résumé de la semaine de décalage `sem` (nul : les lignes de la semaine courante) d'après les lignes du planning.
ResumeSemaine resumeSemaine(List<EtapePlanning> lignesPlan, {int? sem}) {
  final semaine = [
    for (var i = 0; i < 5; i++) ...lignesDuJour(lignesPlan, i, sem: sem),
  ];
  return ResumeSemaine(
    visites: progressionVisites(semaine),
    clients: {
      for (final e in semaine)
        if (e.cible == CiblePlanning.client && e.ref != null) e.ref,
    }.length,
  );
}

/// Le bouton « Démarrer la visite » est proposé sur une ligne client, visite, pas encore faite, le jour en cours.
bool peutDemarrerVisite(EtapePlanning e, {required bool jourEnCours}) =>
    jourEnCours &&
    e.cible == CiblePlanning.client &&
    e.ref != null &&
    e.visite &&
    !e.fait;

/// Rapport de la semaine 45 une fois validée : ligne ajoutée en tête des rapports précédents (`pageRapportsMes`).
///
/// `ecarts` : comparaison prévision / planning ; nulle sans prévision (aucun pourcentage, aucun écart).
RapportSemaine rapportSemaineEnCours({
  required List<EtapePlanning> etapes,
  required List<EtapePlanning>? prevision,
  required ResultatEcarts? ecarts,
}) {
  return RapportSemaine(
    numero: DemoTemps.semaineCourante,
    periode: DemoTemps.semaineLibelle,
    visites: etapes.where((e) => e.cible != CiblePlanning.adm).length,
    pct: ecarts?.pct,
    rdv: etapes.where((e) => e.rdv).length,
    prevues: prevision?.length,
    pied: 'Validé automatiquement le ${DemoTemps.lundiSuivantLibelle} à 04:00',
    ecarts: [
      if (ecarts != null)
        for (final l in ecarts.lignes)
          if (l.genre != GenreEcart.fait)
            EcartPlanning.resume(l.genre, l.titre, null),
    ],
  );
}

/// Clients proposés dans le planning d'un promoteur (`clientsDe`) : ceux de ses visites, à défaut tous ceux du profil.
List<Magasin> clientsDe(String nom, List<Magasin> magasins) {
  final activite = activitePourPlan(nom, promoteurParNom(nom));
  final noms = activite.visites.map((v) => v.client).toSet();
  final l = magasins.where((m) => noms.contains(m.nom)).toList();
  return l.length >= 2 ? l : magasins;
}

/// « Validé automatiquement le lun. 2 nov. à 04:00 », « Validé le mer. 4 nov. à 17:12 » ; « Rapport non validé » sans
/// date de validation.
String piedValidation(DateTime? valideAt, {required bool auto}) {
  if (valideAt == null) return 'Rapport non validé';
  final heure =
      '${deuxChiffres(valideAt.hour)}:${deuxChiffres(valideAt.minute)}';
  return 'Validé${auto ? ' automatiquement' : ''} le ${DemoTemps.libelleJour(valideAt)} à $heure';
}

/// Rapport d'une semaine de l'historique du CRM (`GET /tournees/historique`). Les écarts avec la prévision ne sont pas
/// donnés par cette liste : ils sont chargés à l'ouverture du détail.
RapportSemaine rapportDepuisHistorique(SemaineHistorique s) {
  final lundi = DateTime.tryParse(s.lundi) ?? DemoTemps.lundi;
  return RapportSemaine(
    numero: s.numero,
    periode: DemoTemps.libellePeriodeSemaine(lundi),
    visites: s.visites,
    pct: s.pourcentPrevu,
    rdv: s.rdv,
    prevues: s.nbPrevues,
    pied: piedValidation(s.valideAt, auto: s.valideAuto),
    ecarts: const [],
    auto: s.valideAuto,
    valide: s.valide,
    ecartsConnus: false,
    lundi: s.lundi,
  );
}

/// Rapports précédents du CRM : les semaines de l'historique, la semaine courante seulement une fois validée.
List<RapportSemaine> rapportsReels(RapportsServeur? r) {
  final courant = isoJour(DemoTemps.lundi);
  return [
    for (final s in r?.semaines ?? const <SemaineHistorique>[])
      if (s.valide || s.lundi != courant) rapportDepuisHistorique(s),
  ];
}
