import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/db/app_database.dart';
import '../../../core/db/base_provider.dart';
import '../../../core/sync/catalogue_provider.dart';

/// Photo jointe à une news (`GET /news/:id/fichier`), gardée dans la base locale pour rester visible hors ligne.
/// La taille du fichier fait partie de la clé : une photo remplacée dans le CRM est retéléchargée.
/// Null (rien à afficher) sans réseau tant qu'elle n'a jamais été téléchargée, ou si elle n'existe plus.
final photoNewsProvider = FutureProvider.autoDispose
    .family<Uint8List?, ({String id, int taille})>((ref, news) async {
      AppDatabase? base;
      try {
        base = ref.read(baseLocaleProvider);
      } catch (_) {}
      final api = ref.read(apiClientProvider);
      final cle = 'news-${news.id}-${news.taille}';
      final locale = await base?.lirePhoto(cle);
      if (locale != null && locale.octets.isNotEmpty) {
        ref.keepAlive();
        return locale.octets;
      }
      if (api is! ApiOctets) return null;
      try {
        final octets = await (api as ApiOctets).octets(
          '/news/${Uri.encodeComponent(news.id)}/fichier',
        );
        if (octets == null || octets.isEmpty) return null;
        await base?.ecrirePhoto(cle, octets);
        ref.keepAlive();
        return Uint8List.fromList(octets);
      } catch (_) {
        // Réseau coupé ou refus : redemandée à la prochaine ouverture.
        return null;
      }
    });
