import 'package:crm_app/core/data/releves_km.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('lit un relevé complet et ignore les lignes illisibles', () {
    final l = demandesReleveKmDepuisJson([
      {
        'id': '7',
        'immatriculation': 'AB-123-CD',
        'libelle': 'Peugeot 208',
        'periode': '2026-12',
        'kilometrageActuel': 160779,
        'limite': '2027-01-05 23:59:59',
      },
      {'id': '8'},
      'x',
      {'id': '9', 'immatriculation': 'ZZ-999-ZZ', 'libelle': ' '},
    ]);
    expect(l, hasLength(2));
    expect(l.first.kilometrageActuel, 160779);
    expect(l.first.limiteLisible, '05/01/2027');
    expect(l.last.libelle, isNull);
    expect(l.last.kilometrageActuel, isNull);
    expect(l.last.limiteLisible, '');
  });

  test('une réponse qui n\'est pas une liste donne une liste vide', () {
    expect(demandesReleveKmDepuisJson({'requests': []}), isEmpty);
    expect(demandesReleveKmDepuisJson(null), isEmpty);
  });
}
