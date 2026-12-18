import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/erreur_api.dart';
import '../../core/envoi/file_envoi.dart' show typeMimeImage;
import '../../core/logic/id_apk.dart';
import '../../core/sync/catalogue_provider.dart';
import '../../core/sync/detail_prospect_provider.dart';
import '../../core/sync/domaines_provider.dart';
import '../../core/sync/photos_visite_provider.dart';
import '../../core/theme/theme.dart';
import '../../core/ui/ui.dart';
import 'logic/actions_prospect.dart';
import 'logic/signature_prospect.dart';

/// Choix d'une photo dans la galerie (remplaçable en test).
final selecteurGalerieProvider = Provider<SelecteurGalerie>(
  (ref) => SelecteurGalerieImage(),
);

/// Ouvre la feuille « Signer le prospect » (prospect du CRM, connecté).
Future<void> ouvrirSignatureProspect(BuildContext context, String prospectId) =>
    showAppSheet<void>(
      context,
      builder: (_) => SignatureProspectSheet(prospectId: prospectId),
    );

/// Feuille « Signer le prospect » : passage « gagné » = conversion en client. Exige 1) la photo du contrat (prise avec
/// l'appareil photo, choisie dans la galerie, ou déjà jointe à la fiche) et 2) le commercial rattaché au client.
///
/// La signature exige le réseau : la photo part tout de suite (`POST …/pieces-jointes`, idempotent par `idApk`) puis
/// `POST …/convert` ; rien n'est mis en file. Hors connexion la feuille le dit et ne signe pas. Un prospect déjà
/// converti est signalé sans erreur.
class SignatureProspectSheet extends ConsumerStatefulWidget {
  const SignatureProspectSheet({super.key, required this.prospectId});

  final String prospectId;

  @override
  ConsumerState<SignatureProspectSheet> createState() =>
      _SignatureProspectSheetState();
}

class _SignatureProspectSheetState
    extends ConsumerState<SignatureProspectSheet> {
  /// Chargement des commerciaux et des pièces jointes.
  bool _chargement = true;

  /// Échec du chargement (message prêt à afficher) : on ne peut pas signer sans ces données.
  String? _erreurChargement;
  List<CommercialAssignable> _commerciaux = const [];
  String? _commercialId;

  /// Une photo de contrat est jointe à la fiche (déjà là ou envoyée depuis cette feuille).
  bool _photo = false;
  bool _photoEnCours = false;
  bool _envoi = false;
  String? _erreur;

  @override
  void initState() {
    super.initState();
    unawaited(_charger());
  }

  Future<void> _charger() async {
    setState(() {
      _chargement = true;
      _erreurChargement = null;
    });
    final api = ref.read(apiClientProvider);
    final base = cheminProspect(widget.prospectId);
    try {
      final commerciaux = await api.get('/prospects/commerciaux-assignables');
      final pieces = await api.get('$base/pieces-jointes');
      if (!mounted) return;
      final liste = commerciauxDepuisJson(commerciaux);
      setState(() {
        _commerciaux = liste;
        _commercialId = liste.length == 1 ? liste.first.id : null;
        _photo = contientPhotoJointe(pieces);
        _chargement = false;
      });
    } on ErreurApi catch (e) {
      if (!mounted) return;
      setState(() {
        _chargement = false;
        _erreurChargement = messageErreurSignature(e);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _chargement = false;
        _erreurChargement = const ErreurApi(TypeErreurApi.inattendue).message;
      });
    }
  }

  /// Prend la photo (appareil ou galerie) et l'envoie tout de suite en pièce jointe de la fiche.
  Future<void> _ajouterPhoto({required bool galerie}) async {
    if (_photoEnCours || _envoi) return;
    setState(() {
      _photoEnCours = true;
      _erreur = null;
    });
    try {
      final octets = galerie
          ? await ref.read(selecteurGalerieProvider).choisir()
          : await ref.read(captureurPhotoProvider).prendre();
      if (octets == null || octets.isEmpty || !mounted) return;
      final mime = typeMimeImage(octets);
      final idApk = genererIdApkUuid();
      await ref
          .read(apiFichiersProvider)
          .televerser(
            '${cheminProspect(widget.prospectId)}/pieces-jointes',
            champ: 'fichier',
            nomFichier: 'contrat-$idApk.${mime == 'image/png' ? 'png' : 'jpg'}',
            typeMime: mime,
            octets: octets,
            champs: {'idApk': idApk},
          );
      if (!mounted) return;
      setState(() => _photo = true);
    } on ErreurApi catch (e) {
      if (mounted) {
        setState(
          () => _erreur = e.type == TypeErreurApi.reseau
              ? "Pas de connexion : la photo n'a pas été envoyée. Réessayez quand le réseau revient."
              : messageErreurSignature(e),
        );
      }
    } catch (_) {
      if (mounted) {
        setState(() => _erreur = "La photo n'a pas pu être prise ou envoyée.");
      }
    } finally {
      if (mounted) setState(() => _photoEnCours = false);
    }
  }

  Future<void> _signer() async {
    if (_envoi) return;
    final manque = validerSignature(
      photoContrat: _photo,
      commercialId: _commercialId,
      nbCommerciaux: _commerciaux.length,
    );
    if (manque != null) {
      setState(() => _erreur = manque);
      return;
    }
    final conteneur = ProviderScope.containerOf(context);
    final id = widget.prospectId;
    setState(() {
      _envoi = true;
      _erreur = null;
    });
    ResultatConversion resultat;
    try {
      final reponse = await ref
          .read(apiEcritureProvider)
          .envoyer(
            'POST',
            cheminProspect(id, 'convert'),
            corps: corpsConversion(_commercialId!),
          );
      resultat = resultatConversionDepuisJson(reponse);
    } on ErreurApi catch (e) {
      if (!mounted) return;
      setState(() {
        _envoi = false;
        _erreur = messageErreurSignature(e);
      });
      return;
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _envoi = false;
        _erreur = const ErreurApi(TypeErreurApi.inattendue).message;
      });
      return;
    }
    conteneur.invalidate(detailProspectProvider(id));
    unawaited(conteneur.read(prospectsSynchroProvider.notifier).rafraichir());
    unawaited(conteneur.read(clientsProvider.notifier).rafraichir());
    if (!mounted) return;
    AppToast.show(
      context,
      resultat.dejaConverti
          ? 'Ce prospect était déjà un client.'
          : 'Signature enregistrée : le prospect est maintenant un client.',
    );
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final u = context.univers;
    return FeuilleBase(
      titre: 'Signer le prospect',
      pied: _chargement || _erreurChargement != null
          ? null
          : Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Rangee(
                children: [
                  AppBouton(
                    'Annuler',
                    onPressed: _envoi
                        ? null
                        : () => Navigator.of(context).pop(),
                  ),
                  AppBouton(
                    _envoi ? 'Signature…' : 'Passer en gagné',
                    variante: VarianteBouton.plein,
                    onPressed: _envoi || _photoEnCours ? null : _signer,
                  ),
                ],
              ),
            ),
      children: [
        if (_chargement)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 24),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_erreurChargement != null) ...[
          MessageErreur(_erreurChargement!),
          AppBouton(
            'Réessayer',
            variante: VarianteBouton.tonal,
            onPressed: () => unawaited(_charger()),
          ),
        ] else ...[
          Text(
            'Le prospect devient un client. Cette action est définitive.',
            style: AppText.t(13.5, c: AppColors.muted),
          ),
          const SizedBox(height: 14),
          Text(
            '1. Photo du contrat signé',
            style: AppText.t(15, w: FontWeight.w800),
          ),
          Padding(
            padding: const EdgeInsets.only(top: 4, bottom: 8),
            child: Text(
              _photo
                  ? '✓ Photo du contrat jointe à la fiche.'
                  : 'Obligatoire : prenez le contrat en photo.',
              style: AppText.t(
                13,
                c: _photo ? u.bleu : AppColors.muted,
                w: _photo ? FontWeight.w700 : FontWeight.w400,
              ),
            ),
          ),
          Rangee(
            children: [
              AppBouton(
                _photoEnCours
                    ? 'Envoi…'
                    : (_photo ? 'Autre photo' : '📷 Prendre la photo'),
                petit: true,
                variante: _photo ? VarianteBouton.tonal : VarianteBouton.plein,
                onPressed: _photoEnCours || _envoi
                    ? null
                    : () => unawaited(_ajouterPhoto(galerie: false)),
              ),
              AppBouton(
                'Galerie',
                petit: true,
                onPressed: _photoEnCours || _envoi
                    ? null
                    : () => unawaited(_ajouterPhoto(galerie: true)),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            '2. Commercial rattaché',
            style: AppText.t(15, w: FontWeight.w800),
          ),
          const SizedBox(height: 4),
          if (_commerciaux.isEmpty)
            const MessageErreur(
              "Aucun commercial n'est disponible pour ce rattachement. Contactez votre administrateur.",
            )
          else
            for (final c in _commerciaux)
              OptionRadio(
                label: c.libelle,
                detail: c.idRepr == null ? null : '· ${c.idRepr}',
                selectionne: c.id == _commercialId,
                onTap: _envoi
                    ? () {}
                    : () => setState(() => _commercialId = c.id),
              ),
          const SizedBox(height: 12),
          if (_erreur != null) MessageErreur(_erreur!),
        ],
      ],
    );
  }
}
