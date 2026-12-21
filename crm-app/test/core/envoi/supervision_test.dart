import 'dart:math';

import 'package:crm_app/core/envoi/supervision.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    "l'identifiant d'appareil fait 32 caractères hexadécimaux et change d'un tirage à l'autre",
    () {
      final a = genererIdAppareil(Random(1));
      final b = genererIdAppareil(Random(2));
      expect(a, matches(RegExp(r'^[0-9a-f]{32}$')));
      expect(a, isNot(b));
    },
  );

  test(
    "le corps ne contient que les champs renseignés et des dates en UTC",
    () {
      final corps = corpsEtatAppareil(
        idAppareil: 'abcdef0123456789',
        versionApp: '1.0.0',
        buildApp: 3,
        derniereSynchro: DateTime.utc(2026, 12, 8, 10, 30),
        visitesEnAttente: 2,
      );
      expect(corps['idAppareil'], 'abcdef0123456789');
      expect(corps['buildApp'], 3);
      expect(corps['derniereSynchroAt'], '2026-12-08T10:30:00.000Z');
      expect(corps['visitesEnAttente'], 2);
      expect(corps['commandesEnAttente'], 0);
      expect(corps.containsKey('modele'), isFalse);
      expect(corps.containsKey('derniereErreur'), isFalse);
    },
  );

  test("l'erreur est tronquée à 500 caractères", () {
    final corps = corpsEtatAppareil(
      idAppareil: 'abcdef0123456789',
      versionApp: '1.0.0',
      derniereErreur: 'x' * 800,
    );
    expect((corps['derniereErreur']! as String).length, 500);
  });
}
