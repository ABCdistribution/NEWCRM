import 'package:crm_app/core/logic/logic.dart';
import 'package:flutter_test/flutter_test.dart';

/// « il y a 3 semaines » : durée écoulée en langage courant.
void main() {
  test('aujourd’hui et hier', () {
    expect(libelleIlYA(0), "aujourd'hui");
    expect(libelleIlYA(-2), "aujourd'hui");
    expect(libelleIlYA(1), 'hier');
  });

  test('moins d’une semaine : en jours', () {
    expect(libelleIlYA(2), 'il y a 2 jours');
    expect(libelleIlYA(6), 'il y a 6 jours');
  });

  test('moins d’un mois : en semaines, avec le pluriel', () {
    expect(libelleIlYA(7), 'il y a 1 semaine');
    expect(libelleIlYA(13), 'il y a 1 semaine');
    expect(libelleIlYA(14), 'il y a 2 semaines');
    expect(libelleIlYA(21), 'il y a 3 semaines');
    expect(libelleIlYA(29), 'il y a 4 semaines');
  });

  test('moins d’un an : en mois (le mois ne prend pas de s)', () {
    expect(libelleIlYA(30), 'il y a 1 mois');
    expect(libelleIlYA(59), 'il y a 1 mois');
    expect(libelleIlYA(60), 'il y a 2 mois');
    expect(libelleIlYA(364), 'il y a 12 mois');
  });

  test('un an et plus : en années', () {
    expect(libelleIlYA(365), 'il y a 1 an');
    expect(libelleIlYA(800), 'il y a 2 ans');
  });
}
