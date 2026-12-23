import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/session.dart';
import '../../../core/db/base_provider.dart';
import 'commande_en_cours.dart';

/// Domaine de la base locale qui garde la commande en cours de saisie (une ligne par utilisateur : `<domaine>:<id>`).
const domaineBrouillonCommande = 'brouillon_commande';

/// Passé ce délai, une commande jamais terminée est considérée comme abandonnée et effacée.
const dureeVieBrouillonCommande = Duration(days: 3);

/// Identifiant de la ligne (une seule commande en cours à la fois).
const _idLigne = 'courante';

String domaineBrouillonCommandeDe(String utilisateurId) =>
    '$domaineBrouillonCommande:$utilisateurId';

/// Une commande ne vaut d'être gardée que si elle a un client, au moins une ligne, et n'est pas déjà enregistrée dans
/// le CRM (elle se reprend alors depuis l'onglet « En attente »).
bool brouillonCommandeAGarder(CommandeEnCours? c) =>
    c != null && c.magasinId != null && c.lignes.isNotEmpty && c.crm == null;

/// Commande en cours sous forme JSON (sans filtres du catalogue ni objets d'écran).
Map<String, dynamic> brouillonCommandeVersJson(CommandeEnCours c) => {
  'magasinId': c.magasinId,
  'lignes': [
    for (final l in c.lignes)
      {'p': l.produitId, 'q': l.qty, if (l.remplace != null) 'r': l.remplace},
  ],
  'note': c.note,
  'pas': c.pas,
  'dateMin': c.dateMin,
  'dateSouhaitee': c.dateSouhaitee,
  'motifPas': c.motifPas,
  'motifAutre': c.motifAutre,
  'depuisVisite': c.depuisVisite,
  'masquer': c.masquer,
  'idApk': c.idApk,
};

/// Commande en cours relue du JSON ; nulle si la ligne est illisible (jamais d'exception).
CommandeEnCours? brouillonCommandeDepuisJson(Object? brut) {
  try {
    if (brut is! Map) return null;
    final magasinId = brut['magasinId'];
    if (magasinId is! String || magasinId.isEmpty) return null;
    final lignes = <LigneCommande>[];
    if (brut['lignes'] is List) {
      for (final l in brut['lignes'] as List) {
        if (l is Map &&
            l['p'] is String &&
            l['q'] is int &&
            (l['q'] as int) > 0) {
          lignes.add(
            LigneCommande(
              l['p'] as String,
              l['q'] as int,
              remplace: l['r'] as String?,
            ),
          );
        }
      }
    }
    if (lignes.isEmpty) return null;
    return CommandeEnCours(
      magasinId: magasinId,
      lignes: lignes,
      note: '${brut['note'] ?? ''}',
      pas: brut['pas'] == true,
      dateMin: '${brut['dateMin'] ?? ''}',
      dateSouhaitee: '${brut['dateSouhaitee'] ?? ''}',
      motifPas: '${brut['motifPas'] ?? ''}',
      motifAutre: '${brut['motifAutre'] ?? ''}',
      depuisVisite: brut['depuisVisite'] as String?,
      masquer: brut['masquer'] == true,
      idApk: brut['idApk'] as String?,
    );
  } catch (_) {
    return null;
  }
}

/// Écrit ou efface la commande en cours dans la base locale. Une écriture qui échoue ne doit jamais gêner la saisie.
void memoriserBrouillonCommande(Ref ref, CommandeEnCours? c) {
  final utilisateur = ref.read(sessionProvider)?.id;
  if (utilisateur == null) return;
  unawaited(() async {
    try {
      final base = ref.read(baseLocaleProvider);
      final domaine = domaineBrouillonCommandeDe(utilisateur);
      if (brouillonCommandeAGarder(c)) {
        await base.ecrireEnregistrement(
          domaine,
          _idLigne,
          jsonEncode({
            'enregistreLe': DateTime.now().toIso8601String(),
            'commande': brouillonCommandeVersJson(c!),
          }),
        );
      } else if (c == null) {
        await base.supprimerEnregistrement(domaine, _idLigne);
      }
      // Le bandeau « Reprendre » de l'écran Commandes relit la base.
      if (ref.mounted) ref.invalidate(brouillonCommandeProvider);
    } catch (_) {}
  }());
}

/// Commande en cours retrouvée dans la base locale (après une fermeture de l'application), à reprendre ou abandonner.
/// Nulle sans session, sans commande gardée ou si elle a plus de trois jours.
final brouillonCommandeProvider = FutureProvider<CommandeEnCours?>((ref) async {
  final utilisateur = ref.watch(sessionProvider.select((u) => u?.id));
  if (utilisateur == null) return null;
  try {
    final base = ref.read(baseLocaleProvider);
    final domaine = domaineBrouillonCommandeDe(utilisateur);
    final ligne = await base.enregistrement(domaine, _idLigne);
    if (ligne == null) return null;
    final enveloppe = jsonDecode(ligne);
    if (enveloppe is! Map) return null;
    final le = DateTime.tryParse('${enveloppe['enregistreLe']}');
    if (le == null ||
        le.isBefore(DateTime.now().subtract(dureeVieBrouillonCommande))) {
      await base.supprimerEnregistrement(domaine, _idLigne);
      return null;
    }
    return brouillonCommandeDepuisJson(enveloppe['commande']);
  } catch (_) {
    return null;
  }
});
