import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/theme/theme.dart';
import 'package:crm_app/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';

/// Couleur de fond de la tuile du jour dont le libellé est [libelle].
Color? _fondTuile(WidgetTester tester, String libelle) {
  final tuile = find.ancestor(
    of: find.text(libelle),
    matching: find.byType(Container),
  );
  for (final w in tester.widgetList<Container>(tuile)) {
    final d = w.decoration;
    if (d is BoxDecoration && d.borderRadius != null) return d.color;
  }
  return null;
}

void main() {
  const jours = [
    JourItem(libelle: 'Lun', numero: 2, compte: '0 RDV'),
    JourItem(libelle: 'Mar', numero: 3, compte: '1 RDV', aujourdhui: true),
    JourItem(libelle: 'Mer', numero: 4, compte: '2 RDV'),
  ];

  testWidgets('SelecteurJours : le jour en cours a sa propre couleur', (
    tester,
  ) async {
    await pumpEcran(
      tester,
      SelecteurJours(jours: jours, index: 2, onChanged: (_) {}),
      role: Role.promoteur,
    );
    final enCours = _fondTuile(tester, 'Mar')!;
    final selectionne = _fondTuile(tester, 'Mer')!;
    final autre = _fondTuile(tester, 'Lun')!;
    expect(selectionne, Colors.white);
    expect(enCours, isNot(Colors.white));
    expect(
      enCours.a,
      lessThan(0.5),
    ); // teinte légère tant qu'il n'est pas sélectionné
    expect(enCours, isNot(autre));
  });

  testWidgets('SelecteurJours : jour en cours sélectionné = couleur pleine', (
    tester,
  ) async {
    await pumpEcran(
      tester,
      SelecteurJours(jours: jours, index: 1, onChanged: (_) {}),
      role: Role.promoteur,
    );
    final fond = _fondTuile(tester, 'Mar')!;
    expect(fond.a, 1);
    expect(fond, isNot(Colors.white));
  });

  testWidgets(
    'SelecteurJours : sélection pleine, le jour en cours reste teinté',
    (tester) async {
      await pumpEcran(
        tester,
        SelecteurJours(
          jours: jours,
          index: 2,
          selectionPleine: true,
          onChanged: (_) {},
        ),
        role: Role.promoteur,
      );
      final acc = tester.element(find.text('Mer')).univers.acc;
      expect(_fondTuile(tester, 'Mer'), acc);
      final enCours = _fondTuile(tester, 'Mar')!;
      expect(enCours, isNot(acc));
      expect(enCours.a, lessThan(0.5));
      expect(_fondTuile(tester, 'Lun'), isNot(acc));
    },
  );
}
