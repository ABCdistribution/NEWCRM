import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/session.dart';
import '../db/app_database.dart';
import '../db/base_provider.dart';
import '../journal/journal_mobile.dart';
import '../models/models.dart';

/// Domaine de la base locale qui garde les visites en cours (une par ligne, par utilisateur : `<domaine>:<id>`).
const domaineBrouillonsVisite = 'brouillons_visite';

/// Passé ce délai, une visite en cours jamais terminée est considérée comme abandonnée et effacée.
const dureeVieBrouillon = Duration(days: 3);

/// Domaine des visites en cours d'un utilisateur.
String domaineBrouillonsDe(String utilisateurId) =>
    '$domaineBrouillonsVisite:$utilisateurId';

/// Visite en cours sous forme JSON (clés des étapes, pas leur rang : le fichier survit à un changement du parcours).
Map<String, dynamic> brouillonVersJson(Visite v) => {
  'id': v.id,
  'num': v.num,
  'magasinId': v.magasinId,
  'nomClient': v.nomClient,
  'classeClient': v.classeClient,
  'par': v.par,
  'parId': v.parId,
  'date': v.date,
  'age': v.age,
  'chrono': {for (final e in v.chrono.entries) e.key.cle: e.value},
  'photos': {for (final e in v.photos.entries) e.key.cle: e.value},
  'dn': v.dn,
  'kits': v.kits,
  'commandeEnRayon': v.commandeEnRayon,
  'raisonAbsenceId': v.raisonAbsenceId,
  'raisonAbsence': v.raisonAbsence,
  'reponses': v.reponses,
  'indispensables': v.indispensables,
  'libellesIndispensables': v.libellesIndispensables,
  'cmd': v.cmd == null
      ? null
      : {
          'id': v.cmd!.id,
          'ht': v.cmd!.ht,
          'liv': v.cmd!.liv,
          'idApk': v.cmd!.idApk,
        },
  'typeVisite': v.typeVisite.name,
  'propositionPemId': v.propositionPemId,
  'planningId': v.planningId,
  'articlesPem': {
    for (final e in v.articlesPem.entries)
      e.key: {'present': e.value.present, 'misEnAvant': e.value.misEnAvant},
  },
  'libellesArticlesPem': v.libellesArticlesPem,
};

Map<String, String> _textes(Object? o) => o is Map
    ? {for (final e in o.entries) '${e.key}': '${e.value}'}
    : const {};

/// Visite en cours relue du JSON ; nulle si la ligne est illisible (jamais d'exception : la ligne est alors ignorée).
Visite? brouillonDepuisJson(Object? brut) {
  try {
    if (brut is! Map) return null;
    final id = brut['id'];
    final magasinId = brut['magasinId'];
    if (id is! String || id.isEmpty || magasinId is! String) return null;
    final chrono = <EtapeDph, String>{};
    if (brut['chrono'] is Map) {
      for (final e in (brut['chrono'] as Map).entries) {
        final etape = EtapeDph.depuisCle('${e.key}');
        if (etape != null) chrono[etape] = '${e.value}';
      }
    }
    final photos = <EtapeDph, int>{};
    if (brut['photos'] is Map) {
      for (final e in (brut['photos'] as Map).entries) {
        final etape = EtapeDph.depuisCle('${e.key}');
        final n = e.value;
        if (etape != null && n is int) photos[etape] = n;
      }
    }
    final cmd = brut['cmd'];
    final articles = <String, ReleveArticlePem>{};
    if (brut['articlesPem'] is Map) {
      for (final e in (brut['articlesPem'] as Map).entries) {
        final a = e.value;
        if (a is Map) {
          articles['${e.key}'] = (
            present: a['present'] == true,
            misEnAvant: a['misEnAvant'] == true,
          );
        }
      }
    }
    return Visite(
      id: id,
      num: brut['num'] is int ? brut['num'] as int : 0,
      magasinId: magasinId,
      nomClient: '${brut['nomClient'] ?? ''}',
      classeClient: '${brut['classeClient'] ?? ''}',
      par: '${brut['par'] ?? ''}',
      parId: brut['parId'] as String?,
      etat: EtatVisite.brouillon,
      date: '${brut['date'] ?? ''}',
      age: brut['age'] is int ? brut['age'] as int : 0,
      chrono: chrono,
      photos: photos,
      dn: {
        for (final e in (brut['dn'] is Map ? brut['dn'] as Map : const {}).entries)
          '${e.key}': e.value is int ? e.value as int : 0,
      },
      kits: [
        for (final k in (brut['kits'] is List ? brut['kits'] as List : const []))
          '$k',
      ],
      commandeEnRayon: brut['commandeEnRayon'] as bool?,
      raisonAbsenceId: brut['raisonAbsenceId'] as String?,
      raisonAbsence: '${brut['raisonAbsence'] ?? ''}',
      reponses: _textes(brut['reponses']),
      indispensables: {
        for (final e in (brut['indispensables'] is Map
                ? brut['indispensables'] as Map
                : const {}).entries)
          '${e.key}': e.value == true,
      },
      libellesIndispensables: _textes(brut['libellesIndispensables']),
      cmd: cmd is Map
          ? CommandeLiee(
              id: '${cmd['id'] ?? ''}',
              ht: '${cmd['ht'] ?? ''}',
              liv: '${cmd['liv'] ?? ''}',
              idApk: cmd['idApk'] as String?,
            )
          : null,
      typeVisite: TypeVisite.depuisCode(
        brut['typeVisite'] == 'pem' ? 'PEM' : null,
      ),
      propositionPemId: brut['propositionPemId'] as String?,
      planningId: brut['planningId'] as String?,
      articlesPem: articles,
      libellesArticlesPem: _textes(brut['libellesArticlesPem']),
    );
  } catch (_) {
    return null;
  }
}

/// Garde les visites en cours dans la base locale : Android peut fermer l'application pendant la visite (autre
/// application, appareil photo), et une relecture du CRM remet le store à zéro ; sans cela, la visite serait perdue.
///
/// L'état du notifier est un compteur, augmenté une seule fois quand les visites enregistrées sont relues : le store
/// ([CrmNotifier]) se reconstruit alors avec elles. Les écritures suivantes ne le changent pas (pas de boucle).
class BrouillonsVisiteNotifier extends Notifier<int> {
  /// Dernière version connue de chaque visite en cours (identifiant → visite), relue puis tenue à jour.
  final Map<String, Visite> _connus = {};

  /// JSON de ce qui est écrit en base, pour n'écrire que ce qui change.
  final Map<String, String> _ecrits = {};

  String? _utilisateur;

  AppDatabase? get _base {
    try {
      return ref.read(baseLocaleProvider);
    } catch (_) {
      return null;
    }
  }

  @override
  int build() {
    _utilisateur = ref.watch(sessionProvider.select((u) => u?.id));
    _connus.clear();
    _ecrits.clear();
    if (_utilisateur != null) unawaited(_charger(_utilisateur!));
    return 0;
  }

  /// Visites en cours à remettre dans le store.
  List<Visite> get aRestaurer => _connus.values.toList();

  Future<void> _charger(String utilisateur) async {
    final base = _base;
    if (base == null) return;
    final domaine = domaineBrouillonsDe(utilisateur);
    final limite = DateTime.now().subtract(dureeVieBrouillon);
    final lues = <String, Visite>{};
    final json = <String, String>{};
    try {
      for (final ligne in await base.enregistrements(domaine)) {
        final enveloppe = jsonDecode(ligne);
        if (enveloppe is! Map) continue;
        final visite = brouillonDepuisJson(enveloppe['visite']);
        if (visite == null) continue;
        final le = DateTime.tryParse('${enveloppe['enregistreLe']}');
        if (le == null || le.isBefore(limite)) {
          await base.supprimerEnregistrement(domaine, visite.id);
          continue;
        }
        lues[visite.id] = visite;
        json[visite.id] = jsonEncode(brouillonVersJson(visite));
      }
    } catch (_) {
      return; // base illisible : la visite en cours reste en mémoire comme avant
    }
    if (!ref.mounted || _utilisateur != utilisateur) return;
    var nouveau = false;
    for (final e in lues.entries) {
      // Une visite déjà reprise en mémoire (démarrée pendant la lecture) garde sa version, plus récente.
      if (_connus.containsKey(e.key)) continue;
      _connus[e.key] = e.value;
      _ecrits[e.key] = json[e.key]!;
      nouveau = true;
    }
    if (nouveau) {
      JournalMobile.noter(
        NiveauJournal.info,
        'visite',
        'Visite en cours retrouvée après redémarrage',
        contexte: {'nombre': _connus.length},
        repetition: Duration.zero,
      );
      state = state + 1;
    }
  }

  /// Écrit les visites en cours de [visites] qui ont changé, et efface celles qui ne sont plus en cours (terminées :
  /// elles sont alors dans la file d'envoi). Ne touche pas aux visites absentes de la liste : le store peut être
  /// reconstruit sans elles.
  void enregistrer(List<Visite> visites) {
    final utilisateur = _utilisateur;
    if (utilisateur == null) return;
    final base = _base;
    final domaine = domaineBrouillonsDe(utilisateur);
    for (final v in visites) {
      if (v.etat != EtatVisite.brouillon) {
        if (_connus.remove(v.id) != null || _ecrits.containsKey(v.id)) {
          _ecrits.remove(v.id);
          if (base != null) {
            unawaited(_sansErreur(base.supprimerEnregistrement(domaine, v.id)));
          }
        }
        continue;
      }
      _connus[v.id] = v;
      final json = jsonEncode(brouillonVersJson(v));
      if (_ecrits[v.id] == json) continue;
      _ecrits[v.id] = json;
      if (base != null) {
        unawaited(
          _sansErreur(
            base.ecrireEnregistrement(
              domaine,
              v.id,
              jsonEncode({
                'enregistreLe': DateTime.now().toIso8601String(),
                'visite': brouillonVersJson(v),
              }),
            ),
          ),
        );
      }
    }
  }

  /// Une écriture qui échoue ne doit jamais faire échouer la saisie de la visite.
  Future<void> _sansErreur(Future<void> ecriture) async {
    try {
      await ecriture;
    } catch (_) {}
  }
}

final brouillonsVisiteProvider =
    NotifierProvider<BrouillonsVisiteNotifier, int>(
      BrouillonsVisiteNotifier.new,
    );
