import 'package:crm_app/core/api/api_client.dart';
import 'package:crm_app/core/api/erreur_api.dart';
import 'package:crm_app/core/auth/session.dart';
import 'package:crm_app/core/auth/utilisateur.dart';
import 'package:crm_app/core/data/detail_prospect.dart';
import 'package:crm_app/core/data/prospects_serveur.dart';
import 'package:crm_app/core/logic/logic.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/sync/catalogue_provider.dart';
import 'package:crm_app/core/sync/detail_prospect_provider.dart';
import 'package:crm_app/core/sync/domaines_provider.dart';
import 'package:crm_app/core/sync/photos_visite_provider.dart';
import 'package:crm_app/features/prospects/fiche_prospect_screen.dart';
import 'package:crm_app/features/prospects/logic/signature_prospect.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';
import '../../support/faux_ecriture.dart';

const _id = '22222222-2222-4222-8222-222222222222';
const _anne = '33333333-3333-4333-8333-333333333333';
const _luc = '44444444-4444-4444-8444-444444444444';

class _Lecture implements ApiLecture {
  _Lecture({this.commerciaux, this.pieces = const [], this.panne});

  List<Object?>? commerciaux;
  List<Object?> pieces;
  ErreurApi? panne;

  @override
  Future<Object?> get(String chemin, {Map<String, String>? query}) async {
    if (panne != null) throw panne!;
    if (chemin == '/prospects/commerciaux-assignables') return commerciaux;
    if (chemin == '/prospects/$_id/pieces-jointes') return pieces;
    return null;
  }
}

class _Fichiers implements ApiFichiers {
  final List<Map<String, Object?>> envois = [];
  ErreurApi? panne;

  @override
  Future<Object?> televerser(
    String chemin, {
    required String champ,
    required String nomFichier,
    required String typeMime,
    required List<int> octets,
    Map<String, String> champs = const {},
  }) async {
    if (panne != null) throw panne!;
    envois.add({'chemin': chemin, 'champ': champ, 'mime': typeMime, ...champs});
    return {'id': 'pj'};
  }
}

class _Camera implements CaptureurPhoto {
  @override
  Future<List<int>?> prendre() async => [0xFF, 0xD8, 0xFF, 1, 2];
  @override
  Future<List<int>?> retrouverPerdue() async => null;
}

Map<String, Object?> _c(String id, String nom, [String? repr]) => {
  'id': id,
  'displayName': nom,
  'idRepr': repr,
};

void main() {
  group('logique pure', () {
    test('commerciaux : lecture, tri, entrées illisibles ignorées', () {
      final l = commerciauxDepuisJson([
        _c(_luc, 'Luc B.', '12'),
        _c(_anne, 'anne A.'),
        {'id': 3, 'displayName': 'x'},
        'bizarre',
      ]);
      expect(l.map((c) => c.nom), ['anne A.', 'Luc B.']);
      expect(l.last.idRepr, '12');
      expect(l.first.idRepr, isNull);
      expect(commerciauxDepuisJson(null), isEmpty);
    });

    test('photo déjà jointe : une image suffit', () {
      expect(contientPhotoJointe([]), isFalse);
      expect(
        contientPhotoJointe([
          {'mime': 'application/pdf'},
        ]),
        isFalse,
      );
      expect(
        contientPhotoJointe([
          {'mime': 'image/jpeg'},
        ]),
        isTrue,
      );
      expect(contientPhotoJointe(null), isFalse);
    });

    test('validation : photo, puis liste vide, puis commercial', () {
      expect(
        validerSignature(
          photoContrat: false,
          commercialId: _anne,
          nbCommerciaux: 2,
        ),
        'Ajoutez la photo du contrat signé.',
      );
      expect(
        validerSignature(
          photoContrat: true,
          commercialId: null,
          nbCommerciaux: 0,
        ),
        contains("Aucun commercial n'est disponible"),
      );
      expect(
        validerSignature(
          photoContrat: true,
          commercialId: null,
          nbCommerciaux: 2,
        ),
        'Choisissez le commercial rattaché au client.',
      );
      expect(
        validerSignature(
          photoContrat: true,
          commercialId: _anne,
          nbCommerciaux: 2,
        ),
        isNull,
      );
    });

    test('corps et résultat de la conversion', () {
      expect(corpsConversion(_anne), {'commercialId': _anne});
      final r = resultatConversionDepuisJson({
        'clientId': 'c1',
        'dejaConverti': true,
      });
      expect(r.clientId, 'c1');
      expect(r.dejaConverti, isTrue);
      expect(resultatConversionDepuisJson(null).dejaConverti, isFalse);
    });

    test(
      'erreurs : message de l\'API gardé, réseau explicite, repli par statut',
      () {
        expect(
          messageErreurSignature(
            ErreurApi.depuisReponse(
              400,
              '{"message":"Ajoutez la photo du contrat signé avant de passer le prospect en gagné"}',
            ),
          ),
          'Ajoutez la photo du contrat signé avant de passer le prospect en gagné',
        );
        expect(
          messageErreurSignature(
            ErreurApi.depuisReponse(
              403,
              '{"message":"Ce commercial n\'appartient pas à votre périmètre"}',
            ),
          ),
          "Ce commercial n'appartient pas à votre périmètre",
        );
        expect(
          messageErreurSignature(const ErreurApi(TypeErreurApi.reseau)),
          contains("la signature n'a pas été enregistrée"),
        );
        expect(
          messageErreurSignature(
            const ErreurApi(TypeErreurApi.inattendue, statut: 404),
          ),
          'Prospect ou commercial introuvable dans votre périmètre.',
        );
        expect(
          messageErreurSignature(
            const ErreurApi(TypeErreurApi.inattendue, statut: 400),
          ),
          contains('Signature refusée'),
        );
      },
    );
  });

  group('feuille « Signer le prospect »', () {
    late FauxEcriture ecriture;
    late _Fichiers fichiers;
    late ProspectsSynchroFaux prospects;
    late ClientsSynchroFaux clients;

    Future<void> monter(WidgetTester tester, _Lecture lecture) async {
      DemoTemps.reel = true;
      definirProspectsServeur(const [
        Prospect(
          id: _id,
          nom: 'Super Proxi',
          raison: 'DUPONT SAS',
          classe: 'B',
          cp: '34400 Lunel',
          statut: StatutProspect.negociation,
          pot: 120,
          proba: 60,
          timeline: [],
        ),
      ]);
      addTearDown(() {
        DemoTemps.reel = false;
        definirProspectsServeur(null);
      });
      ecriture = FauxEcriture()
        ..reponse = {'clientId': 'c1', 'dejaConverti': false};
      fichiers = _Fichiers();
      prospects = ProspectsSynchroFaux();
      clients = ClientsSynchroFaux();
      await pumpEcran(
        tester,
        const FicheProspectScreen(prospectId: _id),
        role: Role.cs,
        overrides: [
          sessionProvider.overrideWith(
            () => SessionNotifier(
              const Utilisateur(
                id: 'moi',
                identifiant: 'x',
                nomAffiche: 'Nadia H.',
                email: null,
                roleApi: 'CHEF_SECTEUR',
              ),
            ),
          ),
          apiClientProvider.overrideWithValue(lecture),
          apiEcritureProvider.overrideWithValue(ecriture),
          apiFichiersProvider.overrideWithValue(fichiers),
          captureurPhotoProvider.overrideWithValue(_Camera()),
          prospectsSynchroProvider.overrideWith(() => prospects),
          clientsProvider.overrideWith(() => clients),
          detailProspectProvider.overrideWith(
            (ref, id) => Stream.value(const DetailProspect(timeline: [])),
          ),
        ],
      );
      await tester.tap(find.text('Passer en client'));
      await tester.pumpAndSettle();
    }

    testWidgets('sans photo : refus local, rien envoyé', (tester) async {
      await monter(tester, _Lecture(commerciaux: [_c(_anne, 'Anne A.', '7')]));
      expect(find.text('Signer le prospect'), findsOneWidget);
      await tester.tap(find.text('Passer en gagné'));
      await tester.pumpAndSettle();
      expect(find.text('Ajoutez la photo du contrat signé.'), findsOneWidget);
      expect(ecriture.appels, isEmpty);
    });

    testWidgets('photo prise puis commercial choisi : envoi et conversion', (
      tester,
    ) async {
      await monter(
        tester,
        _Lecture(
          commerciaux: [_c(_anne, 'Anne A.', '7'), _c(_luc, 'Luc B.', '9')],
        ),
      );
      await tester.tap(find.text('📷 Prendre la photo'));
      await tester.pumpAndSettle();
      expect(
        fichiers.envois.single['chemin'],
        '/prospects/$_id/pieces-jointes',
      );
      expect(fichiers.envois.single['mime'], 'image/jpeg');
      expect(fichiers.envois.single['idApk'], isNotEmpty);
      // Commercial non choisi : refusé.
      await tester.tap(find.text('Passer en gagné'));
      await tester.pumpAndSettle();
      expect(
        find.text('Choisissez le commercial rattaché au client.'),
        findsOneWidget,
      );
      expect(ecriture.appels, isEmpty);
      await tester.tap(find.textContaining('Luc B.'));
      await tester.pump();
      await tester.tap(find.text('Passer en gagné'));
      await tester.pumpAndSettle();
      expect(ecriture.appels.single.chemin, '/prospects/$_id/convert');
      expect(ecriture.corps(0), {'commercialId': _luc});
      expect(prospects.rafraichis, 1);
      expect(clients.rafraichis, 1);
      expect(find.text('Signer le prospect'), findsNothing);
      expect(
        find.text(
          'Signature enregistrée : le prospect est maintenant un client.',
        ),
        findsOneWidget,
      );
      await tester.pump(const Duration(seconds: 3));
    });

    testWidgets('photo déjà jointe réutilisée, déjà converti signalé', (
      tester,
    ) async {
      await monter(
        tester,
        _Lecture(
          commerciaux: [_c(_anne, 'Anne A.', '7')],
          pieces: [
            {'mime': 'image/png'},
          ],
        ),
      );
      ecriture.reponse = {'clientId': 'c1', 'dejaConverti': true};
      expect(
        find.text('✓ Photo du contrat jointe à la fiche.'),
        findsOneWidget,
      );
      // Un seul commercial : présélectionné.
      await tester.tap(find.text('Passer en gagné'));
      await tester.pumpAndSettle();
      expect(fichiers.envois, isEmpty);
      expect(ecriture.corps(0), {'commercialId': _anne});
      expect(find.text('Ce prospect était déjà un client.'), findsOneWidget);
      await tester.pump(const Duration(seconds: 3));
    });

    testWidgets('liste de commerciaux vide : message clair, pas de signature', (
      tester,
    ) async {
      await monter(
        tester,
        _Lecture(
          commerciaux: const [],
          pieces: [
            {'mime': 'image/jpeg'},
          ],
        ),
      );
      expect(
        find.textContaining("Aucun commercial n'est disponible"),
        findsWidgets,
      );
      await tester.tap(find.text('Passer en gagné'));
      await tester.pumpAndSettle();
      expect(ecriture.appels, isEmpty);
    });

    testWidgets('refus de l\'API : message en français, feuille ouverte', (
      tester,
    ) async {
      await monter(
        tester,
        _Lecture(
          commerciaux: [_c(_anne, 'Anne A.')],
          pieces: [
            {'mime': 'image/jpeg'},
          ],
        ),
      );
      ecriture.pannes.add(
        ErreurApi.depuisReponse(
          400,
          '{"message":"Ce commercial n\'a pas de code représentant"}',
        ),
      );
      await tester.tap(find.text('Passer en gagné'));
      await tester.pumpAndSettle();
      expect(
        find.text("Ce commercial n'a pas de code représentant"),
        findsOneWidget,
      );
      expect(find.text('Signer le prospect'), findsOneWidget);
      expect(prospects.rafraichis, 0);
    });

    testWidgets(
      'hors ligne au chargement : message honnête, aucune signature',
      (tester) async {
        await monter(
          tester,
          _Lecture(panne: const ErreurApi(TypeErreurApi.reseau)),
        );
        expect(
          find.textContaining("la signature n'a pas été enregistrée"),
          findsOneWidget,
        );
        expect(find.text('Passer en gagné'), findsNothing);
        expect(find.text('Réessayer'), findsOneWidget);
        expect(ecriture.appels, isEmpty);
      },
    );

    testWidgets('hors ligne à la signature : pas de file, message clair', (
      tester,
    ) async {
      await monter(
        tester,
        _Lecture(
          commerciaux: [_c(_anne, 'Anne A.')],
          pieces: [
            {'mime': 'image/jpeg'},
          ],
        ),
      );
      ecriture.pannes.add(const ErreurApi(TypeErreurApi.reseau));
      await tester.tap(find.text('Passer en gagné'));
      await tester.pumpAndSettle();
      expect(
        find.textContaining("la signature n'a pas été enregistrée"),
        findsOneWidget,
      );
      expect(find.text('Signer le prospect'), findsOneWidget);
      expect(clients.rafraichis, 0);
    });
  });
}
