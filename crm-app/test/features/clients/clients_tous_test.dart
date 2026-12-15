import 'package:crm_app/features/clients/state/clients_tous.dart';
import 'package:crm_app/features/clients/state/filtres_clients.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:flutter_test/flutter_test.dart';

Magasin magasin(String id, String enseigne, String classe) => Magasin(
  id: id,
  nom: enseigne,
  statut: 'Client actif',
  classe: classe,
  adresse: '',
  ca: '',
  evo: '',
  cde: '',
  cdeDate: '',
  visites: 0,
  objectif: 0,
);

void main() {
  group('magasinDepuisJsonClient', () {
    test('client actif : nom, classe, adresse et code', () {
      final m = magasinDepuisJsonClient({
        'id': 'c1',
        'codeAs400': '012345',
        'enseigne': 'CARREFOUR MARKET',
        'ville': 'ROUEN',
        'codePostal': '76000',
        'adresse1': '1 rue X',
        'niveauClass': 'B',
        'actif': true,
      });
      expect(m, isNotNull);
      expect(m!.nom, 'Carrefour Market – Rouen');
      expect(m.classe, 'B');
      expect(m.code, '012345');
      expect(m.adresse, '1 rue X, 76000 Rouen');
      expect(m.reel, isTrue);
    });

    test('client inactif ou incomplet : ignoré', () {
      expect(
        magasinDepuisJsonClient({'id': 'c1', 'enseigne': 'X', 'actif': false}),
        isNull,
      );
      expect(magasinDepuisJsonClient({'id': 'c1'}), isNull);
      expect(magasinDepuisJsonClient('x'), isNull);
    });
  });

  test('filtrerEtTrier : classes retenues puis tri par nom', () {
    final base = [
      magasin('1', 'Zed', 'A'),
      magasin('2', 'Alpha', 'B'),
      magasin('3', 'Beta', 'A'),
    ];
    final f = FiltresClients(portee: PorteeClients.tous, classes: const {'A'});
    expect(filtrerEtTrier(base, f).map((m) => m.id), ['3', '1']);
  });
}
