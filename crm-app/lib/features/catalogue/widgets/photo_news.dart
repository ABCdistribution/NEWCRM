import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/photo_news.dart';

/// Photo d'une news : rien tant qu'elle n'est pas disponible. Avec `hauteur`, vignette recadrée ; sinon image entière.
class PhotoNews extends ConsumerWidget {
  const PhotoNews({
    super.key,
    required this.id,
    required this.taille,
    this.hauteur,
  });

  final String id;
  final int taille;
  final double? hauteur;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final octets = ref.watch(photoNewsProvider((id: id, taille: taille))).value;
    if (octets == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 4),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Image.memory(
          octets,
          width: double.infinity,
          height: hauteur,
          fit: hauteur == null ? BoxFit.fitWidth : BoxFit.cover,
          cacheWidth: 1200,
          gaplessPlayback: true,
          errorBuilder: (_, _, _) => const SizedBox.shrink(),
        ),
      ),
    );
  }
}
