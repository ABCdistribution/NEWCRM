import '../models/models.dart';

/// Minuscules sans accents, pour qu'une recherche « eleclerc » ou « île » retrouve « E.Leclerc » ou « Ile ».
String normaliserRecherche(String s) {
  const de = 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœ';
  const vers = 'aaaaaaceeeeiiiinooooouuuuyyo';
  final b = StringBuffer();
  for (final c in s.toLowerCase().split('')) {
    final i = de.indexOf(c);
    b.write(i == -1 ? c : vers[i]);
  }
  return b.toString();
}

/// Vrai quand chaque mot de la recherche figure dans le nom, le code ou l'adresse du magasin (sans tenir compte des
/// majuscules ni des accents) : « carrefour versailles », « 78000 » ou le code AS400 retrouvent le même client.
bool magasinCorrespond(Magasin m, String recherche) {
  final mots = normaliserRecherche(
    recherche,
  ).split(RegExp(r'\s+')).where((w) => w.isNotEmpty);
  if (mots.isEmpty) return true;
  final texte = normaliserRecherche('${m.nom} ${m.code} ${m.adresse}');
  return mots.every(texte.contains);
}
