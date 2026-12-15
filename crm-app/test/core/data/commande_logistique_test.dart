import 'package:flutter_test/flutter_test.dart';

import 'package:crm_app/core/data/commandes_serveur.dart';
import 'package:crm_app/core/models/models.dart';

Map<String, dynamic> _cmd({Map<String, dynamic>? livraison, String? statut}) =>
    {
      'numero': '001450864',
      'client': {'id': 'c1'},
      'dateCommande': '2026-11-02T08:00:00.000Z',
      'statutLivraison': statut,
      'livraison': livraison,
    };

void main() {
  test('la logistique fait foi : livrée, transporteur, colis, dates', () {
    final c = commandeDepuisJson(
      _cmd(
        statut: 'EN_PREPARATION',
        livraison: {
          'groupe': 'DELIVERED',
          'transporteur': 'DPD',
          'datePrevue': '2026-11-09',
          'dateLivraison': '2026-11-12',
          'colisLivres': 2,
          'colisTotal': 2,
          'partielle': false,
          'fraicheur': {'stale': false},
        },
      ),
    )!;
    expect(c.statut, StatutLivraison.livree);
    expect(c.libelleStatut, 'Livrée');
    expect(c.transporteur, 'DPD');
    expect(c.colis, 2);
    expect(c.eta, startsWith('livrée le 12'));
    expect(c.evenements.map((e) => e.libelle), contains('Livrée'));
  });

  test('en retard et partielle : pas livrée, libellé de la logistique', () {
    final c = commandeDepuisJson(
      _cmd(
        livraison: {
          'groupe': 'LATE',
          'partielle': true,
          'datePrevue': '2026-11-09',
        },
      ),
    )!;
    expect(c.statut, StatutLivraison.enPreparation);
    expect(c.libelleStatut, 'En retard · partielle');
  });

  test('sans logistique : repli sur le suivi saisi à la main', () {
    final c = commandeDepuisJson(_cmd(statut: 'LIVREE'))!;
    expect(c.logistique, isNull);
    expect(c.statut, StatutLivraison.livree);
    expect(c.libelleStatut, 'Livrée');
    final d = commandeDepuisJson(_cmd(statut: 'EXPEDIEE'))!;
    expect(d.libelleStatut, 'Expédiée');
    // « Livrée partiellement » n'a pas de libellé propre : la commande reste « expédiée ».
    expect(
      commandeDepuisJson(_cmd(statut: 'LIVREE_PARTIELLE'))!.libelleStatut,
      'Expédiée',
    );
    expect(
      commandeDepuisJson(_cmd(statut: 'EN_PREPARATION'))!.libelleStatut,
      'En préparation',
    );
  });

  test('groupe inconnu : « En cours »', () {
    final c = commandeDepuisJson(_cmd(livraison: {'groupe': 'AUTRE'}))!;
    expect(c.libelleStatut, 'En cours');
  });
}
