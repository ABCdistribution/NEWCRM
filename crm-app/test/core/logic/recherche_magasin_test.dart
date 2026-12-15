import 'package:crm_app/core/logic/logic.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:flutter_test/flutter_test.dart';

Magasin magasin({
  String nom = 'E.Leclerc – Île-de-France',
  String code = 'C12345',
  String adresse = '12 rue Hoche, 78000 Versailles',
}) {
  return Magasin(
    id: 'x',
    nom: nom,
    code: code,
    statut: 'Client actif',
    classe: 'A',
    adresse: adresse,
    ca: '',
    evo: '',
    cde: '',
    cdeDate: '',
    visites: 0,
    objectif: 0,
  );
}

void main() {
  test('normaliserRecherche : minuscules et sans accents', () {
    expect(normaliserRecherche('Île – ÉLÉCLERC'), 'ile – eleclerc');
  });

  test('recherche vide : tout correspond', () {
    expect(magasinCorrespond(magasin(), ''), isTrue);
    expect(magasinCorrespond(magasin(), '   '), isTrue);
  });

  test('retrouve par nom (sans accents), code et adresse', () {
    final m = magasin();
    expect(magasinCorrespond(m, 'ile de france'), isTrue);
    expect(magasinCorrespond(m, 'c12345'), isTrue);
    expect(magasinCorrespond(m, '78000'), isTrue);
    expect(magasinCorrespond(m, 'hoche'), isTrue);
  });

  test('tous les mots doivent figurer, dans n\'importe quel ordre', () {
    final m = magasin();
    expect(magasinCorrespond(m, 'versailles leclerc'), isTrue);
    expect(magasinCorrespond(m, 'leclerc lyon'), isFalse);
  });
}
