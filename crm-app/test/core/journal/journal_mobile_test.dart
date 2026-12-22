import 'dart:convert';
import 'dart:io';

import 'package:crm_app/core/api/erreur_api.dart';
import 'package:crm_app/core/db/app_database.dart';
import 'package:crm_app/core/db/ouverture_base.dart';
import 'package:crm_app/core/journal/journal_mobile.dart';
import 'package:flutter_test/flutter_test.dart';

const _cle = '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff';

void main() {
  late Directory dossier;
  late AppDatabase base;

  setUp(() async {
    dossier = Directory.systemTemp.createTempSync('crm_journal_test_');
    base = await ouvrirBaseChiffree(
      fichier: File('${dossier.path}/crm.db'),
      cleHex: _cle,
    );
    JournalMobile.reinitialiser();
    JournalMobile.configurer(base: base, utilisateur: 'moi');
  });

  tearDown(() async {
    JournalMobile.reinitialiser();
    await base.close();
    dossier.deleteSync(recursive: true);
  });

  Future<void> attendre() =>
      Future<void>.delayed(const Duration(milliseconds: 100));

  Future<List<Map<String, Object?>>> lignes() async => [
    for (final l in await base.enregistrements(domaineJournalDe('moi')))
      (jsonDecode(l) as Map).cast<String, Object?>(),
  ];

  group('masquage des secrets', () {
    test('jetons, en-têtes et mots de passe disparaissent', () {
      const jwt =
          'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk';
      final t = masquerSecrets(
        'Authorization: Bearer $jwt puis password=secret123 et "token": "abc.def"',
      );
      expect(t, isNot(contains('secret123')));
      expect(t, isNot(contains(jwt)));
      expect(t, isNot(contains('abc.def')));
      expect(t, contains('[masqué]'));
    });

    test('le texte est tronqué', () {
      expect(masquerSecrets('a' * 5000), hasLength(1000));
    });

    test('les paramètres de requête sont retirés de l\'adresse', () {
      expect(cheminSansDonnees('/clients?search=dupont&page=2'), '/clients');
      expect(cheminSansDonnees('/clients'), '/clients');
    });
  });

  test('l\'identifiant d\'événement est un UUID v4', () {
    final id = genererIdEvenement();
    expect(
      RegExp(
        r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
      ).hasMatch(id),
      isTrue,
      reason: id,
    );
  });

  test('un événement est gardé localement, secrets masqués', () async {
    JournalMobile.noter(
      NiveauJournal.erreur,
      'api',
      'échec avec password=abc',
      contexte: {'detail': 'token: xyz'},
    );
    await attendre();
    final l = await lignes();
    expect(l, hasLength(1));
    expect(l.single['niveau'], 'ERREUR');
    expect(l.single['message'], isNot(contains('abc')));
    expect(jsonEncode(l.single['contexte']), isNot(contains('xyz')));
  });

  test('sans utilisateur, rien n\'est gardé', () async {
    JournalMobile.configurer(base: base, utilisateur: null);
    JournalMobile.noter(NiveauJournal.erreur, 'api', 'x');
    await attendre();
    expect(await base.enregistrements(domaineJournalDe('moi')), isEmpty);
  });

  test('le même message rapproché n\'est noté qu\'une fois', () async {
    for (var i = 0; i < 5; i++) {
      JournalMobile.noter(NiveauJournal.avertissement, 'api', 'GET /x : 500');
    }
    await attendre();
    expect(await lignes(), hasLength(1));
  });

  test('un échec d\'API est noté sans paramètres ; l\'envoi du journal ne se note pas', () async {
    JournalMobile.noterEchecApi(
      'GET',
      '/clients?search=dupont',
      const ErreurApi(TypeErreurApi.serveur, statut: 500),
      120,
    );
    JournalMobile.noterEchecApi(
      'POST',
      '/mobile/journal',
      const ErreurApi(TypeErreurApi.serveur, statut: 500),
      5,
    );
    await attendre();
    final l = await lignes();
    expect(l, hasLength(1));
    expect(l.single['message'], 'GET /clients : serveur (500)');
    expect(l.single['niveau'], 'ERREUR');
  });

  test('un événement grave déclenche la remontée rapide', () async {
    var appels = 0;
    JournalMobile.surUrgence = () => appels++;
    JournalMobile.noter(NiveauJournal.info, 'cycle', 'a');
    expect(appels, 0);
    JournalMobile.noter(NiveauJournal.plantage, 'plantage', 'b');
    expect(appels, 1);
  });

  test('l\'envoi vide le journal par lots de 20, du plus ancien au plus récent', () async {
    final debut = DateTime.utc(2026, 12, 22, 8);
    for (var i = 0; i < 120; i++) {
      JournalMobile.noter(
        NiveauJournal.info,
        'cycle',
        'événement $i',
        quand: debut.add(Duration(seconds: i)),
      );
    }
    await attendre();
    final lots = <List<Map<String, Object?>>>[];
    final n = await JournalMobile.envoyer((e) async => lots.add(e));
    expect(n, 120);
    expect(lots.map((l) => l.length), [20, 20, 20, 20, 20, 20]);
    expect(lots.first.first['message'], 'événement 0');
    expect(lots.last.last['message'], 'événement 119');
    expect(await lignes(), isEmpty);
  });

  test('un envoi qui échoue garde les événements', () async {
    JournalMobile.noter(NiveauJournal.info, 'cycle', 'a');
    await attendre();
    await expectLater(
      JournalMobile.envoyer((_) async => throw const ErreurApi(TypeErreurApi.reseau)),
      throwsA(isA<ErreurApi>()),
    );
    expect(await lignes(), hasLength(1));
  });

  test('un plantage garde le début de la pile', () async {
    JournalMobile.noterPlantage(StateError('boum'), StackTrace.current);
    await attendre();
    final l = await lignes();
    expect(l.single['niveau'], 'PLANTAGE');
    expect(l.single['message'], contains('boum'));
    expect((l.single['contexte'] as Map)['pile'], isNotEmpty);
  });
}
