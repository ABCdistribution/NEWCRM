import 'package:crm_app/core/auth/session.dart';
import 'package:crm_app/core/auth/utilisateur.dart';
import 'package:crm_app/core/data/activite_serveur.dart';
import 'package:crm_app/core/data/data.dart';
import 'package:crm_app/core/data/planning_serveur.dart';
import 'package:crm_app/core/logic/logic.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/nav/nav.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:crm_app/core/theme/theme.dart';
import 'package:crm_app/core/ui/ui.dart';
import 'package:crm_app/features/accueil/accueil_logique.dart';
import 'package:crm_app/features/accueil/accueil_screen.dart';
import 'package:crm_app/features/accueil/widgets/choix_client_visite_sheet.dart';
import 'package:crm_app/features/planning/state/planning_state.dart';
import 'package:crm_app/features/visites/visite_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../support/app_test_support.dart';
import 'aide_accueil.dart';

/// Accueil « assistant du jour » du promoteur : visites prévues du mois, planning de la semaine, clients à visiter,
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

  CrmEtat etatAvec({
    List<Magasin> magasins = const [],
    List<EtapePlanning> planning = const [],
    List<Visite> visites = const [],
  }) => CrmEtat.initial(
    Role.promoteur,
  ).copyWith(magasins: magasins, etapes: planning, visites: visites);

  Finder tuileJour(String libelle) => find
      .ancestor(of: find.text(libelle), matching: find.byType(Container))
      .first;

  Color? fondTuile(WidgetTester tester, String libelle) =>
      (tester.widget<Container>(tuileJour(libelle)).decoration as BoxDecoration)
          .color;

  group('visitesPrevuesDuMois', () {
    // Démo : mercredi 4 nov. 2026, le lundi de la semaine est le 2 nov.
    test(
      'compte les clients et prospects du mois, semaines voisines comprises',
      () {
        final n = visitesPrevuesDuMois([
          ligne('a', 0), // lun. 2 nov.
          ligne('b', 4, fait: true), // ven. 6 nov. : une visite faite compte
          ligne('c', 0, sem: 1), // lun. 9 nov.
          ligne('d', 2, sem: 3, cible: CiblePlanning.prospect), // mer. 25 nov.
        ]);
        expect(n, 4);
      },
    );

    test('les semaines d’un autre mois ne comptent pas', () {
      final n = visitesPrevuesDuMois([
        ligne('a', 4, sem: -1), // ven. 30 oct.
        ligne('b', 0, sem: 4), // lun. 30 nov. : encore novembre
        ligne('c', 1, sem: 4), // mar. 1er déc.
        ligne('d', 0, sem: -2), // lun. 19 oct.
      ]);
      expect(n, 1);
    });

    test(
      'ni les tâches administratives, ni les lignes libres, ni les non-visites',
      () {
        final n = visitesPrevuesDuMois([
          ligne('a', 0, cible: CiblePlanning.adm),
          ligne('b', 1, cible: CiblePlanning.libre),
          ligne('c', 2, visite: false),
        ]);
        expect(n, 0);
        expect(visitesPrevuesDuMois(const []), 0);
      },
    );
  });

  group('rdvParJour', () {
    test('cinq jours, semaine courante seulement', () {
      final rdv = rdvParJour([
        ligne('a', 0),
        ligne('b', 2),
        ligne('c', 2),
        ligne('d', 4),
        ligne('e', 2, sem: 1),
      ]);
      expect(rdv, [1, 0, 2, 0, 1]);
      expect(rdvParJour(const []), [0, 0, 0, 0, 0]);
    });
  });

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

  group('clientsAVisiter', () {
    final a = client('a', 'Auchan – Rouen');
    final b = client('b', 'Biocoop – Caen');
    final c = client('c', 'Carrefour – Lille');
    final d = client('d', 'Leclerc – Nantes');

    test(
      'les plus anciennes visites d’abord, puis ceux sans visite connue',
      () {
        final e = etatAvec(
          magasins: [a, b, c, d],
          visites: [
            visite('v1', 'a', '20/10'), // 15 jours
            visite('v2', 'b', '07/10'), // 28 jours
            visite('v3', 'd', '01/11'), // 3 jours
          ],
        );
        final l = clientsAVisiter(e, max: 10);
        expect(l.map((x) => x.magasin.id), ['b', 'a', 'd', 'c']);
        expect(l.map((x) => x.jours), [28, 15, 3, null]);
        expect(clientsAVisiter(e).length, 3);
      },
    );

    test('un client déjà planifié cette semaine, à venir, est écarté', () {
      final e = etatAvec(
        magasins: [a, b, c],
        planning: [
          ligne('p1', 3, ref: 'a'), // jeudi à venir
          ligne('p2', 2, ref: 'b'), // aujourd'hui, pas fait
          ligne('p3', 0, ref: 'c'), // lundi passé : ne compte pas
        ],
      );
      expect(clientsAVisiter(e).map((x) => x.magasin.id), ['c']);
    });

    test(
      'une étape faite, ou d’une autre semaine, ne retire pas le client',
      () {
        final e = etatAvec(
          magasins: [a, b],
          planning: [
            ligne('p1', 3, ref: 'a', fait: true),
            ligne('p2', 3, ref: 'b', sem: 1),
          ],
        );
        expect(clientsAVisiter(e).map((x) => x.magasin.id), ['a', 'b']);
      },
    );

    test('ni client de démonstration, ni client inactif', () {
      final e = etatAvec(
        magasins: [
          client('x', 'Démo', reel: false),
          client('y', 'Inactif', actif: false),
          a,
        ],
      );
      expect(clientsAVisiter(e).map((x) => x.magasin.id), ['a']);
      expect(clientsAVisiter(CrmEtat.initial(Role.promoteur)), isEmpty);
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
    testWidgets(
      'carte « Mon planning » : mercredi mis en avant, compteurs par jour',
      (tester) async {
        await pumpEcran(tester, const AccueilScreen(), role: Role.promoteur);
        expect(find.text('Mon planning'), findsOneWidget);
        expect(find.text('Voir tout →'), findsOneWidget);
        final u = tester.element(find.text('Mon planning')).univers;
        final etat = conteneurMonte(tester).read(crmProvider);
        final rdv = rdvParJour(etat.planDe(etat.nomProfil));
        // Lundi 2 … vendredi 6 novembre, avec le nombre de lignes de chaque jour.
        for (var i = 0; i < 5; i++) {
          final tuile = tuileJour(joursCourts[i]);
          expect(tuile, findsOneWidget);
          expect(
            find.descendant(of: tuile, matching: find.text('${2 + i}')),
            findsOneWidget,
          );
          expect(
            find.descendant(of: tuile, matching: find.text('${rdv[i]} RDV')),
            findsOneWidget,
          );
          // Seul le jour d'aujourd'hui (mercredi) est rempli à la couleur de l'univers.
          expect(
            fondTuile(tester, joursCourts[i]),
            i == 2 ? u.acc : isNot(u.acc),
          );
        }
      },
    );

    testWidgets('un appui sur un jour ouvre l’onglet Planning sur ce jour', (
      tester,
    ) async {
      await lancerApp(tester, Role.promoteur);
      await toucher(tester, find.text('Ven'));
      expect(conteneurMonte(tester).read(ongletProvider), OngletApp.planning);
      expect(conteneurMonte(tester).read(jourPlanningProvider), 4);
      expect(conteneurMonte(tester).read(semainePlanningProvider), 0);
    });

    testWidgets('« Voir tout » ouvre l’onglet Planning', (tester) async {
      await lancerApp(tester, Role.promoteur);
      await toucher(tester, find.text('Voir tout →'));
      expect(conteneurMonte(tester).read(ongletProvider), OngletApp.planning);
    });

    testWidgets('« Rechercher un client » ouvre l’onglet Clients', (
      tester,
    ) async {
      await lancerApp(tester, Role.promoteur);
      await toucher(tester, find.text('Rechercher un client'));
      expect(conteneurMonte(tester).read(ongletProvider), OngletApp.clients);
    });

    testWidgets('démonstration : pas de carte « Mes clients à visiter »', (
      tester,
    ) async {
      await pumpEcran(tester, const AccueilScreen(), role: Role.promoteur);
      expect(find.text('Mes clients à visiter'), findsNothing);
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

    testWidgets('tuiles, planning de la semaine et clients à visiter', (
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
      // Visites du CRM sur les visites prévues du mois (4 lignes en novembre : 2 nov. à 16 nov.).
      expect(find.text('2 / 4 prévues'), findsOneWidget);
      expect(find.text('CA'), findsOneWidget);
      expect(find.text('25 %'), findsOneWidget);
      final barre = tester.widget<BarreObjectif>(find.byType(BarreObjectif));
      expect([barre.real, barre.cible], [1200, 4800]);
      // Planning : un RDV mardi, un jeudi.
      expect(find.text('1 RDV'), findsNWidgets(2));
      expect(find.text('0 RDV'), findsNWidgets(3));
      // r1 (fait mardi) et r2 n'ont aucune étape à venir cette semaine ; r4 est prévu jeudi.
      expect(find.text('Mes clients à visiter'), findsOneWidget);
      expect(find.text('Auchan – Rouen'), findsOneWidget);
      expect(find.text('Biocoop – Caen'), findsOneWidget);
      expect(find.text('Carrefour – Lille'), findsOneWidget);
      expect(find.text('Leclerc – Nantes'), findsNothing);
      expect(find.text('À planifier'), findsNWidgets(3));
      // Aucune visite synchronisée : pas de date de dernière visite inventée.
      expect(find.textContaining('Dernière visite'), findsNothing);
    });

    testWidgets('la dernière visite se lit sur les visites synchronisées', (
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
      storeMonte(tester).mutate(
        (e) => e.copyWith(
          visites: [visite('v1', 'r2', '14/10'), visite('v2', 'r1', '28/10')],
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Dernière visite : il y a 3 semaines'), findsOneWidget);
      expect(find.text('Dernière visite : il y a 1 semaine'), findsOneWidget);
      // Le plus ancien d'abord : Biocoop (3 semaines), puis Auchan, puis Carrefour sans date.
      final y = [
        for (final nom in [
          'Biocoop – Caen',
          'Auchan – Rouen',
          'Carrefour – Lille',
        ])
          tester.getTopLeft(find.text(nom)).dy,
      ];
      expect(y, orderedEquals([...y]..sort()));
    });

    testWidgets('un appui sur un client ouvre sa fiche', (tester) async {
      await pumpEcran(
        tester,
        const AccueilScreen(),
        role: Role.promoteur,
        overrides: [
          sessionProvider.overrideWith(() => SessionNotifier(utilisateur)),
        ],
      );
      await toucher(tester, find.text('Biocoop – Caen'));
      expect(routeCourante(tester), 'magasin');
    });
  });
}
