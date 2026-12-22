import 'dart:io';

import 'package:crm_app/core/auth/session.dart';
import 'package:crm_app/core/auth/utilisateur.dart';
import 'package:crm_app/core/db/app_database.dart';
import 'package:crm_app/core/db/base_provider.dart';
import 'package:crm_app/core/db/envois_base.dart';
import 'package:crm_app/core/db/ouverture_base.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _cle = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

void main() {
  late Directory dossier;
  late AppDatabase base;

  setUp(() async {
    dossier = Directory.systemTemp.createTempSync('crm_brouillons_test_');
    base = await ouvrirBaseChiffree(
      fichier: File('${dossier.path}/crm.db'),
      cleHex: _cle,
    );
  });

  tearDown(() async {
    await base.close();
    dossier.deleteSync(recursive: true);
  });

  /// Un « lancement » de l'application : nouveau conteneur sur la même base, même utilisateur.
  ProviderContainer lancement({String utilisateur = 'moi'}) {
    final c = ProviderContainer(
      overrides: [
        baseLocaleProvider.overrideWithValue(base),
        roleProvider.overrideWith(() => RoleNotifier(Role.promoteur)),
        sessionProvider.overrideWith(
          () => SessionNotifier(
            Utilisateur(
              id: utilisateur,
              identifiant: 'x',
              nomAffiche: 'Jean DUPONT',
              email: null,
              roleApi: 'COMMERCIAL',
            ),
          ),
        ),
      ],
    );
    addTearDown(c.dispose);
    return c;
  }

  Future<void> attendre() => Future<void>.delayed(const Duration(milliseconds: 150));

  test('une visite en cours est retrouvée après un redémarrage', () async {
    final a = lancement();
    a.read(crmProvider);
    final n = a.read(crmProvider.notifier);
    final id = n.demarrerVisite('m1');
    n.majVisite(
      id,
      (v) => v.copyWith(
        chrono: {...v.chrono, EtapeDph.arrivee: '22/12/2026 09h10'},
        photos: {...v.photos, EtapeDph.arrivee: 1},
        reponses: {'q1': 'oui'},
        indispensables: {'a1': true, 'a2': false},
      ),
    );
    await attendre();

    final b = lancement();
    b.read(crmProvider);
    await attendre();
    final e = b.read(crmProvider);
    final v = e.visiteParId(id);
    expect(v, isNotNull);
    expect(v!.etat, EtatVisite.brouillon);
    expect(v.etapeFaite(EtapeDph.arrivee), isTrue);
    expect(v.photos[EtapeDph.arrivee], 1);
    expect(v.reponses, {'q1': 'oui'});
    expect(v.indispensables, {'a1': true, 'a2': false});
    // La numérotation repart après la visite retrouvée.
    expect(e.prochainNumVisite, greaterThan(int.parse(id.substring(1))));
    // Reprendre la visite du même magasin retombe sur la même, sans doublon.
    expect(b.read(crmProvider.notifier).demarrerVisite('m1'), id);
  });

  test('une relecture du CRM qui remet le store à zéro garde la visite', () async {
    final c = lancement();
    c.read(crmProvider);
    final id = c.read(crmProvider.notifier).demarrerVisite('m1');
    await attendre();
    c.invalidate(crmProvider); // reconstruction du store, comme après une relecture
    expect(c.read(crmProvider).visiteParId(id)?.etat, EtatVisite.brouillon);
  });

  test('une visite terminée n\'est plus gardée comme visite en cours', () async {
    final a = lancement();
    a.read(crmProvider);
    final n = a.read(crmProvider.notifier);
    final id = n.demarrerVisite('m1');
    await attendre();
    expect(await base.enregistrements(domaineBrouillonsDe('moi')), hasLength(1));
    n.majVisite(id, (v) => v.copyWith(etat: EtatVisite.terminee));
    await attendre();
    expect(await base.enregistrements(domaineBrouillonsDe('moi')), isEmpty);

    final b = lancement();
    b.read(crmProvider);
    await attendre();
    expect(b.read(crmProvider).visiteParId(id)?.etat, isNot(EtatVisite.brouillon));
  });

  test('les visites en cours sont propres à chaque utilisateur', () async {
    final a = lancement();
    a.read(crmProvider);
    final id = a.read(crmProvider.notifier).demarrerVisite('m1');
    await attendre();

    final autre = lancement(utilisateur: 'collegue');
    autre.read(crmProvider);
    await attendre();
    expect(autre.read(crmProvider).visiteParId(id), isNull);
  });

  test('une visite en cours trop ancienne est abandonnée', () async {
    await base.ecrireEnregistrement(
      domaineBrouillonsDe('moi'),
      'v1',
      '{"enregistreLe":"${DateTime.now().subtract(const Duration(days: 5)).toIso8601String()}",'
          '"visite":{"id":"v1","magasinId":"m1","par":"x"}}',
    );
    final c = lancement();
    c.read(crmProvider);
    await attendre();
    expect(c.read(crmProvider).visiteParId('v1'), isNull);
    expect(await base.enregistrements(domaineBrouillonsDe('moi')), isEmpty);
  });

  test('une ligne illisible est ignorée sans erreur', () async {
    await base.ecrireEnregistrement(domaineBrouillonsDe('moi'), 'v1', 'pas du json');
    await base.ecrireEnregistrement(domaineBrouillonsDe('moi'), 'v2', '{"enregistreLe":"x"}');
    final c = lancement();
    expect(() => c.read(crmProvider), returnsNormally);
    await attendre();
    expect(c.read(crmProvider).visiteParId('v1'), isNull);
  });

  test('le nettoyage du démarrage garde les photos d\'une visite en cours', () async {
    await base.ecrireEnregistrement(
      domaineBrouillonsDe('moi'),
      'v9',
      '{"enregistreLe":"${DateTime.now().toIso8601String()}","visite":{"id":"v9","magasinId":"m1"}}',
    );
    await base.ajouterPhotoVisite('v9', 'arrivee', [1, 2, 3]);
    await base.ajouterPhotoVisite('v8', 'arrivee', [4, 5, 6]);
    await base.purgerPhotosOrphelines();
    expect(await base.photosDeVisite('v9'), hasLength(1));
    expect(await base.photosDeVisite('v8'), isEmpty);
  });
}
