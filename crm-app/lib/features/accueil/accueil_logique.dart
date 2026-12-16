/// Calculs de l'accueil, en fonctions pures (maquette : `etatTournee`, `salesAccueil`, `blocProspectsCS`,
/// `prochaineAction`, `carte` de `pageAccueil`).
library;

import '../../core/logic/logic.dart';
import '../../core/models/models.dart';
import '../../core/state/state.dart';

/// État d'une visite de la tournée du jour du promoteur (maquette : `etatTournee`).
enum EtatTournee { realisee, enCours, aFaire }

/// Une visite du jour a-t-elle été commencée (brouillon : « En cours ») ou faite chez ce client ? Les visites PEM ont
/// leur propre rubrique : elles ne comptent pas dans la tournée.
EtatTournee etatTournee(List<Visite> visites, String magasinId) {
  for (final v in visites) {
    if (!v.estPem &&
        v.magasinId == magasinId &&
        v.date.startsWith(DemoTemps.jourCourt)) {
      return v.etat == EtatVisite.brouillon
          ? EtatTournee.enCours
          : EtatTournee.realisee;
    }
  }
  return EtatTournee.aFaire;
}

/// Une étape de « Ma tournée du jour » du promoteur.
class LigneTournee {
  const LigneTournee({
    required this.visite,
    required this.magasin,
    required this.etat,
    required this.demarrer,
  });

  final TourneeVisite visite;
  final Magasin magasin;
  final EtatTournee etat;

  /// Vrai pour la première visite « À faire » quand aucune n'est « En cours » : le bouton « Démarrer la visite ».
  final bool demarrer;
}

/// Tournée du promoteur avec l'état de chaque étape (maquette : `items` de `salesAccueil`).
List<LigneTournee> lignesTournee(CrmEtat e) {
  final etats = [
    for (final t in e.tournee) etatTournee(e.visites, t.magasinId),
  ];
  var peutDemarrer = !etats.contains(EtatTournee.enCours);
  final lignes = <LigneTournee>[];
  for (var i = 0; i < e.tournee.length; i++) {
    final t = e.tournee[i];
    final magasin = e.magasinParId(t.magasinId);
    if (magasin == null) continue;
    final demarrer = etats[i] == EtatTournee.aFaire && peutDemarrer;
    if (demarrer) peutDemarrer = false;
    lignes.add(
      LigneTournee(
        visite: t,
        magasin: magasin,
        etat: etats[i],
        demarrer: demarrer,
      ),
    );
  }
  return lignes;
}

/// Prochaine visite planifiée du promoteur : une ligne « client » à faire, après aujourd'hui.
class VisitePrevue {
  const VisitePrevue({
    required this.magasin,
    required this.date,
    required this.heure,
  });

  final Magasin magasin;

  /// « jeu. 5 nov. ».
  final String date;

  /// « 09:30 » ou vide.
  final String heure;
}

/// La première visite planifiée (ligne « client » pas encore faite) strictement après aujourd'hui, ou nulle. Le planning
/// vient du CRM : le promoteur ne le modifie pas, il le consulte. Les visites du jour sont dans « Ma tournée du jour ».
///
/// Avec [magasinId], seules les visites de ce client comptent ; avec [inclureAujourdhui], celle du jour aussi (fiche client).
VisitePrevue? prochaineVisitePrevue(
  CrmEtat e, {
  String? magasinId,
  bool inclureAujourdhui = false,
}) {
  final lignes = e.planningFenetre.isNotEmpty ? e.planningFenetre : e.etapes;
  final aujourdhui = DemoTemps.aujourdhui.weekday - 1;
  VisitePrevue? meilleure;
  var meilleurRang = 1 << 30;
  for (final l in lignes) {
    if (l.cible != CiblePlanning.client || !l.visite || l.fait) continue;
    if (magasinId != null && l.ref != magasinId) continue;
    final magasin = e.magasinParId(l.ref ?? '');
    if (magasin == null) continue;
    final decalage = (l.sem ?? 0) * 7 + l.jour;
    if (inclureAujourdhui ? decalage < aujourdhui : decalage <= aujourdhui) {
      continue;
    }
    final rang =
        decalage * 10000 + (int.tryParse(l.heure.replaceAll(':', '')) ?? 0);
    if (rang >= meilleurRang) continue;
    meilleurRang = rang;
    final lundi = DemoTemps.lundi;
    meilleure = VisitePrevue(
      magasin: magasin,
      date: DemoTemps.libelleJour(
        DateTime(lundi.year, lundi.month, lundi.day + decalage),
      ),
      heure: l.heure,
    );
  }
  return meilleure;
}

/// Commandes des clients visibles pas encore livrées, les plus urgentes d'abord (maquette : `livs`).
List<Commande> livraisonsEnCours(CrmEtat e) => triStable<Commande>(
  e.commandesVisibles.where((c) => c.statut != StatutLivraison.livree),
  (a, b) => a.statut.ordre.compareTo(b.statut.ordre),
);

/// Détail d'une étape du planning : « 11:30 · Prospect · RDV · note » (maquette : `det` de `pageAccueil`).
String detailEtape(EtapePlanning e) => [
  e.heure,
  e.cible.libelle,
  if (e.rdv) 'RDV',
  e.note,
].where((s) => s.isNotEmpty).join(' · ');

/// Les trois prospects à suivre en priorité : ceux en négociation d'abord, puis par potentiel × probabilité décroissant
/// (maquette : `blocProspectsCS`).
List<Prospect> prospectsASuivre(List<Prospect> prospects) {
  final actifs = prospects.where(
    (p) => p.statut != StatutProspect.gagne && p.statut != StatutProspect.perdu,
  );
  int enNego(Prospect p) => p.groupe == GroupeProspect.enNego ? 1 : 0;
  final tries = triStable<Prospect>(actifs, (a, b) {
    final c = enNego(b).compareTo(enNego(a));
    return c != 0 ? c : (b.pot * b.proba).compareTo(a.pot * a.proba);
  });
  return tries.take(3).toList();
}

/// Prochaine étape prévue pour un prospect : « 📅 RDV · Jeu 10:00 » (maquette : `prochaineAction`), nulle sans étape.
String? prochaineAction(Prospect p, List<EtapePlanning> etapes) {
  for (final e in etapes) {
    if (e.cible == CiblePlanning.prospect && e.ref == p.id && !e.fait) {
      return '📅 ${e.rdv ? 'RDV' : 'Visite'} · ${joursCourts[e.jour]} ${e.heure}';
    }
  }
  return null;
}

/// Visites prévues ce mois-ci d'après le planning : les lignes « client » ou « prospect » à visiter dont la date
/// (lundi de la semaine courante + décalage de semaine `sem` + jour) tombe dans le mois en cours. Les lignes déjà
/// faites comptent : c'est le total prévu, pas le reste à faire. Limité aux semaines que le planning a téléchargées.
int visitesPrevuesDuMois(Iterable<EtapePlanning> lignes) {
  final auj = DemoTemps.aujourdhui;
  final lundi = DemoTemps.lundi;
  var n = 0;
  for (final l in lignes) {
    if (!l.visite) continue;
    if (l.cible != CiblePlanning.client && l.cible != CiblePlanning.prospect) {
      continue;
    }
    final date = DateTime(
      lundi.year,
      lundi.month,
      lundi.day + (l.sem ?? 0) * 7 + l.jour,
    );
    if (date.year == auj.year && date.month == auj.month) n++;
  }
  return n;
}

/// Nombre de lignes du planning de chacun des cinq jours de la semaine courante (lundi à vendredi).
List<int> rdvParJour(Iterable<EtapePlanning> lignes) {
  final liste = lignes.toList();
  return [for (var i = 0; i < 5; i++) lignesDuJour(liste, i, sem: 0).length];
}

/// Date d'une visite : le début horodaté (« 04/11/2026 08h30 »), nulle s'il manque.
DateTime? _dateDeVisite(Visite v) {
  final m = RegExp(
    r'^(\d{2})/(\d{2})/(\d{4})',
  ).firstMatch(v.chrono[EtapeDph.debut] ?? '');
  if (m == null) return null;
  return DateTime(
    int.parse(m.group(3)!),
    int.parse(m.group(2)!),
    int.parse(m.group(1)!),
  );
}

/// Jours écoulés depuis la visite la plus récente de chaque client (brouillons exclus), d'après les visites de
/// l'utilisateur déjà synchronisées. Un client sans visite connue est absent du résultat.
Map<String, int> joursDepuisDerniereVisite(Iterable<Visite> visites) {
  final auj = DemoTemps.aujourdhui;
  final res = <String, int>{};
  for (final v in visites) {
    if (v.etat == EtatVisite.brouillon) continue;
    final date = _dateDeVisite(v);
    final jours = date != null
        ? auj.difference(date).inDays
        : (v.age >= 99 ? null : v.age);
    if (jours == null) continue;
    final j = jours < 0 ? 0 : jours;
    final deja = res[v.magasinId];
    if (deja == null || j < deja) res[v.magasinId] = j;
  }
  return res;
}

/// Un client à revoir : le magasin et, s'il est connu, le nombre de jours depuis sa dernière visite.
class ClientAVisiter {
  const ClientAVisiter({required this.magasin, this.jours});

  final Magasin magasin;

  /// Jours depuis la dernière visite ; nul quand aucune visite n'est connue.
  final int? jours;
}

/// Les `max` clients du portefeuille à revoir en priorité : clients actifs du CRM sans étape de planning à venir
/// cette semaine, ceux dont la dernière visite est la plus ancienne d'abord. Un client sans visite connue passe après
/// ceux qui ont une date (le téléphone ne garde que les visites des 60 derniers jours).
List<ClientAVisiter> clientsAVisiter(CrmEtat e, {int max = 3}) {
  final lignes = e.planningFenetre.isNotEmpty ? e.planningFenetre : e.etapes;
  final aujourdhui = DemoTemps.aujourdhui.weekday - 1;
  final planifies = {
    for (final l in lignes)
      if (l.cible == CiblePlanning.client &&
          l.ref != null &&
          !l.fait &&
          (l.sem ?? 0) == 0 &&
          l.jour >= aujourdhui)
        l.ref,
  };
  final derniere = joursDepuisDerniereVisite(e.visites);
  final candidats = [
    for (final m in e.magasins)
      if (m.reel && m.actif && !planifies.contains(m.id))
        ClientAVisiter(magasin: m, jours: derniere[m.id]),
  ];
  candidats.sort((a, b) {
    final ja = a.jours;
    final jb = b.jours;
    if (ja != null && jb != null && ja != jb) return jb.compareTo(ja);
    if ((ja == null) != (jb == null)) return ja == null ? 1 : -1;
    return a.magasin.nom.compareTo(b.magasin.nom);
  });
  return candidats.take(max).toList();
}
