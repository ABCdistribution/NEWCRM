import 'package:flutter/material.dart';

/// Libellé d'article sur une seule ligne, sur toute la largeur : un libellé trop long rétrécit au lieu d'être coupé.
class LibelleUneLigne extends StatelessWidget {
  const LibelleUneLigne(this.texte, {super.key, required this.style});

  final String texte;
  final TextStyle style;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: double.infinity,
    child: FittedBox(
      fit: BoxFit.scaleDown,
      alignment: Alignment.centerLeft,
      child: Text(texte, maxLines: 1, style: style),
    ),
  );
}
