import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/erreur_api.dart';
import '../auth/session.dart';
import '../data/releves_km.dart';
import 'catalogue_provider.dart';

/// Relevés kilométriques à faire du promoteur (`GET /kilometrage/demandes`). Lus à chaque ouverture de l'accueil ; sans
/// session (démonstration), hors connexion ou en cas d'erreur, la liste est vide : ce bandeau n'est jamais bloquant.
final relevesKmProvider = FutureProvider.autoDispose<List<DemandeReleveKm>>((
  ref,
) async {
  if (ref.watch(sessionProvider) == null) return const [];
  try {
    final reponse = await ref
        .read(apiClientProvider)
        .get('/kilometrage/demandes');
    return demandesReleveKmDepuisJson(reponse);
  } on ErreurApi catch (e) {
    if (e.type == TypeErreurApi.sessionExpiree) {
      await ref.read(sessionProvider.notifier).deconnecter();
    }
    return const [];
  }
});

/// Envoie le relevé d'un véhicule (`POST /kilometrage/demandes/:id/releve`) puis relit la liste. Lève [ErreurApi] dont
/// le message en français est celui de l'API (kilométrage inférieur, véhicule non rattaché…).
Future<void> envoyerReleveKm(WidgetRef ref, String id, int km) async {
  await ref
      .read(apiEcritureProvider)
      .envoyer(
        'POST',
        '/kilometrage/demandes/${Uri.encodeComponent(id)}/releve',
        corps: {'km': km},
      );
  ref.invalidate(relevesKmProvider);
}
