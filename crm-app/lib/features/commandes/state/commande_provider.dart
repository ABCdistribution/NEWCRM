import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/data/data.dart';
import '../../../core/state/state.dart';
import '../logic/attente_crm.dart';
import 'brouillon_commande.dart';
import 'commande_en_cours.dart';

/// Commande en cours de saisie (maquette : `S.cmd`). Nulle tant qu'aucune commande n'est démarrée ;
/// elle redevient nulle à la validation ou à la mise en attente, et à chaque changement de profil.
class CommandeEnCoursNotifier extends Notifier<CommandeEnCours?> {
  @override
  CommandeEnCours? build() {
    ref.watch(roleActifProvider);
    // Android peut fermer l'application pendant la saisie (autre application, documents) : la commande est gardée
    // dans la base locale à chaque changement, et reprise depuis l'écran « Commandes ».
    listenSelf((avant, apres) => memoriserBrouillonCommande(ref, apres));
    return null;
  }

  /// Efface la commande retrouvée dans la base locale (abandon depuis l'écran « Commandes »).
  void abandonnerBrouillon() => memoriserBrouillonCommande(ref, null);

  /// Remet dans la saisie la commande retrouvée dans la base locale.
  void restaurer(CommandeEnCours c) => state = c;

  /// Démarre une commande vide (`startCommande`). `jeton` désigne l'écran qui la démarre.
  void demarrer({String? magasinId, String? visiteId, Object? jeton}) {
    // Même client qu'une commande saisie mais jamais envoyée ni mise en attente (retour en arrière, appli fermée) :
    // on la reprend au lieu de l'écraser par une commande vide.
    final precedente = brouillonCommandeAGarder(state)
        ? state
        : ref.read(brouillonCommandeProvider).value;
    final b = magasinId != null && precedente?.magasinId == magasinId
        ? precedente
        : null;
    state = CommandeEnCours(
      magasinId: magasinId,
      lignes: b?.lignes ?? const [],
      note: b?.note ?? '',
      pas: b?.pas ?? false,
      dateMin: b?.dateMin ?? '',
      dateSouhaitee: b?.dateSouhaitee ?? '',
      motifPas: b?.motifPas ?? '',
      motifAutre: b?.motifAutre ?? '',
      idApk: b?.idApk,
      depuisVisite: visiteId ?? b?.depuisVisite,
      jeton: jeton,
    );
  }

  /// Reprend une commande mise en attente (`att-reprendre`) : recherche et marque remises à zéro.
  void reprendre(CommandeEnAttente a, int rang) {
    state = CommandeEnCours(
      magasinId: a.magasinId,
      lignes: List.of(a.lignes),
      note: a.note,
      pas: a.pas,
      dateMin: a.dateMin,
      motifPas: a.motifPas,
      motifAutre: a.motifAutre,
      deAttente: rang,
    );
  }

  /// Rouvre une commande en attente du CRM : client, lignes, remarque et consigne de livraison reprises.
  void reprendreCrm(CommandeAttenteCrm a) {
    final motif = a.motifNePasLivrerAvant ?? '';
    final connu = motifsConsigneConnus.contains(motif);
    state = CommandeEnCours(
      magasinId: a.clientId,
      lignes: [
        for (final l in a.lignes) LigneCommande(l.articleId, l.quantite),
      ],
      note: a.commentaire,
      pas: a.nePasLivrerAvant != null,
      dateMin: a.nePasLivrerAvant ?? '',
      dateSouhaitee: a.dateLivraisonSouhaitee ?? '',
      motifPas: motif.isEmpty ? '' : (connu ? motif : 'Autre'),
      motifAutre: motif.isNotEmpty && !connu ? motif : '',
      crm: a,
      idApk: a.idApk,
    );
  }

  /// La commande en cours est maintenant enregistrée dans le CRM sous cette forme (après un envoi réussi).
  void lierCrm(CommandeAttenteCrm a) =>
      _maj((c) => c.copyWith(crm: a, idApk: a.idApk));

  /// Fixe l'identifiant mobile de la commande à sa première tentative d'envoi.
  void fixerIdApk(String id) => _maj((c) => c.copyWith(idApk: id));

  /// Termine la commande (validée ou mise en attente) : `S.cmd = null`.
  void terminer() => state = null;

  void _maj(CommandeEnCours Function(CommandeEnCours c) f) {
    final c = state;
    if (c != null) state = f(c);
  }

  /// Choix du client à l'étape 1 (`cmd-magasin`).
  void choisirMagasin(String id) => _maj((c) => c.copyWith(magasinId: id));

  // ---- Catalogue : recherche et filtres ---------------------------------

  void majRecherche(String q) => _maj((c) => c.copyWith(q: q));

  /// Filtre de marque (`cmd-cat`) ; nul = toutes les marques.
  void choisirMarque(String? cat) => _maj((c) => c.copyWith(cat: cat));

  void basculerMasquer() => _maj((c) => c.copyWith(masquer: !c.masquer));

  /// Réinitialise les filtres (`cmd-reset`).
  void reinitialiserFiltres() =>
      _maj((c) => c.copyWith(cat: null, masquer: false));

  // ---- Lignes ------------------------------------------------------------

  /// Pas de quantité d'un produit : son colisage (PCB), 1 s'il est inconnu. On commande par colis entiers.
  int _pas(String produitId) {
    final pcb = produitParId(produitId)?.pcb;
    return pcb != null && pcb > 0 ? pcb : 1;
  }

  /// `cmd-plus` : ajoute le produit au colisage, ou un colisage de plus s'il est déjà dans le panier.
  void ajouter(String produitId) => _maj((c) {
    final l = c.ligne(produitId);
    if (l != null) {
      return c.copyWith(
        lignes: [
          for (final x in c.lignes)
            identical(x, l) ? l.avecQuantite(l.qty + _pas(produitId)) : x,
        ],
      );
    }
    final p = produitParId(produitId);
    return c.copyWith(
      lignes: [...c.lignes, LigneCommande(produitId, p?.pcb ?? 1)],
    );
  });

  /// `cmd-moins` : un colisage de moins ; la ligne disparaît à zéro (ou sous le colisage).
  void retirer(String produitId) => _maj((c) {
    final l = c.ligne(produitId);
    if (l == null) return c;
    final q = l.qty - _pas(produitId);
    return c.copyWith(
      lignes: [
        for (final x in c.lignes)
          if (!identical(x, l)) x else if (q > 0) l.avecQuantite(q),
      ],
    );
  });

  /// `cmd-choisir` : on garde ce qui est disponible du produit `origine`, le reste passe au produit de remplacement.
  void choisirRemplacement(String origine, String remplacement) => _maj((c) {
    final p = produitParId(origine);
    if (p == null) return c;
    final l = c.ligne(origine);
    final reste = l == null ? 0 : math.max(0, l.qty - math.max(0, p.qte ?? 0));
    final besoin = quantiteReprise(p, l);
    var lignes = [
      for (final x in c.lignes)
        if (l != null && reste != 0 && identical(x, l))
          x.avecQuantite(math.max(0, p.qte ?? 0))
        else
          x,
    ].where((x) => x.qty > 0).toList();
    final existante = lignes.where((x) => x.produitId == remplacement);
    if (existante.isNotEmpty) {
      final ex = existante.first;
      lignes = [
        for (final x in lignes)
          identical(x, ex)
              ? LigneCommande(
                  x.produitId,
                  x.qty + besoin,
                  remplace: x.remplace ?? origine,
                )
              : x,
      ];
    } else {
      lignes = [
        ...lignes,
        LigneCommande(remplacement, besoin, remplace: origine),
      ];
    }
    return c.copyWith(lignes: lignes);
  });

  // ---- Panier ------------------------------------------------------------

  void majNote(String note) => _maj((c) => c.copyWith(note: note));

  /// Case « Ne pas livrer avant une date précise » (`cmd-pasavant`). Renvoie vrai si la consigne vient d'être
  /// activée : l'appelant ouvre alors la feuille de saisie.
  bool basculerConsigne() {
    final c = state;
    if (c == null) return false;
    if (c.pas) {
      state = c.copyWith(pas: false, dateMin: '', motifPas: '', motifAutre: '');
      return false;
    }
    state = c.copyWith(pas: true);
    return true;
  }

  void choisirMotif(String motif) => _maj((c) => c.copyWith(motifPas: motif));

  void majDateMin(String iso) => _maj((c) => c.copyWith(dateMin: iso));

  /// Date de livraison souhaitée (vide pour l'effacer).
  void majDateSouhaitee(String iso) =>
      _maj((c) => c.copyWith(dateSouhaitee: iso));

  /// `pas-annuler` : une consigne incomplète est abandonnée, une consigne complète est conservée telle que modifiée.
  void annulerConsigne() => _maj(
    (c) => c.consigneComplete
        ? c
        : c.copyWith(pas: false, dateMin: '', motifPas: '', motifAutre: ''),
  );
}

final commandeEnCoursProvider =
    NotifierProvider<CommandeEnCoursNotifier, CommandeEnCours?>(
      CommandeEnCoursNotifier.new,
    );
