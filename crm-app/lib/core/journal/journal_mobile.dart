import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;

import '../api/erreur_api.dart';
import '../db/app_database.dart';

/// Gravité d'un événement du journal (valeurs attendues par `POST /mobile/journal`).
enum NiveauJournal {
  info('INFO'),
  avertissement('AVERTISSEMENT'),
  erreur('ERREUR'),
  plantage('PLANTAGE');

  const NiveauJournal(this.code);
  final String code;

  /// Les erreurs et plantages partent vite ; le reste attend la prochaine remontée.
  bool get urgent => this == erreur || this == plantage;
}

/// Domaine de la base locale qui garde le journal d'un utilisateur (une ligne par événement).
String domaineJournalDe(String utilisateurId) => 'journal_mobile:$utilisateurId';

const _maxLocal = 500;
const _maxMessage = 1000;
const _maxLot = 20;

/// Identifiant UUID v4 d'un événement (idempotence de l'envoi).
String genererIdEvenement([math.Random? alea]) {
  final r = alea ?? math.Random.secure();
  final o = List<int>.generate(16, (_) => r.nextInt(256));
  o[6] = (o[6] & 0x0f) | 0x40;
  o[8] = (o[8] & 0x3f) | 0x80;
  final h = o.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-'
      '${h.substring(16, 20)}-${h.substring(20)}';
}

final _motifsSecrets = <RegExp, String>{
  // Jeton JWT (trois segments base64url) et en-tête Bearer.
  RegExp(r'eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}'): '[jeton]',
  RegExp(r'Bearer\s+[\w.~+/=-]+', caseSensitive: false): 'Bearer [jeton]',
  // `mot_de_passe=xxx`, `"password": "xxx"`, `token: xxx`…
  RegExp(
    r'''(password|passwd|motdepasse|mot_de_passe|token|jeton|secret|authorization)(["']?\s*[:=]\s*["']?)[^\s"',;&}]+''',
    caseSensitive: false,
  ): r'$1$2[masqué]',
};

/// Texte débarrassé des jetons et mots de passe, tronqué à [max] caractères.
String masquerSecrets(String texte, {int max = _maxMessage}) {
  var t = texte;
  for (final e in _motifsSecrets.entries) {
    t = t.replaceAllMapped(e.key, (m) {
      final modele = e.value;
      return modele.replaceAllMapped(
        RegExp(r'\$(\d)'),
        (g) => m.group(int.parse(g.group(1)!)) ?? '',
      );
    });
  }
  return t.length > max ? t.substring(0, max) : t;
}

/// Adresse sans paramètres de requête (ils peuvent porter des recherches ou des noms) et sans identifiants longs.
String cheminSansDonnees(String chemin) {
  final i = chemin.indexOf('?');
  return i < 0 ? chemin : chemin.substring(0, i);
}

/// Journal de suivi de l'application : plantages, erreurs d'API, échecs d'envoi et événements clés. Les événements sont
/// gardés dans la base locale (rien n'est perdu hors ligne) puis remontés au CRM (`POST /mobile/journal`), où
/// l'administration les consulte pour corriger les bugs. Jamais de mot de passe, de jeton ni de contenu de formulaire.
///
/// Appelable de n'importe où sans contexte : sans base ni utilisateur configurés (tests, avant connexion), rien n'est
/// écrit et rien ne plante.
class JournalMobile {
  JournalMobile._();

  static AppDatabase? _base;
  static String? _utilisateur;
  static int _ecrits = 0;
  static final Map<String, DateTime> _recents = {};

  /// Appelée (si définie) quand un événement urgent vient d'être noté : la remontée n'attend pas.
  static void Function()? surUrgence;

  /// Branche le journal sur la base locale et l'utilisateur connecté (nul : déconnecté, rien n'est gardé).
  static void configurer({AppDatabase? base, String? utilisateur}) {
    _base = base;
    _utilisateur = utilisateur;
  }

  /// Remet le journal à zéro (tests).
  static void reinitialiser() {
    _base = null;
    _utilisateur = null;
    _ecrits = 0;
    _recents.clear();
    surUrgence = null;
  }

  /// Note un événement. [repetition] : délai pendant lequel le même message n'est pas noté deux fois.
  static void noter(
    NiveauJournal niveau,
    String type,
    String message, {
    Map<String, Object?>? contexte,
    Duration repetition = const Duration(seconds: 60),
    DateTime? quand,
  }) {
    final base = _base;
    final utilisateur = _utilisateur;
    if (base == null || utilisateur == null) return;
    final maintenant = quand ?? DateTime.now();
    final cle = '$type|$message';
    final vu = _recents[cle];
    if (vu != null && maintenant.difference(vu) < repetition) return;
    if (_recents.length > 200) _recents.clear();
    _recents[cle] = maintenant;
    final id = genererIdEvenement();
    final ligne = {
      'idApk': id,
      'niveau': niveau.code,
      'type': type.length > 40 ? type.substring(0, 40) : type,
      'message': masquerSecrets(message),
      if (contexte != null && contexte.isNotEmpty)
        'contexte': jsonDecode(masquerSecrets(jsonEncode(contexte), max: 4000)),
      'survenuLe': maintenant.toUtc().toIso8601String(),
    };
    unawaited(_ecrire(base, utilisateur, id, ligne));
    if (niveau.urgent) surUrgence?.call();
  }

  static Future<void> _ecrire(
    AppDatabase base,
    String utilisateur,
    String id,
    Map<String, Object?> ligne,
  ) async {
    try {
      final domaine = domaineJournalDe(utilisateur);
      await base.ecrireEnregistrement(domaine, id, jsonEncode(ligne));
      if (++_ecrits % 50 == 0) await _elaguer(base, domaine);
    } catch (_) {
      // Le journal ne doit jamais gêner l'application.
    }
  }

  /// Garde les [_maxLocal] événements les plus récents.
  static Future<void> _elaguer(AppDatabase base, String domaine) async {
    final lignes = <({String id, DateTime le})>[];
    for (final brut in await base.enregistrements(domaine)) {
      final j = jsonDecode(brut);
      if (j is Map && j['idApk'] is String) {
        lignes.add((
          id: j['idApk'] as String,
          le: DateTime.tryParse('${j['survenuLe']}') ?? DateTime(2000),
        ));
      }
    }
    if (lignes.length <= _maxLocal) return;
    lignes.sort((a, b) => a.le.compareTo(b.le));
    for (final l in lignes.take(lignes.length - _maxLocal)) {
      await base.supprimerEnregistrement(domaine, l.id);
    }
  }

  /// Suit un appel à l'API : un échec est noté (sans paramètres de requête ni corps), la réussite ne l'est pas.
  static Future<T> suivreApi<T>(
    String methode,
    String chemin,
    Future<T> Function() appel,
  ) async {
    final duree = Stopwatch()..start();
    try {
      return await appel();
    } on ErreurApi catch (e) {
      noterEchecApi(methode, chemin, e, duree.elapsedMilliseconds);
      rethrow;
    }
  }

  /// Note l'échec d'un appel (le journal et l'état de l'appareil ne se notent pas eux-mêmes : pas de boucle).
  static void noterEchecApi(
    String methode,
    String chemin,
    ErreurApi e,
    int dureeMs,
  ) {
    final route = cheminSansDonnees(chemin);
    if (route.startsWith('/mobile/journal') || route.startsWith('/mobile/etat')) {
      return;
    }
    final niveau = switch (e.type) {
      TypeErreurApi.serveur => NiveauJournal.erreur,
      TypeErreurApi.reseau => NiveauJournal.info,
      _ => NiveauJournal.avertissement,
    };
    noter(
      niveau,
      'api',
      '$methode $route : ${e.type.name}${e.statut == null ? '' : ' (${e.statut})'}',
      contexte: {
        'statut': e.statut,
        'duree_ms': dureeMs,
        if (e.detail != null) 'detail': e.detail,
      },
      repetition: e.type == TypeErreurApi.reseau
          ? const Duration(minutes: 15)
          : const Duration(minutes: 2),
    );
  }

  /// Note une exception non rattrapée (plantage) avec le début de sa pile d'appels.
  static void noterPlantage(
    Object erreur,
    StackTrace? pile, {
    NiveauJournal niveau = NiveauJournal.plantage,
    String type = 'plantage',
  }) {
    final lignes = (pile ?? StackTrace.empty).toString().split('\n');
    noter(
      niveau,
      type,
      '${erreur.runtimeType} : $erreur',
      contexte: {'pile': lignes.take(12).join('\n')},
      repetition: const Duration(minutes: 5),
    );
  }

  /// Remonte au CRM les événements gardés, par lots de [_maxLot], du plus ancien au plus récent. [poster] envoie un
  /// lot (lève en cas d'échec : le lot reste gardé et repart à la prochaine remontée). Renvoie le nombre remonté.
  static Future<int> envoyer(
    Future<void> Function(List<Map<String, Object?>> evenements) poster,
  ) async {
    final base = _base;
    final utilisateur = _utilisateur;
    if (base == null || utilisateur == null) return 0;
    final domaine = domaineJournalDe(utilisateur);
    var total = 0;
    while (true) {
      final lignes = <Map<String, Object?>>[];
      for (final brut in await base.enregistrements(domaine)) {
        final j = jsonDecode(brut);
        if (j is Map && j['idApk'] is String) {
          lignes.add(j.cast<String, Object?>());
        }
      }
      if (lignes.isEmpty) return total;
      lignes.sort(
        (a, b) => '${a['survenuLe']}'.compareTo('${b['survenuLe']}'),
      );
      final lot = lignes.take(_maxLot).toList();
      await poster(lot);
      for (final e in lot) {
        await base.supprimerEnregistrement(domaine, e['idApk']! as String);
      }
      total += lot.length;
      if (lignes.length <= _maxLot) return total;
    }
  }
}
