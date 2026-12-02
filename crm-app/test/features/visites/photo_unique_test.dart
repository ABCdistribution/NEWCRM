import 'dart:io';

import 'package:crm_app/core/db/app_database.dart';
import 'package:crm_app/core/db/base_provider.dart';
import 'package:crm_app/core/db/ouverture_base.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/sync/photos_visite_provider.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import 'aide_visites.dart';
import 'visite_etapes_test.dart' show fermerKilometrage, suivant, visite;

const _cle = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

/// Appareil photo factice : chaque prise dépile une réponse (octets, null = annulée, ou une erreur).
class _CaptureurFactice implements CaptureurPhoto {
  final List<Object?> prises = [];
  List<int>? perdue;

  /// Intention « photo en cours » lue dans la base pendant que l'appareil est ouvert.
  Future<({String visiteId, String etape})?> Function()? lireIntention;
  final List<({String visiteId, String etape})?> intentionsVues = [];

  @override
  Future<List<int>?> prendre() async {
    intentionsVues.add(await lireIntention?.call());
    final r = prises.removeAt(0);
    if (r is Exception) throw r;
    return r as List<int>?;
  }

  @override
  Future<List<int>?> retrouverPerdue() async {
    final r = perdue;
    perdue = null;
    return r;
  }
}

void main() {
  late Directory dossier;
  late AppDatabase base;
  late _CaptureurFactice appareil;

  /// Laisse la base (vrai temps) avancer, en faisant tourner la zone simulée du test.
  Future<void> attendreBase(WidgetTester tester, [int fois = 8]) async {
    for (var i = 0; i < fois; i++) {
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 30)),
      );
      await tester.pump();
    }
  }

  Future<List<PhotoVisiteLocale>> photosEnBase(
    WidgetTester tester,
    String id,
  ) async => (await tester.runAsync(() => base.photosDeVisite(id)))!;

  Future<String> ouvrir(
    WidgetTester tester, {
    Future<void> Function(AppDatabase base, _CaptureurFactice appareil)? avant,
  }) async {
    await tester.runAsync(() async {
      dossier = Directory.systemTemp.createTempSync('crm_photo_unique_test_');
      base = await ouvrirBaseChiffree(
        fichier: File('${dossier.path}/crm.db'),
        cleHex: _cle,
      );
    });
    addTearDown(() async {
      await tester.runAsync(() async {
        await Future<void>.delayed(const Duration(milliseconds: 100));
        await base.close();
        dossier.deleteSync(recursive: true);
      });
    });
    appareil = _CaptureurFactice()..lireIntention = () => base.photoEnCours();
    if (avant != null) await tester.runAsync(() => avant(base, appareil));
    final id = await demarrerVisiteChez(
      tester,
      Role.promoteur,
      'm1',
      overrides: [
        baseLocaleProvider.overrideWithValue(base),
        captureurPhotoProvider.overrideWithValue(appareil),
      ],
    );
    await fermerKilometrage(tester);
    return id;
  }

  Future<void> toucherPhoto(WidgetTester tester, String libelle) async {
    await tester.tap(find.text(libelle));
    await tester.pump();
    await attendreBase(tester);
    await tester.pumpAndSettle();
  }

  group('une seule photo par étape', () {
    testWidgets('prendre puis reprendre : une photo, le compteur reste à 1', (
      tester,
    ) async {
      final id = await ouvrir(tester);
      appareil.prises.addAll([
        [0xFF, 0xD8, 1],
        [0xFF, 0xD8, 2],
      ]);

      await toucherPhoto(tester, '📷 Prendre une photo');
      expect(visite(tester, id).photos[EtapeDph.arrivee], 1);
      expect(find.text('📷 Reprendre la photo'), findsOneWidget);
      expect(find.text('📷 Prendre une photo'), findsNothing);
      expect(find.text('Aucune photo pour cette étape.'), findsNothing);
      var lignes = await photosEnBase(tester, id);
      expect(lignes.single.octets, [0xFF, 0xD8, 1]);
      final premiere = lignes.single.id;

      await toucherPhoto(tester, '📷 Reprendre la photo');
      expect(visite(tester, id).photos[EtapeDph.arrivee], 1);
      lignes = await photosEnBase(tester, id);
      expect(lignes, hasLength(1));
      expect(lignes.single.octets, [0xFF, 0xD8, 2]);
      expect(lignes.single.id, isNot(premiere));
      expect(find.byType(Image), findsOneWidget);
    });

    testWidgets('prise annulée ou en échec : l\'ancienne photo est conservée', (
      tester,
    ) async {
      final id = await ouvrir(tester);
      appareil.prises.addAll([
        [0xFF, 0xD8, 1],
        null,
        Exception('caméra'),
      ]);
      await toucherPhoto(tester, '📷 Prendre une photo');

      await toucherPhoto(tester, '📷 Reprendre la photo');
      expect(visite(tester, id).photos[EtapeDph.arrivee], 1);
      expect((await photosEnBase(tester, id)).single.octets, [0xFF, 0xD8, 1]);

      await toucherPhoto(tester, '📷 Reprendre la photo');
      expect(visite(tester, id).photos[EtapeDph.arrivee], 1);
      expect((await photosEnBase(tester, id)).single.octets, [0xFF, 0xD8, 1]);
      expect(find.text('📷 Reprendre la photo'), findsOneWidget);
      await attendreToast(tester);
    });

    testWidgets('supprimer remet l\'étape à zéro et bloque « Suivant »', (
      tester,
    ) async {
      final id = await ouvrir(tester);
      appareil.prises.add([0xFF, 0xD8, 1]);
      await toucherPhoto(tester, '📷 Prendre une photo');
      expect(visite(tester, id).photos[EtapeDph.arrivee], 1);

      await tester.tap(find.text('✕'));
      await tester.pump();
      await attendreBase(tester);
      await tester.pumpAndSettle();
      expect(visite(tester, id).photos[EtapeDph.arrivee], 0);
      expect(await photosEnBase(tester, id), isEmpty);
      expect(find.text('📷 Prendre une photo'), findsOneWidget);
      expect(find.text('Aucune photo pour cette étape.'), findsOneWidget);

      await suivant(tester);
      expect(find.text("Prenez la photo d'arrivée sur site."), findsOneWidget);
      await attendreToast(tester);
    });

    testWidgets("l'étape est mémorisée pendant la prise, effacée après", (
      tester,
    ) async {
      final id = await ouvrir(tester);
      appareil.prises.addAll([
        [0xFF, 0xD8, 1],
        null,
        Exception('caméra'),
      ]);
      await toucherPhoto(tester, '📷 Prendre une photo');
      await toucherPhoto(tester, '📷 Reprendre la photo');
      await toucherPhoto(tester, '📷 Reprendre la photo');
      expect(appareil.intentionsVues, hasLength(3));
      for (final i in appareil.intentionsVues) {
        expect(i?.visiteId, id);
        expect(i?.etape, 'arrivee');
      }
      expect(await tester.runAsync(() => base.photoEnCours()), isNull);
      await attendreToast(tester);
    });

    testWidgets('photo récupérée après fermeture d’Android : elle remplace', (
      tester,
    ) async {
      final id = await ouvrir(
        tester,
        avant: (base, appareil) async {
          await base.ajouterPhotoVisite('v218093', 'arrivee', [0xFF, 0xD8, 1]);
          await base.memoriserPhotoEnCours('v218093', 'arrivee');
          appareil.perdue = [0xFF, 0xD8, 7];
        },
      );
      await attendreBase(tester);
      await tester.pumpAndSettle();

      expect(id, 'v218093');
      expect(visite(tester, id).photos[EtapeDph.arrivee], 1);
      final lignes = await photosEnBase(tester, id);
      expect(lignes, hasLength(1));
      expect(lignes.single.octets, [0xFF, 0xD8, 7]);
      expect(await tester.runAsync(() => base.photoEnCours()), isNull);
    });

    testWidgets(
      'photo récupérée : rattachée à l’étape mémorisée, pas à celle qui s’ouvre',
      (tester) async {
        final id = await ouvrir(
          tester,
          avant: (base, appareil) async {
            await base.memoriserPhotoEnCours('v218093', 'rayonArrivee');
            appareil.perdue = [0xFF, 0xD8, 5];
          },
        );
        await attendreBase(tester);
        await tester.pumpAndSettle();

        final lignes = await photosEnBase(tester, id);
        expect(lignes.map((p) => p.etape), ['rayonArrivee']);
        expect(lignes.single.octets, [0xFF, 0xD8, 5]);
        expect(visite(tester, id).photos[EtapeDph.rayonArrivee], 1);
        expect(visite(tester, id).photos[EtapeDph.arrivee], isNot(1));
        // L'écran affiche l'étape de la photo récupérée.
        // Le rayon accepte plusieurs photos : le bouton les ajoute.
        expect(find.text('📷 Ajouter une photo (1/10)'), findsOneWidget);
        expect(find.text(EtapeDph.rayonArrivee.libelle), findsWidgets);
      },
    );

    testWidgets('photo récupérée sans intention : rien rattaché, message', (
      tester,
    ) async {
      final id = await ouvrir(
        tester,
        avant: (base, appareil) async {
          appareil.perdue = [0xFF, 0xD8, 5];
        },
      );
      await attendreBase(tester);
      await tester.pump();
      expect(await photosEnBase(tester, id), isEmpty);
      expect(visite(tester, id).photos[EtapeDph.arrivee], isNot(1));
      expect(find.textContaining('non rattachée'), findsOneWidget);
      await attendreToast(tester);
    });
  });
}
