/// Signature d'un prospect (passage « gagné » = conversion en client) : le CS ou le DR choisit le commercial rattaché et
/// joint la photo du contrat. Logique pure : lecture des réponses de l'API, validation avant l'envoi, messages d'erreur.
library;

import 'package:image_picker/image_picker.dart';

import '../../../core/api/erreur_api.dart';

/// Commercial qu'on peut rattacher à un nouveau client (`GET /prospects/commerciaux-assignables`).
class CommercialAssignable {
  const CommercialAssignable({
    required this.id,
    required this.nom,
    this.idRepr,
  });

  final String id;
  final String nom;

  /// Code représentant AS400 (« 123 ») : l'API refuse un commercial qui n'en a pas.
  final String? idRepr;

  /// Libellé de la liste : nom et code représentant quand il existe.
  String get libelle => nom;
}

/// Lit la réponse de `GET /prospects/commerciaux-assignables` ; les entrées illisibles sont ignorées.
List<CommercialAssignable> commerciauxDepuisJson(Object? json) {
  if (json is! List) return const [];
  final liste = <CommercialAssignable>[];
  for (final e in json) {
    if (e is! Map) continue;
    final id = e['id'];
    final nom = e['displayName'];
    if (id is! String || id.isEmpty || nom is! String || nom.isEmpty) continue;
    final repr = e['idRepr'];
    liste.add(
      CommercialAssignable(
        id: id,
        nom: nom,
        idRepr: repr == null || '$repr'.trim().isEmpty ? null : '$repr'.trim(),
      ),
    );
  }
  liste.sort((a, b) => a.nom.toLowerCase().compareTo(b.nom.toLowerCase()));
  return liste;
}

/// Vrai si la liste des pièces jointes (`GET /prospects/:id/pieces-jointes`) contient déjà une image : la photo du
/// contrat n'est alors pas à reprendre.
bool contientPhotoJointe(Object? json) {
  if (json is! List) return false;
  return json.any(
    (e) =>
        e is Map &&
        e['mime'] is String &&
        (e['mime'] as String).startsWith('image/'),
  );
}

/// Corps de `POST /prospects/:id/convert`.
Map<String, Object?> corpsConversion(String commercialId) => {
  'commercialId': commercialId,
};

/// Réponse de `POST /prospects/:id/convert`.
class ResultatConversion {
  const ResultatConversion({this.clientId, this.dejaConverti = false});

  final String? clientId;
  final bool dejaConverti;
}

ResultatConversion resultatConversionDepuisJson(Object? json) {
  if (json is! Map) return const ResultatConversion();
  final c = json['clientId'];
  return ResultatConversion(
    clientId: c is String && c.isNotEmpty ? c : null,
    dejaConverti: json['dejaConverti'] == true,
  );
}

/// Ce qui manque avant de signer : message à afficher, ou null quand tout est prêt. La photo est vérifiée avant le
/// commercial (l'ordre de l'écran).
String? validerSignature({
  required bool photoContrat,
  required String? commercialId,
  required int nbCommerciaux,
}) {
  if (!photoContrat) return 'Ajoutez la photo du contrat signé.';
  if (nbCommerciaux == 0) {
    return "Aucun commercial n'est disponible pour ce rattachement. Contactez votre administrateur.";
  }
  if (commercialId == null || commercialId.isEmpty) {
    return 'Choisissez le commercial rattaché au client.';
  }
  return null;
}

/// Message affiché quand la signature échoue : celui de l'API quand elle en donne un (en français), sinon un texte selon
/// le statut. Hors connexion, on dit honnêtement que rien n'a été fait : la conversion n'est jamais mise en file.
String messageErreurSignature(ErreurApi e) {
  if (e.type == TypeErreurApi.reseau) {
    return "Pas de connexion : la signature n'a pas été enregistrée. Elle exige le réseau, réessayez quand il revient.";
  }
  if (e.type == TypeErreurApi.sessionExpiree) return e.message;
  if (e.detail != null) return e.detail!;
  return switch (e.statut) {
    400 => 'Signature refusée par le CRM : vérifiez la photo et le commercial.',
    403 => "Ce commercial n'appartient pas à votre périmètre.",
    404 => 'Prospect ou commercial introuvable dans votre périmètre.',
    _ => e.message,
  };
}

/// Choix d'une photo dans la galerie du téléphone (remplaçable en test) ; nul si le choix est annulé.
abstract class SelecteurGalerie {
  Future<List<int>?> choisir();
}

class SelecteurGalerieImage implements SelecteurGalerie {
  @override
  Future<List<int>?> choisir() async {
    final fichier = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      maxHeight: 1600,
      imageQuality: 80,
    );
    return fichier?.readAsBytes();
  }
}
