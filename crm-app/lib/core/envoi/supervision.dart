import 'dart:async';
import 'dart:math' as math;

import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';

import '../auth/session.dart';
import '../db/app_database.dart';
import '../db/base_provider.dart';
import '../db/envois_base.dart';
import '../sync/catalogue_provider.dart';
import 'envoi_provider.dart';

/// Clé de métadonnée de l'identifiant stable de ce téléphone (généré une fois, jamais lié à l'IMEI ni au compte).
const cleIdAppareil = 'id_appareil';

/// Délai minimal entre deux envois de l'état au CRM : l'information sert à la supervision, pas au temps réel.
const intervalleSupervision = Duration(minutes: 10);

/// Identifiant aléatoire de 32 caractères hexadécimaux.
String genererIdAppareil([math.Random? alea]) {
  final r = alea ?? math.Random.secure();
  return List.generate(
    16,
    (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
}

/// Corps de `POST /mobile/etat` (voir `crm-api/src/mobile`). Les compteurs ne portent que sur l'utilisateur connecté.
Map<String, Object?> corpsEtatAppareil({
  required String idAppareil,
  required String versionApp,
  int? buildApp,
  String? modele,
  String? systeme,
  DateTime? derniereSynchro,
  int visitesEnAttente = 0,
  int commandesEnAttente = 0,
  String? derniereErreur,
}) => {
  'idAppareil': idAppareil,
  'versionApp': versionApp,
  'buildApp': ?buildApp,
  'modele': ?modele,
  'systeme': ?systeme,
  if (derniereSynchro != null)
    'derniereSynchroAt': derniereSynchro.toUtc().toIso8601String(),
  'visitesEnAttente': visitesEnAttente,
  'commandesEnAttente': commandesEnAttente,
  if (derniereErreur != null && derniereErreur.isNotEmpty)
    'derniereErreur': derniereErreur.length > 500
        ? derniereErreur.substring(0, 500)
        : derniereErreur,
};

/// Remonte au CRM l'état de ce téléphone (modèle, version de l'application, dernière synchro, éléments en attente) pour
/// la supervision de la console d'administration. Au démarrage, à la reprise de l'application et à chaque changement de
/// la file d'envoi, au plus une fois toutes les [intervalleSupervision] ; une erreur n'a jamais d'effet visible.
class SupervisionNotifier extends Notifier<void> {
  DateTime? _dernierEnvoi;
  bool _enCours = false;

  @override
  void build() {
    final utilisateur = ref.watch(sessionProvider)?.id;
    if (utilisateur == null) return;
    final reprise = _Reprise(() => unawaited(envoyer()));
    try {
      WidgetsBinding.instance.addObserver(reprise);
      ref.onDispose(() => WidgetsBinding.instance.removeObserver(reprise));
    } catch (_) {
      // Sans moteur Flutter (tests de logique) : pas de reprise automatique.
    }
    ref.listen(envoiProvider, (avant, apres) {
      if (avant?.enErreur != apres.enErreur) unawaited(envoyer());
    });
    Future.microtask(envoyer);
  }

  AppDatabase? get _base {
    try {
      return ref.read(baseLocaleProvider);
    } catch (_) {
      return null;
    }
  }

  Future<void> envoyer() async {
    final base = _base;
    final utilisateur = ref.read(sessionProvider)?.id;
    if (base == null || utilisateur == null || _enCours) return;
    final maintenant = DateTime.now();
    final dernier = _dernierEnvoi;
    if (dernier != null &&
        maintenant.difference(dernier) < intervalleSupervision) {
      return;
    }
    _enCours = true;
    try {
      var id = await base.meta(cleIdAppareil);
      if (id == null || id.length < 8) {
        id = genererIdAppareil();
        await base.ecrireMeta(cleIdAppareil, id);
      }
      final paquet = await PackageInfo.fromPlatform();
      String? modele;
      String? systeme;
      try {
        final infos = await DeviceInfoPlugin().androidInfo;
        modele = '${infos.manufacturer} ${infos.model}'.trim();
        systeme = 'Android ${infos.version.release}';
      } catch (_) {
        // Plateforme sans infos Android : modèle et système restent absents.
      }
      final lignes = await base.envoisDe(utilisateur);
      bool enAttente(EnvoiLocal e) =>
          e.etat == EtatEnvoi.aEnvoyer || e.etat == EtatEnvoi.enCours;
      final erreurs = lignes.where((e) => e.etat == EtatEnvoi.erreur);
      final maj = await base.meta(AppDatabase.cleClientsMajLe);
      await ref
          .read(apiEcritureProvider)
          .envoyer(
            'POST',
            '/mobile/etat',
            corps: corpsEtatAppareil(
              idAppareil: id,
              versionApp: paquet.version,
              buildApp: int.tryParse(paquet.buildNumber),
              modele: modele,
              systeme: systeme,
              derniereSynchro: maj == null ? null : DateTime.tryParse(maj),
              visitesEnAttente: lignes
                  .where((e) => e.type == TypeEnvoi.visite && enAttente(e))
                  .length,
              commandesEnAttente: lignes
                  .where((e) => e.type == TypeEnvoi.commande && enAttente(e))
                  .length,
              derniereErreur: erreurs.isEmpty
                  ? null
                  : erreurs.first.derniereErreur,
            ),
          );
      _dernierEnvoi = maintenant;
    } catch (_) {
      // Supervision facultative : réseau coupé, API ancienne (404) ou plugin absent n'empêchent rien.
    } finally {
      _enCours = false;
    }
  }
}

class _Reprise with WidgetsBindingObserver {
  _Reprise(this._surReprise);

  final void Function() _surReprise;

  @override
  void didChangeAppLifecycleState(AppLifecycleState etat) {
    if (etat == AppLifecycleState.resumed) _surReprise();
  }
}

final supervisionProvider = NotifierProvider<SupervisionNotifier, void>(
  SupervisionNotifier.new,
);
