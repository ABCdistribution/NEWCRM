import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'app.dart';
import 'core/auth/session.dart';
import 'core/db/base_provider.dart';
import 'core/db/cle_base.dart';
import 'core/db/envois_base.dart';
import 'core/db/ouverture_base.dart';
import 'core/journal/journal_mobile.dart';
import 'core/state/state.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initializeDateFormatting('fr_FR');
  await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  // L'écran ne se met pas en veille tant que l'appli est au premier plan (relâché de lui-même en arrière-plan).
  try {
    await WakelockPlus.enable();
  } catch (_) {
    // Confort : jamais bloquant.
  }
  final base = await ouvrirBaseLocale();
  // Les photos restées sans visite (abandonnée ou expirée) sont effacées ; celles d'une visite en cours enregistrée sont
  // gardées avec elle.
  await base.purgerPhotosOrphelines();
  // Session enregistrée : relue sans réseau, l'utilisateur retrouve directement son application.
  final utilisateur = await const StockageSession(
    StockageSecretSysteme(),
  ).lire();
  // Plantages : notés dans le journal de suivi (remonté au CRM), sans changer ce que voit l'utilisateur.
  JournalMobile.configurer(base: base, utilisateur: utilisateur?.id);
  final erreurFlutter = FlutterError.onError;
  FlutterError.onError = (details) {
    JournalMobile.noterPlantage(
      details.exception,
      details.stack,
      niveau: NiveauJournal.erreur,
      type: 'interface',
    );
    if (erreurFlutter != null) {
      erreurFlutter(details);
    } else {
      FlutterError.presentError(details);
    }
  };
  PlatformDispatcher.instance.onError = (erreur, pile) {
    JournalMobile.noterPlantage(erreur, pile);
    return false; // l'erreur reste signalée comme avant
  };
  runApp(
    ProviderScope(
      overrides: [
        baseLocaleProvider.overrideWithValue(base),
        sessionProvider.overrideWith(() => SessionNotifier(utilisateur)),
        roleProvider.overrideWith(() => RoleNotifier(utilisateur?.role)),
      ],
      child: const CrmApp(),
    ),
  );
}
