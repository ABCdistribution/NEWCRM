import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:crm_app/features/commandes/prise_commande_screen.dart';
import 'package:crm_app/features/commandes/state/commande_provider.dart';
import 'package:crm_app/features/commandes/state/recherche_clients_commande.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';

/// Client absent du portefeuille du promoteur de démo.
const _hors = Magasin(
  id: 'hors-1',
  nom: 'Leclerc – Lointain',
  statut: 'Actif',
  classe: 'B',
  adresse: '1 rue Éloignée, 31000 Toulouse',
  ca: '0',
  evo: '0',
  cde: '0',
  cdeDate: '',
  visites: 0,
  objectif: 0,
);

ProviderContainer _conteneur(WidgetTester tester) =>
    ProviderScope.containerOf(tester.element(find.byType(PriseCommandeScreen)));

Future<void> _ouvrir(WidgetTester tester, List<String> appels) => pumpEcran(
  tester,
  const PriseCommandeScreen(),
  overrides: [
    autresClientsProvider.overrideWith((ref, q) async {
      appels.add(q);
      return q == 'lointain' ? [_hors] : const <Magasin>[];
    }),
  ],
);

Future<void> _saisir(WidgetTester tester, String q) async {
  await tester.enterText(find.byType(TextField), q);
  await tester.pump(const Duration(milliseconds: 400));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(chargerInter);

  testWidgets(
    'un client hors portefeuille est proposé sous « Autres clients »',
    (tester) async {
      final appels = <String>[];
      await _ouvrir(tester, appels);
      expect(find.text('Autres clients'), findsNothing);
      await _saisir(tester, 'lointain');
      expect(find.text('Autres clients'), findsOneWidget);
      expect(find.text('Leclerc – Lointain'), findsOneWidget);
      expect(appels, contains('lointain'));
    },
  );

  testWidgets('le choisir ouvre le catalogue et le mémorise pour le panier', (
    tester,
  ) async {
    await _ouvrir(tester, []);
    await _saisir(tester, 'lointain');
    await tester.tap(find.text('Leclerc – Lointain'));
    await tester.pumpAndSettle();
    final c = _conteneur(tester);
    expect(c.read(commandeEnCoursProvider)!.magasinId, 'hors-1');
    expect(c.read(magasinParIdProvider('hors-1'))?.nom, 'Leclerc – Lointain');
    expect(find.text('Étape 1 sur 2 · choisissez le client'), findsNothing);
  });

  testWidgets('une recherche trop courte n\'interroge pas le serveur', (
    tester,
  ) async {
    final appels = <String>[];
    await _ouvrir(tester, appels);
    await _saisir(tester, 'l');
    expect(find.text('Autres clients'), findsNothing);
  });

  test('autresClientsProvider : vide sous deux caractères', () async {
    final c = conteneurPour(Role.promoteur);
    expect(await c.read(autresClientsProvider(' a ').future), isEmpty);
  });
}
