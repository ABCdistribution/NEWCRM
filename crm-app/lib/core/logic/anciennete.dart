/// Ancienneté d'un événement en langage courant (« il y a 3 semaines »). Fonction pure.
library;

/// Durée écoulée depuis `jours` jours : « aujourd'hui », « hier », « il y a 5 jours », « il y a 3 semaines »,
/// « il y a 2 mois », « il y a 1 an ». Un nombre négatif vaut aujourd'hui.
String libelleIlYA(int jours) {
  if (jours <= 0) return "aujourd'hui";
  if (jours == 1) return 'hier';
  if (jours < 7) return 'il y a $jours jours';
  if (jours < 30) {
    final s = jours ~/ 7;
    return 'il y a $s semaine${s > 1 ? 's' : ''}';
  }
  if (jours < 365) return 'il y a ${jours ~/ 30} mois';
  final a = jours ~/ 365;
  return 'il y a $a an${a > 1 ? 's' : ''}';
}
