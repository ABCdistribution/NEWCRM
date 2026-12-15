/// Liste « Tous les clients » du promoteur : tous les clients actifs de la société, lus par pages de 50 avec la
/// recherche faite par le serveur (le portefeuille, lui, est copié dans la base locale).
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/erreur_api.dart';
import '../../../core/data/magasins_serveur.dart';
import '../../../core/db/app_database.dart';
import '../../../core/logic/dates.dart';
import '../../../core/models/models.dart';
import '../../../core/state/state.dart';
import '../../../core/sync/catalogue_provider.dart';
import '../../../core/sync/sync_clients.dart';
import 'filtres_clients.dart';

const _taillePage = 50;

/// Page(s) déjà lues de la liste « Tous les clients ».
@immutable
class ClientsTous {
  const ClientsTous({
    this.clients = const [],
    this.total = 0,
    this.page = 0,
    this.q = '',
    this.charge = false,
    this.erreur = false,
  });

  final List<Magasin> clients;

  /// Nombre de clients actifs qui correspondent à la recherche, annoncé par le serveur.
  final int total;
  final int page;
  final String q;
  final bool charge;
  final bool erreur;

  bool get encore => clients.length < total;

  ClientsTous avec({bool? charge, bool? erreur}) => ClientsTous(
    clients: clients,
    total: total,
    page: page,
    q: q,
    charge: charge ?? this.charge,
    erreur: erreur ?? this.erreur,
  );
}

/// Client de l'API → magasin de l'app (nul si le client est inactif ou incomplet).
Magasin? magasinDepuisJsonClient(Object? brut) {
  final c = clientDepuisJson(brut);
  if (c == null || !c.actif.value) return null;
  return magasinDepuisClient(
    ClientLocal(
      id: c.id.value,
      codeAs400: c.codeAs400.value,
      enseigne: c.enseigne.value,
      raisonSociale: c.raisonSociale.value,
      adresse1: c.adresse1.value,
      codePostal: c.codePostal.value,
      ville: c.ville.value,
      telephone: c.telephone.value,
      contact: c.contact.value,
      actif: c.actif.value,
      niveauClass: c.niveauClass.value,
    ),
  );
}

class ClientsTousNotifier extends Notifier<ClientsTous> {
  Timer? _minuteur;
  int _jeton = 0;

  @override
  ClientsTous build() {
    ref.onDispose(() => _minuteur?.cancel());
    ref.listen(filtresClientsProvider.select((f) => (f.portee, f.q)), (
      avant,
      apres,
    ) {
      if (!_actif(apres.$1)) return;
      final memeRecherche = avant != null && avant.$2 == apres.$2;
      _planifier(apres.$2, memeRecherche ? Duration.zero : _delaiFrappe);
    }, fireImmediately: true);
    return const ClientsTous();
  }

  static const _delaiFrappe = Duration(milliseconds: 350);

  bool _actif(PorteeClients portee) =>
      DemoTemps.reel &&
      portee == PorteeClients.tous &&
      ref.read(roleActifProvider) == Role.promoteur;

  void _planifier(String q, Duration delai) {
    _minuteur?.cancel();
    _minuteur = Timer(delai, () => _charger(q.trim(), 1));
  }

  /// Page suivante de la même recherche.
  Future<void> plus() async {
    if (state.charge || !state.encore) return;
    await _charger(state.q, state.page + 1);
  }

  /// Relit la première page (après une erreur réseau).
  Future<void> reessayer() => _charger(state.q, 1);

  Future<void> _charger(String q, int page) async {
    final jeton = ++_jeton;
    state = page == 1
        ? ClientsTous(q: q, charge: true)
        : state.avec(charge: true, erreur: false);
    try {
      final reponse = await ref
          .read(apiClientProvider)
          .get(
            '/clients',
            query: {
              'actif': 'true',
              'tous': '1',
              if (q.isNotEmpty) 'search': q,
              'page': '$page',
              'limit': '$_taillePage',
            },
          );
      if (jeton != _jeton) return;
      if (reponse is! Map<String, dynamic> || reponse['data'] is! List) {
        state = state.avec(charge: false, erreur: true);
        return;
      }
      final lus = <Magasin>[
        for (final brut in reponse['data'] as List)
          ?magasinDepuisJsonClient(brut),
      ];
      ref.read(clientsHorsPortefeuilleProvider.notifier).ajouter(lus);
      final connus = page == 1 ? <Magasin>[] : state.clients;
      final ids = {for (final m in connus) m.id};
      state = ClientsTous(
        clients: [
          ...connus,
          for (final m in lus)
            if (ids.add(m.id)) m,
        ],
        total: (reponse['total'] as num?)?.toInt() ?? lus.length,
        page: page,
        q: q,
      );
    } on ErreurApi {
      if (jeton == _jeton) state = state.avec(charge: false, erreur: true);
    }
  }
}

final clientsTousProvider = NotifierProvider<ClientsTousNotifier, ClientsTous>(
  ClientsTousNotifier.new,
);
