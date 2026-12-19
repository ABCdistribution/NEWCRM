/// Recherche d'un client hors du portefeuille pour la prise de commande : un promoteur peut commander pour un magasin
/// auquel il n'est pas rattaché. Même route et mêmes paramètres que la liste « Tous les clients » (`GET /clients?tous=1`),
/// recherche faite par le serveur.
library;

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/erreur_api.dart';
import '../../../core/logic/dates.dart';
import '../../../core/models/models.dart';
import '../../../core/state/state.dart';
import '../../../core/sync/catalogue_provider.dart';
import '../../clients/state/clients_tous.dart';

/// Nombre maximal de clients proposés hors portefeuille.
const limiteAutresClients = 20;

/// Longueur minimale de la recherche avant d'interroger le serveur.
const rechercheMinAutresClients = 2;

/// Clients actifs qui correspondent à `q` sur tout le parc (promoteur, mode réel seulement). Liste vide si la recherche
/// est trop courte, hors ligne ou en erreur : le choix du client reste alors limité au portefeuille.
final autresClientsProvider = FutureProvider.autoDispose
    .family<List<Magasin>, String>((ref, q) async {
      final terme = q.trim();
      if (terme.length < rechercheMinAutresClients) return const [];
      if (!DemoTemps.reel || ref.read(roleActifProvider) != Role.promoteur) {
        return const [];
      }
      try {
        final reponse = await ref
            .read(apiClientProvider)
            .get(
              '/clients',
              query: {
                'actif': 'true',
                'tous': '1',
                'search': terme,
                'page': '1',
                'limit': '$limiteAutresClients',
              },
            );
        if (reponse is! Map<String, dynamic> || reponse['data'] is! List) {
          return const [];
        }
        return [
          for (final brut in reponse['data'] as List)
            ?magasinDepuisJsonClient(brut),
        ];
      } on ErreurApi {
        return const [];
      }
    });
