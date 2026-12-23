import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/services.dart';

/// Bip bref joue a chaque produit ajoute par le scan, avec un leger retour haptique.
/// Sans effet (et sans erreur) si le son ou le plugin est indisponible, par exemple en test.
class SonScan {
  SonScan._();

  static final AudioPlayer _lecteur = AudioPlayer()
    ..setReleaseMode(ReleaseMode.stop);

  static Future<void> jouer() async {
    try {
      await HapticFeedback.lightImpact();
      await _lecteur.stop();
      await _lecteur.play(AssetSource('sons/scan.wav'), volume: 1);
    } catch (_) {
      // Le son est un confort : jamais bloquant.
    }
  }
}
