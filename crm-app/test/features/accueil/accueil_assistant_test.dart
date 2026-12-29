import 'package:crm_app/core/auth/session.dart';
import 'package:crm_app/core/auth/utilisateur.dart';
import 'package:crm_app/core/data/activite_serveur.dart';
import 'package:crm_app/core/data/data.dart';
import 'package:crm_app/core/data/planning_serveur.dart';
import 'package:crm_app/core/logic/logic.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/nav/nav.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:crm_app/core/ui/ui.dart';
import 'package:crm_app/features/accueil/accueil_logique.dart';
import 'package:crm_app/features/accueil/accueil_screen.dart';
import 'package:crm_app/features/accueil/widgets/choix_client_visite_sheet.dart';
import 'package:crm_app/features/visites/visite_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';
import 'aide_accueil.dart';

/// Accueil « assistant du jour » du promoteur : visites du jour,
/// nouvelle visite. Les dates de la démonstration sont figées au mercredi 4 novembre 2026.
void main() {
  Magasin client(
    String id,
    String nom, {
    bool reel = true,
    bool actif = true,
    String code = '',
    String adresse = '1 rue de Paris',
  }) => Magasin(
    id: id,
    nom: nom,
    statut: 'Client actif',
    classe: 'B',
    adresse: adresse,
    ca: '—',
    evo: '',
    cde: '—',
    cdeDate: '',
    visites: 0,
    objectif: 0,
    reel: reel,
    actif: actif,
    code: code,
  );

  /// Visite envoyée chez `magasinId`, débutée le `jour`/`mois`/2026 (horodatage du début).
  Visite visite(
    String id,
    String magasinId,
    String jjmm, {
    EtatVisite etat = EtatVisite.envoyee,
    int age = 99,
  }) => Visite(
    id: id,
    num: 0,
    magasinId: magasinId,
    par: 'Moi',
    etat: etat,
    date: '—',
    age: age,
    chrono: {EtapeDph.debut: '$jjmm/2026 09h00'},
    photos: const {},
  );

  EtapePlanning ligne(
    String id,
    int jour, {
    String? ref,
    int? sem,
    bool fait = false,
    CiblePlanning cible = CiblePlanning.client,
    bool visite = true,
  }) => EtapePlanning(
    id: id,
    jour: jour,
    heure: '',
    cible: cible,
    ref: ref,
    titre: id,
    sem: sem,
    fait: fait,
    visite: visite,
  );

  group('joursDepuisDerniereVisite', () {
    test(
      'la visite la plus récente de chaque client, jours depuis le 4 nov.',
      () {
        final j = joursDepuisDerniereVisite([
          visite('a', 'm1', '14/10'),
          visite('b', 'm1', '28/10'),
          visite('c', 'm2', '03/11'),
        ]);
        expect(j, {'m1': 7, 'm2': 1});
      },
    );

    test('un brouillon n’est pas une visite faite', () {
      final j = joursDepuisDerniereVisite([
        visite('a', 'm1', '04/11', etat: EtatVisite.brouillon),
        visite('b', 'm1', '21/10'),
      ]);
      expect(j['m1'], 14);
    });

    test('sans horodatage : l’âge de la visite ; âge inconnu : ignorée', () {
      Visite sansStamp(String id, int age) => Visite(
        id: id,
        num: 0,
        magasinId: 'm1',
        par: 'Moi',
        etat: EtatVisite.envoyee,
        date: '—',
        age: age,
        chrono: const {},
        photos: const {},
      );
      expect(joursDepuisDerniereVisite([sansStamp('a', 12)]), {'m1': 12});
      expect(joursDepuisDerniereVisite([sansStamp('a', 99)]), isEmpty);
    });
  });


  group('clientsPourVisite', () {
    test(
      'recherche par nom, code ou adresse, inactifs exclus, ordre alphabétique',
      () {
        final l = [
          client(
            '1',
            'U Express – Caen',
            code: 'C100',
            adresse: '5 quai Vendeuvre',
          ),
          client('2', 'Auchan – Rouen', code: 'C200', adresse: '9 rue Verte'),
          client('3', 'Auchan – Lille', actif: false),
        ];
        expect(clientsPourVisite(l, '').map((m) => m.id), ['2', '1']);
        expect(clientsPourVisite(l, 'auchan').map((m) => m.id), ['2']);
        expect(clientsPourVisite(l, 'c100').map((m) => m.id), ['1']);
        expect(clientsPourVisite(l, 'vendeuvre').map((m) => m.id), ['1']);
        expect(clientsPourVisite(l, 'zzz'), isEmpty);
      },
    );
  });

  group('accueil en démonstration', () {



    testWidgets('« Rechercher un client » ouvre l’onglet Clients', (
      tester,
    ) async {
      await lancerApp(tester, Role.promoteur);
      await toucher(tester, find.text('Rechercher un client'));
      expect(conteneurMonte(tester).read(ongletProvider), OngletApp.clients);
    });


    testWidgets('« Nouvelle visite » : choix du client puis visite démarrée', (
      tester,
    ) async {
      await lancerApp(tester, Role.promoteur);
      await toucher(tester, find.text('Nouvelle visite'));
      expect(find.byType(ChoixClientVisiteSheet), findsOneWidget);
      // Recherche par nom : un seul client reste dans la feuille.
      await tester.enterText(find.byType(TextFormField), 'versailles');
      await tester.pumpAndSettle();
      final feuille = find.byType(ChoixClientVisiteSheet);
      final versailles = find.descendant(
        of: feuille,
        matching: find.text('Carrefour Market – Versailles'),
      );
      expect(versailles, findsOneWidget);
      expect(
        find.descendant(
          of: feuille,
          matching: find.text('U Express – Boulogne-Billancourt'),
        ),
        findsNothing,
      );
      await tester.tap(versailles);
      await tester.pumpAndSettle();
      expect(find.byType(VisiteScreen), findsOneWidget);
      final visites = conteneurMonte(tester).read(crmProvider).visites;
      expect(visites.first.magasinId, 'm1');
      expect(visites.first.etat, EtatVisite.brouillon);
    });

    testWidgets('« Nouvelle visite » : aucun client ne correspond', (
      tester,
    ) async {
      await lancerApp(tester, Role.promoteur);
      await toucher(tester, find.text('Nouvelle visite'));
      await tester.enterText(find.byType(TextFormField), 'zzzz');
      await tester.pumpAndSettle();
      expect(find.text('Aucun client trouvé'), findsOneWidget);
    });
  });

  group('accueil connecté', () {
    final utilisateur = Utilisateur(
      id: 'moi',
      identifiant: 'x',
      nomAffiche: 'Angélique MESNARD',
      email: null,
      roleApi: 'COMMERCIAL',
    );

    setUp(() {
      // Mercredi 4 novembre 2026, 10 h : le lundi de la semaine est le 2.
      DemoTemps.maintenant = () => DateTime(2026, 11, 4, 10);
      DemoTemps.reel = true;
      definirClientsServeur([
        client('r1', 'Auchan – Rouen'),
        client('r2', 'Biocoop – Caen'),
        client('r3', 'Carrefour – Lille'),
        client('r4', 'Leclerc – Nantes'),
      ]);
      definirPlanningServeur(
        PlanningServeur(
          etapes: [
            ligne('e1', 1, ref: 'r1', fait: true),
            ligne('e2', 3, ref: 'r4'),
            ligne('e3', 3, ref: 'r4', sem: 1),
            ligne('e4', 0, ref: 'r2', sem: 2),
          ],
          tournee: const [],
        ),
      );
      definirPerformanceServeur(
        const PerformanceMoi(ca: 1200, cible: 4800, visites: 2, commandes: 3),
      );
      addTearDown(() {
        DemoTemps.reel = false;
        DemoTemps.maintenant = DateTime.now;
        definirClientsServeur(null);
        definirPlanningServeur(null);
        definirPerformanceServeur(null);
      });
    });

    testWidgets('tuiles, et seules les visites du jour', (
      tester,
    ) async {
      await pumpEcran(
        tester,
        const AccueilScreen(),
        role: Role.promoteur,
        overrides: [
          sessionProvider.overrideWith(() => SessionNotifier(utilisateur)),
        ],
      );
      expect(tester.takeException(), isNull);
      expect(find.text('Visites'), findsNothing);
      expect(find.text('Objectif'), findsOneWidget);
      expect(find.text('25 %'), findsOneWidget);
      final barre = tester.widget<BarreObjectif>(find.byType(BarreObjectif));
      expect([barre.real, barre.cible], [1200, 4800]);
      // Plus de carte de la semaine ni de clients à visiter : seulement les visites du jour (aucune ce mercredi).
      expect(find.text('Mon planning'), findsNothing);
      expect(find.text('Mes clients à visiter'), findsNothing);
      expect(find.text('Ma tournée du jour'), findsOneWidget);
      expect(find.text('Aucune visite prévue aujourd’hui.'), findsOneWidget);
    });


  });
}
