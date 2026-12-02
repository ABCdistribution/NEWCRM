import 'package:flutter/material.dart';
import 'package:crm_app/core/auth/session.dart';
import 'package:crm_app/core/auth/utilisateur.dart';
import 'package:crm_app/core/data/data.dart';
import 'package:crm_app/core/logic/logic.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:crm_app/core/ui/ui.dart';
import 'package:crm_app/features/prospects/logic/magasins_enseigne.dart';
import 'package:crm_app/features/visites/data/visites_data.dart';
import 'package:crm_app/features/visites/kits_sheet.dart';
import 'package:crm_app/features/visites/logic/visites_logique.dart';
import 'package:crm_app/features/visites/state/filtres_visites.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';

const _moi = Utilisateur(
  id: 'u-moi',
  identifiant: 'jdupont',
  nomAffiche: 'Jean DUPONT',
  email: null,
  roleApi: 'COMMERCIAL',
);

Produit _article(String id, String code, String nom, {bool kit = false}) =>
    Produit(
      id: id,
      nom: nom,
      marque: 'Marque',
      famille: 'Soin',
      code: code,
      kit: kit,
    );

Visite _visite(String debut, {int age = 0}) => Visite(
  id: 'v-$debut',
  num: 0,
  magasinId: 'm4',
  par: 'Jean D.',
  etat: EtatVisite.brouillon,
  date: '—',
  age: age,
  chrono: {EtapeDph.debut: debut},
  photos: const {},
);

void main() {
  tearDown(() {
    DemoTemps.reel = false;
    DemoTemps.maintenant = DateTime.now;
    definirCatalogueServeur(null);
  });

  group('Kits en session réelle', () {
    test(
      'seuls les articles du catalogue commençant par KIT sont proposés',
      () {
        DemoTemps.reel = true;
        definirCatalogueServeur([
          _article('a1', 'KIT123', 'Coffret été', kit: true),
          _article('a2', '900', 'Shampooing'),
          _article('a3', 'X1', 'KIT racines', kit: true),
        ]);
        expect(kitsProposes().map((k) => k.code), ['KIT123', 'X1']);
      },
    );

    test('démonstration : les kits de la maquette', () {
      expect(kitsProposes(), same(kitsDemo));
    });

    testWidgets('aucun kit en base : « Aucun kit » et aucun faux kit', (
      tester,
    ) async {
      addTearDown(() => DemoTemps.reel = false);
      definirCatalogueServeur([_article('a2', '900', 'Shampooing')]);
      await pumpEcran(
        tester,
        const Material(child: KitsSheet(visiteId: 'v1')),
        overrides: <Override>[
          sessionProvider.overrideWith(() => SessionNotifier(_moi)),
        ],
      );
      expect(find.text('Aucun kit'), findsOneWidget);
      expect(find.byType(CaseCoche), findsNothing);
      expect(find.textContaining('COSMIA'), findsNothing);
    });

    testWidgets('les vrais kits du catalogue sont listés', (tester) async {
      addTearDown(() => DemoTemps.reel = false);
      definirCatalogueServeur([
        _article('a1', 'KIT123', 'Coffret été', kit: true),
      ]);
      await pumpEcran(
        tester,
        const Material(child: KitsSheet(visiteId: 'v1')),
        overrides: <Override>[
          sessionProvider.overrideWith(() => SessionNotifier(_moi)),
        ],
      );
      expect(find.text('Aucun kit'), findsNothing);
      expect(find.byType(CaseCoche), findsOneWidget);
      expect(find.textContaining('Réf. KIT123'), findsOneWidget);
    });
  });

  group('Magasins de l’enseigne en session réelle', () {
    test('aucun magasin « À prospecter » inventé', () {
      final p = prospectsDemo.first;
      expect(
        magasinsDeLEnseigne(p, prospects: const [], clients: const []),
        isNotEmpty,
      );
      DemoTemps.reel = true;
      expect(
        magasinsDeLEnseigne(p, prospects: const [], clients: const []),
        isEmpty,
      );
    });
  });

  group('Âge des visites créées sur le téléphone', () {
    test('démonstration : 0', () {
      expect(ageDeVisite(_visite('01/11/2026 09h00')), 0);
    });

    test('session réelle : jours écoulés depuis le début de la visite', () {
      DemoTemps.reel = true;
      DemoTemps.maintenant = () => DateTime(2026, 11, 10, 15);
      expect(ageDeVisite(_visite('10/11/2026 08h00')), 0);
      expect(ageDeVisite(_visite('07/11/2026 08h00')), 3);
      expect(ageDeVisite(_visite('illisible', age: 5)), 5);
    });

    test('les filtres Jour et Semaine tiennent compte de l’âge réel', () {
      DemoTemps.reel = true;
      DemoTemps.maintenant = () => DateTime(2026, 11, 10, 15);
      final base = CrmEtat.initial(Role.promoteur);
      final etat = base.copyWith(
        visites: [
          _visite('10/11/2026 08h00'),
          _visite('06/11/2026 08h00'),
          _visite('20/10/2026 08h00'),
        ],
      );
      int nb(PeriodeVisites p) =>
          visitesFiltrees(etat, FiltresVisites(periode: p)).length;
      expect(nb(PeriodeVisites.toutes), 3);
      expect(nb(PeriodeVisites.jour), 1);
      expect(nb(PeriodeVisites.semaine), 2);
    });

    test('« pas visité depuis N jours » part de la vraie date', () {
      DemoTemps.reel = true;
      DemoTemps.maintenant = () => DateTime(2026, 11, 10, 15);
      expect(
        joursDepuisVisite(
          'm4',
          visites: [_visite('04/11/2026 08h00')],
          visitesAutres: const [],
        ),
        6,
      );
    });
  });
}
