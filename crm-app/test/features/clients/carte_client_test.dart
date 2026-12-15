import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/features/clients/widgets/carte_client.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';

Magasin magasin({String code = ''}) => Magasin(
  id: 'x',
  code: code,
  nom: 'Carrefour Market – Rouen',
  statut: 'Client actif',
  classe: 'B',
  adresse: '1 rue X, 76000 Rouen',
  ca: '',
  evo: '',
  cde: '',
  cdeDate: '',
  visites: 0,
  objectif: 0,
);

void main() {
  testWidgets(
    'CarteClient : le code du client remplace l’adresse, à côté du nom',
    (tester) async {
      await pumpEcran(
        tester,
        Scaffold(
          body: CarteClient(
            magasin: magasin(code: '012345'),
            onTap: () {},
          ),
        ),
        role: Role.promoteur,
      );
      expect(find.text('Carrefour Market – Rouen'), findsOneWidget);
      expect(find.text('012345'), findsOneWidget);
      expect(find.text('1 rue X, 76000 Rouen'), findsNothing);
      expect(find.text('B'), findsOneWidget);
    },
  );

  testWidgets('CarteClient : sans code, l’adresse reste affichée', (
    tester,
  ) async {
    await pumpEcran(
      tester,
      Scaffold(
        body: CarteClient(magasin: magasin(), onTap: () {}),
      ),
      role: Role.promoteur,
    );
    expect(find.text('1 rue X, 76000 Rouen'), findsOneWidget);
  });
}
