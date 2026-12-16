import 'package:flutter/material.dart';

/// Courbe vive au départ puis très douce à l'arrivée (effet « ressort » sans rebond).
const Curve _courbeDouce = Cubic(0.16, 0.84, 0.30, 1);

/// Transition entre écrans empilés : le nouvel écran glisse largement depuis la droite en grossissant
/// légèrement, l'écran dessous recule (décalage, réduction, atténuation) pour donner de la profondeur.
/// Remplace le simple fondu d'Android.
class GlissePageTransitionsBuilder extends PageTransitionsBuilder {
  const GlissePageTransitionsBuilder();

  @override
  Duration get transitionDuration => const Duration(milliseconds: 420);

  @override
  Duration get reverseTransitionDuration => const Duration(milliseconds: 340);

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
      curve: _courbeDouce,
      reverseCurve: Curves.easeInCubic,
    );
    final recul = CurvedAnimation(
      parent: secondaryAnimation,
      curve: _courbeDouce,
      reverseCurve: Curves.easeInCubic,
    );
    // Le fondu de l'écran entrant ne couvre que le début du mouvement : il est net bien avant l'arrivée.
    final apparition = CurvedAnimation(
      parent: animation,
      curve: const Interval(0, 0.55, curve: Curves.easeOut),
    );
    return SlideTransition(
      position: Tween<Offset>(
        begin: Offset.zero,
        end: const Offset(-0.22, 0),
      ).animate(recul),
      child: ScaleTransition(
        scale: Tween<double>(begin: 1, end: 0.93).animate(recul),
        child: FadeTransition(
          opacity: Tween<double>(begin: 1, end: 0.5).animate(recul),
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0.32, 0),
              end: Offset.zero,
            ).animate(entree),
            child: ScaleTransition(
              scale: Tween<double>(begin: 0.95, end: 1).animate(entree),
              child: FadeTransition(opacity: apparition, child: child),
            ),
          ),
        ),
      ),
    );
  }
}

/// Changement d'onglet : l'écran suivant entre du côté où se trouve son onglet dans la barre (de droite si
/// l'onglet est plus loin, de gauche sinon) pendant que l'ancien sort de l'autre côté, avec fondu.
/// `cle` identifie l'onglet affiché ; `indice` donne sa position dans la barre, pour le sens du mouvement.
class CommuteurOnglet extends StatefulWidget {
  const CommuteurOnglet({
    super.key,
    required this.cle,
    required this.indice,
    required this.child,
  });

  final Object cle;
  final int indice;
  final Widget child;

  @override
  State<CommuteurOnglet> createState() => _CommuteurOngletState();
}

class _CommuteurOngletState extends State<CommuteurOnglet> {
  /// +1 : l'onglet visé est à droite de l'ancien ; -1 : à gauche.
  double _sens = 1;

  @override
  void didUpdateWidget(CommuteurOnglet ancien) {
    super.didUpdateWidget(ancien);
    if (widget.indice != ancien.indice) {
      _sens = widget.indice > ancien.indice ? 1 : -1;
    }
  }

  @override
  Widget build(BuildContext context) {
    final cleActuelle = ValueKey<Object>(widget.cle);
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 340),
      reverseDuration: const Duration(milliseconds: 260),
      switchInCurve: _courbeDouce,
      switchOutCurve: Curves.easeInCubic,
      transitionBuilder: (enfant, animation) {
        final entrant = enfant.key == cleActuelle;
        // Entrant : de _sens*0.18 vers 0. Sortant (animation 1 -> 0) : de 0 vers -_sens*0.18.
        final decalage = entrant ? _sens * 0.18 : -_sens * 0.18;
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(
              begin: Offset(decalage, 0),
              end: Offset.zero,
            ).animate(animation),
            child: enfant,
          ),
        );
      },
      child: KeyedSubtree(key: cleActuelle, child: widget.child),
    );
  }
}
