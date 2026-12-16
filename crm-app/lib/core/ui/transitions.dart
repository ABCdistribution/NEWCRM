import 'package:flutter/material.dart';

/// Transition entre écrans empilés : le nouvel écran glisse depuis la droite en fondu, l'écran
/// dessous recule légèrement (effet de profondeur). Remplace le simple fondu d'Android.
class GlissePageTransitionsBuilder extends PageTransitionsBuilder {
  const GlissePageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final entree = CurvedAnimation(
      parent: animation,
      curve: Curves.easeOutCubic,
      reverseCurve: Curves.easeInCubic,
    );
    final recul = CurvedAnimation(
      parent: secondaryAnimation,
      curve: Curves.easeOutCubic,
      reverseCurve: Curves.easeInCubic,
    );
    return SlideTransition(
      position: Tween<Offset>(
        begin: Offset.zero,
        end: const Offset(-0.06, 0),
      ).animate(recul),
      child: FadeTransition(
        opacity: Tween<double>(begin: 1, end: 0.92).animate(recul),
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0.12, 0),
            end: Offset.zero,
          ).animate(entree),
          child: FadeTransition(opacity: entree, child: child),
        ),
      ),
    );
  }
}

/// Changement d'onglet : fondu court avec un léger glissement vertical. À utiliser dans un
/// `AnimatedSwitcher` dont l'enfant porte une clé par onglet.
Widget transitionOnglet(Widget child, Animation<double> animation) {
  final courbe = CurvedAnimation(parent: animation, curve: Curves.easeOutCubic);
  return FadeTransition(
    opacity: courbe,
    child: SlideTransition(
      position: Tween<Offset>(
        begin: const Offset(0, 0.012),
        end: Offset.zero,
      ).animate(courbe),
      child: child,
    ),
  );
}
