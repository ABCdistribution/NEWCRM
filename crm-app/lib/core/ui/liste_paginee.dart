import 'package:flutter/material.dart';

import '../theme/theme.dart';
import 'boutons.dart';
import 'cartes.dart';

/// Liste qui ne construit que les premiers éléments, puis « Afficher plus » : indispensable avec un catalogue de
/// plusieurs milliers de produits (les construire tous d'un coup bloque l'application).
///
/// Revient aux premiers éléments quand le nombre total change (nouvelle recherche, nouveau filtre).
class ListePaginee<T> extends StatefulWidget {
  const ListePaginee({
    super.key,
    required this.elements,
    required this.constructeur,
    this.pas = 40,
    this.enCarte = false,
  });

  final List<T> elements;
  final Widget Function(T element) constructeur;

  /// Nombre d'éléments affichés au départ et ajoutés à chaque « Afficher plus ».
  final int pas;

  /// Regroupe les éléments dans une carte unique, séparés par un filet (au lieu d'une carte par élément).
  final bool enCarte;

  @override
  State<ListePaginee<T>> createState() => _ListePagineeState<T>();
}

class _ListePagineeState<T> extends State<ListePaginee<T>> {
  late int _visibles = widget.pas;

  @override
  void didUpdateWidget(ListePaginee<T> ancien) {
    super.didUpdateWidget(ancien);
    if (ancien.elements.length != widget.elements.length) {
      _visibles = widget.pas;
    }
  }

  @override
  Widget build(BuildContext context) {
    final total = widget.elements.length;
    final n = _visibles < total ? _visibles : total;
    final reste = total - n;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.enCarte)
          AppCarte(
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final (i, e) in widget.elements.take(n).indexed)
                  DecoratedBox(
                    decoration: BoxDecoration(
                      border: i == 0
                          ? null
                          : const Border(
                              top: BorderSide(color: AppColors.ligne),
                            ),
                    ),
                    child: widget.constructeur(e),
                  ),
              ],
            ),
          )
        else
          for (final e in widget.elements.take(n)) widget.constructeur(e),
        if (reste > 0)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: AppBouton(
              'Afficher plus ($reste restants)',
              onPressed: () => setState(() => _visibles = n + widget.pas),
            ),
          ),
      ],
    );
  }
}
