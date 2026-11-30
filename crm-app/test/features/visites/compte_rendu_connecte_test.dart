import 'package:crm_app/core/auth/session.dart';
import 'package:crm_app/core/auth/utilisateur.dart';
import 'package:crm_app/core/logic/dates.dart';
import 'package:crm_app/core/models/models.dart';
import 'package:crm_app/core/state/state.dart';
import 'package:crm_app/features/visites/compte_rendu_screen.dart';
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

const _chef = Utilisateur(
  id: 'u-chef',
  identifiant: 'chef',
  nomAffiche: 'Chef SECTEUR',
  email: null,
  roleApi: 'CHEF_SECTEUR',
);

const _luiMeme = "Visite validée : elle n'est plus modifiable.";
const _lectureSeule = "Lecture seule : cette visite n'est pas la vôtre.";

Visite _visiteEnvoyee({required String par, required String? parId}) => Visite(
  id: 'v-crm',
  num: 4242,
  magasinId: 'm4',
  par: par,
  parId: parId,
  etat: EtatVisite.envoyee,
  date: '4 nov. 08:30',
  age: 0,
  chrono: const {},
  photos: const {},
);

Future<void> _ouvrir(
  WidgetTester tester,
  Visite v, {
  Utilisateur user = _moi,
}) async {
  // Le notifier de session pose `DemoTemps.reel = true` : on le remet à sa valeur de démonstration.
  addTearDown(() => DemoTemps.reel = false);
  await pumpEcran(
    tester,
    CompteRenduScreen(visiteId: v.id),
    overrides: <Override>[
      sessionProvider.overrideWith(() => SessionNotifier(user)),
      visiteParIdProvider(v.id).overrideWithValue(v),
    ],
  );
}

void main() {
  group('Compte rendu avec un utilisateur connecté', () {
    testWidgets('sa propre visite (parId = son id) : visite validée', (
      tester,
    ) async {
      // Le nom de l'auteur diffère du nom du profil de démonstration promoteur : seule l'identité de la session compte.
      await _ouvrir(tester, _visiteEnvoyee(par: 'Jean D.', parId: 'u-moi'));
      await tester.ensureVisible(find.text(_luiMeme));
      expect(find.text(_luiMeme), findsOneWidget);
      expect(find.text(_lectureSeule), findsNothing);
    });

    testWidgets('promoteur : toutes ses visites sont les siennes', (
      tester,
    ) async {
      await _ouvrir(tester, _visiteEnvoyee(par: 'Jean D.', parId: null));
      await tester.ensureVisible(find.text(_luiMeme));
      expect(find.text(_luiMeme), findsOneWidget);
      expect(find.text(_lectureSeule), findsNothing);
    });

    testWidgets('encadrement, visite d\'un autre utilisateur : lecture seule', (
      tester,
    ) async {
      await _ouvrir(
        tester,
        _visiteEnvoyee(par: 'Jean D.', parId: 'u-autre'),
        user: _chef,
      );
      await tester.ensureVisible(find.text(_lectureSeule));
      expect(find.text(_lectureSeule), findsOneWidget);
      expect(find.text(_luiMeme), findsNothing);
    });
  });
}
