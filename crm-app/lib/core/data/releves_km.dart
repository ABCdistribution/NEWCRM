/// Relevé kilométrique à faire (`GET /kilometrage/demandes`) : un par véhicule, demandé par le système de flotte.
class DemandeReleveKm {
  const DemandeReleveKm({
    required this.id,
    required this.immatriculation,
    this.libelle,
    this.periode,
    this.kilometrageActuel,
    this.limite,
  });

  final String id;
  final String immatriculation;

  /// Marque et modèle ; peut manquer (la plaque s'affiche alors seule).
  final String? libelle;

  /// Mois concerné, « aaaa-mm ».
  final String? periode;

  /// Dernier kilométrage connu : le nouveau relevé ne peut pas être inférieur.
  final int? kilometrageActuel;

  /// Dernier instant d'acceptation, « aaaa-mm-jj hh:mm:ss » (heure de Paris).
  final String? limite;

  /// « 31/12/2026 » à partir de [limite] ; vide si elle manque ou est illisible.
  String get limiteLisible {
    final l = limite;
    if (l == null || l.length < 10) return '';
    final p = l.substring(0, 10).split('-');
    if (p.length != 3) return '';
    return '${p[2]}/${p[1]}/${p[0]}';
  }
}

/// Liste des relevés à faire à partir de la réponse de l'API ; les lignes illisibles sont ignorées.
List<DemandeReleveKm> demandesReleveKmDepuisJson(Object? json) {
  if (json is! List) return const [];
  String? texte(Object? v) =>
      v is String && v.trim().isNotEmpty ? v.trim() : null;
  final liste = <DemandeReleveKm>[];
  for (final e in json) {
    if (e is! Map) continue;
    final id = texte(e['id']);
    final plaque = texte(e['immatriculation']);
    if (id == null || plaque == null) continue;
    final km = e['kilometrageActuel'];
    liste.add(
      DemandeReleveKm(
        id: id,
        immatriculation: plaque,
        libelle: texte(e['libelle']),
        periode: texte(e['periode']),
        kilometrageActuel: km is num ? km.round() : null,
        limite: texte(e['limite']),
      ),
    );
  }
  return liste;
}
