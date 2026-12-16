import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:crm_app/core/theme/theme.dart';
import 'package:crm_app/core/ui/ui.dart';
import 'package:crm_app/features/clients/fiche_magasin_screen.dart';
import 'package:crm_app/features/planning/logic/logique_planning.dart';
import 'package:crm_app/features/planning/planning_screen.dart';
import 'package:crm_app/features/visites/visite_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';
import '../../support/lanceur_factice.dart';

/// « Mon planning » du promoteur : tournée du jour numérotée, avancement, raccourcis, aucune action d'ajout.
/// La démonstration se passe le mercredi 4 novembre : deux visites, la première (Carrefour – Ivry-sur-Seine) déjà faite.

EtapePlanning _ligne(
  String id,
  String heure,
  CiblePlanning cible, {
  String? ref,
  String titre = 'Ligne',
  bool fait = false,
  bool visite = true,
  int jour = 2,
}) => EtapePlanning(
  id: id,
  jour: jour,
  heure: heure,
  cible: cible,
  titre: titre,
  ref: ref,
  fait: fait,
  visite: visite,
);

ProviderContainer _conteneur(WidgetTester tester) => ProviderScope.containerOf(
  tester.element(find.byType(PlanningScreen, skipOffstage: false)),
);

Finder _ronds() => find.byWidgetPredicate(
  (w) =>
      w is Container &&
      w.decoration is BoxDecoration &&
      (w.decoration! as BoxDecoration).shape == BoxShape.circle,
);

Color? _fondTuile(WidgetTester tester, String libelle) {
  final tuile = find.ancestor(
    of: find.descendant(
      of: find.byType(SelecteurJours),
      matching: find.text(libelle),
    ),
    matching: find.byType(Container),
  );
  for (final w in tester.widgetList<Container>(tuile)) {
    final d = w.decoration;
    if (d is BoxDecoration && d.borderRadius != null) return d.color;
  }
  return null;
}

void main() {
  group('logique', () {
    test('estVisitePlanning : client et prospect, pas ADM ni libre', () {
      expect(
        estVisitePlanning(_ligne('a', '09:00', CiblePlanning.client)),
        isTrue,
      );
      expect(
        estVisitePlanning(_ligne('b', '09:00', CiblePlanning.prospect)),
        isTrue,
      );
      expect(
        estVisitePlanning(_ligne('c', '09:00', CiblePlanning.adm)),
        isFalse,
      );
      expect(
        estVisitePlanning(_ligne('d', '09:00', CiblePlanning.libre)),
        isFalse,
      );
    });

    test(
      'progressionVisites : faites sur total, lignes de service ignorées',
      () {
        final p = progressionVisites([
          _ligne('a', '09:00', CiblePlanning.client, fait: true),
          _ligne('b', '10:00', CiblePlanning.client),
          _ligne('c', '11:00', CiblePlanning.prospect),
          _ligne('d', '12:00', CiblePlanning.prospect, fait: true),
          _ligne('e', '14:00', CiblePlanning.adm, fait: true),
        ]);
        expect(p.faites, 2);
        expect(p.total, 4);
        expect(p.ratio, 0.5);
        expect(p.libelle, '2 / 4 visites');
      },
    );

    test('progressionVisites : singulier et jour sans visite', () {
      expect(
        progressionVisites([
          _ligne('a', '09:00', CiblePlanning.client),
        ]).libelle,
        '0 / 1 visite',
      );
      final vide = progressionVisites(const []);
      expect(vide.total, 0);
      expect(vide.ratio, 0);
    });

    test(
      'resumeSemaine : visites de la semaine demandée et clients distincts',
      () {
        final lignes = [
          _ligne(
            'a',
            '09:00',
            CiblePlanning.client,
            ref: 'm1',
            fait: true,
            jour: 0,
          ),
          _ligne('b', '09:00', CiblePlanning.client, ref: 'm1', jour: 3),
          _ligne('c', '09:00', CiblePlanning.client, ref: 'm2', jour: 4),
          _ligne('d', '09:00', CiblePlanning.adm, jour: 1),
          EtapePlanning(
            id: 'e',
            jour: 1,
            heure: '09:00',
            cible: CiblePlanning.client,
            titre: 'Semaine suivante',
            ref: 'm9',
            sem: 1,
          ),
        ];
        final s = resumeSemaine(lignes, sem: 0);
        expect(s.visites.faites, 1);
        expect(s.visites.total, 3);
        expect(s.clients, 2);
        expect(resumeSemaine(lignes, sem: 1).visites.total, 1);
      },
    );

    test('peutDemarrerVisite : client, visite, pas faite, jour en cours', () {
      final ok = _ligne('a', '09:00', CiblePlanning.client, ref: 'm1');
      expect(peutDemarrerVisite(ok, jourEnCours: true), isTrue);
      expect(peutDemarrerVisite(ok, jourEnCours: false), isFalse);
      expect(
        peutDemarrerVisite(
          _ligne('b', '09:00', CiblePlanning.client, ref: 'm1', fait: true),
          jourEnCours: true,
        ),
        isFalse,
      );
      expect(
        peutDemarrerVisite(
          _ligne('c', '09:00', CiblePlanning.client, ref: 'm1', visite: false),
          jourEnCours: true,
        ),
        isFalse,
      );
      expect(
        peutDemarrerVisite(
          _ligne('d', '09:00', CiblePlanning.adm),
          jourEnCours: true,
        ),
        isFalse,
      );
      expect(
        peutDemarrerVisite(
          _ligne('e', '09:00', CiblePlanning.prospect, ref: 'p1'),
          jourEnCours: true,
        ),
        isFalse,
      );
    });
  });

  group('promoteur', () {
    testWidgets('aucun bouton d’ajout, pas de bandeau explicatif', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      expect(find.byType(AppFab), findsNothing);
      expect(find.bySemanticsLabel('Ajouter un RDV'), findsNothing);
      expect(find.textContaining('Ajouter'), findsNothing);
      expect(find.textContaining('Nouveau'), findsNothing);
      expect(find.text('Planning de la semaine'), findsNothing);
      expect(find.textContaining('carte'), findsNothing);
    });

    testWidgets('tuiles de la semaine d’après le planning', (tester) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      final resume = resumeSemaine(
        _conteneur(tester).read(crmProvider).planDe('Julien M.'),
        sem: 0,
      );
      expect(find.text('Visites de la semaine'), findsOneWidget);
      expect(find.text('Clients à voir'), findsOneWidget);
      expect(resume.visites.total, greaterThan(0));
      expect(find.textContaining('/ ${resume.visites.total}'), findsWidgets);
    });

    testWidgets('tournée du jour : compteur, numéros dans l’ordre horaire', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      expect(find.text('1 / 2 visites'), findsOneWidget);
      expect(_ronds(), findsNWidgets(2));
      expect(
        find.descendant(of: _ronds().at(0), matching: find.text('1')),
        findsOneWidget,
      );
      expect(
        find.descendant(of: _ronds().at(1), matching: find.text('2')),
        findsOneWidget,
      );
      final haut = tester.getTopLeft(find.text('09:30')).dy;
      final bas = tester.getTopLeft(find.text('11:00')).dy;
      expect(haut, lessThan(bas));
      // Carte blanche, classe du client en pastille.
      expect(find.byType(PastilleClasse), findsWidgets);
    });

    testWidgets('raccourcis : itinéraire et démarrage, visite faite exclue', (
      tester,
    ) async {
      final lanceur = LanceurFactice();
      await pumpEcran(
        tester,
        const PlanningScreen(),
        role: Role.promoteur,
        overrides: [lanceurExterneProvider.overrideWithValue(lanceur)],
      );
      // Seule la visite pas encore faite (Versailles) porte les raccourcis.
      expect(find.text('Itinéraire'), findsOneWidget);
      expect(find.text('Démarrer la visite'), findsOneWidget);

      await tester.tap(find.text('Itinéraire'));
      await tester.pump();
      expect(lanceur.ouverts, hasLength(1));
      expect(lanceur.ouverts.single.toString(), contains('Versailles'));

      await tester.tap(find.text('Démarrer la visite'));
      await tester.pumpAndSettle();
      expect(find.byType(VisiteScreen), findsOneWidget);
    });

    testWidgets('un autre jour : itinéraire mais pas de démarrage', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      await tester.tap(find.text('Jeu'));
      await tester.pumpAndSettle();
      expect(find.text('Démarrer la visite'), findsNothing);
      expect(find.text('Itinéraire'), findsOneWidget);
    });

    testWidgets('ligne non client : numérotée, sans raccourci de visite', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      _conteneur(tester)
          .read(crmProvider.notifier)
          .ajouterEtape(
            _ligne('adm1', '16:00', CiblePlanning.adm, titre: 'Réunion ADM'),
            pour: 'Julien M.',
          );
      await tester.pumpAndSettle();
      expect(find.text('Réunion ADM'), findsOneWidget);
      expect(_ronds(), findsNWidgets(3));
      expect(
        find.descendant(of: _ronds().at(2), matching: find.text('3')),
        findsOneWidget,
      );
      expect(find.text('Démarrer la visite'), findsOneWidget);
      // Les lignes de service ne comptent pas dans l'avancement.
      expect(find.text('1 / 2 visites'), findsOneWidget);
    });

    testWidgets('un toucher sur la carte ouvre la fiche du client', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      await tester.tap(find.text('Carrefour – Ivry-sur-Seine'));
      await tester.pumpAndSettle();
      expect(find.byType(FicheMagasinScreen), findsOneWidget);
    });

    testWidgets('jour sélectionné en couleur pleine, jour en cours distinct', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      final acc = tester.element(find.byType(SelecteurJours)).univers.acc;
      // Mercredi est à la fois le jour en cours et le jour sélectionné.
      expect(_fondTuile(tester, 'Mer'), acc);
      await tester.tap(find.text('Jeu'));
      await tester.pumpAndSettle();
      expect(_fondTuile(tester, 'Jeu'), acc);
      final enCours = _fondTuile(tester, 'Mer')!;
      expect(enCours, isNot(acc));
      expect(enCours.a, lessThan(0.5));
      expect(_fondTuile(tester, 'Lun'), isNot(acc));
    });

    testWidgets('jour sans ligne : état vide, ni compteur ni numéro', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.promoteur);
      final c = _conteneur(tester);
      final vendredi = c
          .read(crmProvider)
          .planDe('Julien M.')
          .where((e) => e.jour == 4)
          .single;
      c
          .read(crmProvider.notifier)
          .supprimerEtape(vendredi.id, pour: 'Julien M.');
      await tester.tap(find.text('Ven'));
      await tester.pumpAndSettle();
      expect(find.text('Aucune ligne ce jour.'), findsOneWidget);
      expect(_ronds(), findsNothing);
      expect(find.textContaining(' visite'), findsNothing);
    });
  });

  group('chef de secteur', () {
    testWidgets('garde son « + » et ne voit ni tuiles ni compteur', (
      tester,
    ) async {
      await pumpEcran(tester, const PlanningScreen(), role: Role.cs);
      expect(find.byType(AppFab), findsOneWidget);
      expect(find.bySemanticsLabel('Ajouter un RDV'), findsOneWidget);
      expect(find.text('Visites de la semaine'), findsNothing);
      expect(find.textContaining(' visites'), findsNothing);
      expect(find.text('Itinéraire'), findsNothing);
    });
  });
}
