import 'package:crm_app/core/logic/logic.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/features/clients/widgets/bloc_objectifs_magasin.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';

void main() {
  testWidgets(
    'BlocObjectifMoisClient : CA du mois sur objectif mensuel et taux',
    (tester) async {
      final o = objectifDuMois(caMois: 5000, objectifAnnuel: 120000)!;
      await pumpEcran(
        tester,
        Scaffold(body: BlocObjectifMoisClient(o)),
        role: Role.promoteur,
      );
      expect(find.text('CA du mois / objectif mensuel'), findsOneWidget);
      expect(find.text('50 %'), findsOneWidget);
      expect(find.text('${eur(5000)} / ${eur(10000)}'), findsOneWidget);
    },
  );

  test('objectifDuMois : rien sans objectif ou sans CA du mois', () {
    expect(objectifDuMois(caMois: 5000, objectifAnnuel: null), isNull);
    expect(objectifDuMois(caMois: null, objectifAnnuel: 120000), isNull);
  });
}
