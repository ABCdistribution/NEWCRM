/// Adresse de l'API du CRM. Se change à la compilation : `--dart-define=API_URL=http://192.168.x.x:4000`.
///
/// Par défaut : l'API sous le préfixe `/api` du domaine de production, en HTTPS derrière le reverse proxy (qui retire
/// `/api` avant de transmettre à l'API, port 4000 ; le reste du domaine va au site, port 3001). Android bloque le HTTP en clair (`android/app/src/main/res/xml/network_security_config.xml`) : une adresse
/// en HTTP ne fonctionne qu'en build debug.
abstract final class ConfigApi {
  static const url = String.fromEnvironment(
    'API_URL',
    defaultValue: 'https://crm-next.abcosmetique.com/api',
  );
}
