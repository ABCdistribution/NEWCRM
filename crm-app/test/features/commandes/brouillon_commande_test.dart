import 'dart:io';

import 'package:crm_app/core/auth/session.dart';
import 'package:crm_app/core/auth/utilisateur.dart';
import 'package:crm_app/core/db/app_database.dart';
import 'package:crm_app/core/db/base_provider.dart';
import 'package:crm_app/core/db/ouverture_base.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:crm_app/features/commandes/state/brouillon_commande.dart';
import 'package:crm_app/features/commandes/state/commande_en_cours.dart';
import 'package:crm_app/features/commandes/state/commande_provider.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

const _cle = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

void main() {
  group('JSON de la commande en cours', () {
    test('aller-retour : client, lignes, remplacement, consigne, note', () {
      const c = CommandeEnCours(
        magasinId: 'm1',
        lignes: [
          LigneCommande('a1', 6),
          LigneCommande('a2', 12, remplace: 'a9'),
        ],
        note: 'Prévenir le chef de rayon',
        pas: true,
        dateMin: '2027-01-05',
        motifPas: 'Autre',
        motifAutre: 'Inventaire',
        depuisVisite: 'v1',
        idApk: 'CMD123',
      );
      final r = brouillonCommandeDepuisJson(brouillonCommandeVersJson(c))!;
      expect(r.magasinId, 'm1');
      expect(r.lignes.map((l) => (l.produitId, l.qty, l.remplace)), [
        ('a1', 6, null),
        ('a2', 12, 'a9'),
      ]);
      expect(r.note, 'Prévenir le chef de rayon');
      expect(r.pas, isTrue);
      expect(r.dateMin, '2027-01-05');
      expect(r.motifAutre, 'Inventaire');
      expect(r.depuisVisite, 'v1');
      expect(r.idApk, 'CMD123');
    });

    test('un JSON illisible ou sans client ni ligne est ignoré', () {
      expect(brouillonCommandeDepuisJson(null), isNull);
      expect(brouillonCommandeDepuisJson('x'), isNull);
      expect(brouillonCommandeDepuisJson({'magasinId': 'm1'}), isNull);
      expect(
        brouillonCommandeDepuisJson({
          'magasinId': 'm1',
          'lignes': [
            {'p': 'a1', 'q': 0},
            {'p': 3, 'q': 2},
          ],
        }),
        isNull,
      );
      expect(
        brouillonCommandeDepuisJson({
          'lignes': [
            {'p': 'a1', 'q': 2},
          ],
        }),
        isNull,
      );
    });

    test('à garder : un client, une ligne, pas déjà au CRM', () {
      expect(brouillonCommandeAGarder(null), isFalse);
      expect(brouillonCommandeAGarder(const CommandeEnCours()), isFalse);
      expect(
        brouillonCommandeAGarder(const CommandeEnCours(magasinId: 'm1')),
        isFalse,
      );
      expect(
        brouillonCommandeAGarder(
          const CommandeEnCours(
            magasinId: 'm1',
            lignes: [LigneCommande('a1', 6)],
          ),
        ),
        isTrue,
      );
    });
  });

  group('sauvegarde dans la base locale', () {
    late Directory dossier;
    late AppDatabase base;

    setUp(() async {
      dossier = Directory.systemTemp.createTempSync('crm_brouillon_cmd_');
      base = await ouvrirBaseChiffree(
        fichier: File('${dossier.path}/crm.db'),
        cleHex: _cle,
      );
    });

    tearDown(() async {
      await base.close();
      dossier.deleteSync(recursive: true);
    });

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

    Future<void> attendre() =>
        Future<void>.delayed(const Duration(milliseconds: 150));

    test('la commande en cours est retrouvée après un redémarrage', () async {
      final a = lancement();
      final n = a.read(commandeEnCoursProvider.notifier);
      n.demarrer(magasinId: 'm1');
      n.ajouter('a1');
      await attendre();

      final b = lancement();
      final retrouvee = await b.read(brouillonCommandeProvider.future);
      expect(retrouvee, isNotNull);
      expect(retrouvee!.magasinId, 'm1');
      expect(retrouvee.lignes.single.produitId, 'a1');
      // Elle n'est pas remise d'office dans la saisie : l'utilisateur choisit de la reprendre.
      expect(b.read(commandeEnCoursProvider), isNull);

      b.read(commandeEnCoursProvider.notifier).restaurer(retrouvee);
      expect(b.read(commandeEnCoursProvider)!.lignes.single.produitId, 'a1');
    });

    test('terminée ou abandonnée, elle n\u2019est plus gardée', () async {
      final a = lancement();
      final n = a.read(commandeEnCoursProvider.notifier);
      n.demarrer(magasinId: 'm1');
      n.ajouter('a1');
      await attendre();
      n.terminer();
      await attendre();
      expect(await lancement().read(brouillonCommandeProvider.future), isNull);

      final c = lancement();
      final n2 = c.read(commandeEnCoursProvider.notifier);
      n2.demarrer(magasinId: 'm1');
      n2.ajouter('a1');
      await attendre();
      lancement().read(commandeEnCoursProvider.notifier).abandonnerBrouillon();
      await attendre();
      expect(await lancement().read(brouillonCommandeProvider.future), isNull);
    });

    test(
      'une commande vide ne laisse rien, un autre utilisateur ne la voit pas',
      () async {
        final a = lancement();
        a.read(commandeEnCoursProvider.notifier).demarrer(magasinId: 'm1');
        await attendre();
        expect(
          await lancement().read(brouillonCommandeProvider.future),
          isNull,
        );

        final n = a.read(commandeEnCoursProvider.notifier);
        n.ajouter('a1');
        await attendre();
        expect(
          await lancement(
            utilisateur: 'autre',
          ).read(brouillonCommandeProvider.future),
          isNull,
        );
        expect(
          await lancement().read(brouillonCommandeProvider.future),
          isNotNull,
        );
      },
    );
  });
}
