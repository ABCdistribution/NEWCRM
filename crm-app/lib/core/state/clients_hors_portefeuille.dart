import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/models.dart';

/// Clients actifs consultés hors du portefeuille (liste « Tous les clients » du promoteur) : gardés en mémoire pour que
/// leur fiche s'ouvre comme celle d'un client du portefeuille. Vidé à la déconnexion (le provider repart de zéro).
class ClientsHorsPortefeuilleNotifier extends Notifier<Map<String, Magasin>> {
  @override
  Map<String, Magasin> build() => const {};

  void ajouter(Iterable<Magasin> clients) {
    if (clients.isEmpty) return;
    state = {...state, for (final m in clients) m.id: m};
  }
}

final clientsHorsPortefeuilleProvider =
    NotifierProvider<ClientsHorsPortefeuilleNotifier, Map<String, Magasin>>(
      ClientsHorsPortefeuilleNotifier.new,
    );
