import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

import 'access_lock.dart';
import 'api/api_client.dart';
import 'api/session_store.dart';
import 'app.dart';
import 'device_auth.dart';
import 'offline/offline_store.dart';
import 'offline/sync_service.dart';

/// Endereço do site. Para testar contra outro: `--dart-define=SITE_URL=http://10.0.2.2:3000`.
const _site = String.fromEnvironment('SITE_URL', defaultValue: 'https://eloideerp.vercel.app');

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    yield LicenseEntryWithLineBreaks(const [
      'Figtree',
    ], await rootBundle.loadString('assets/fonts/OFL.txt'));
  });
  await initializeDateFormatting('pt_BR');
  final api = ApiClient(site: Uri.parse(_site), store: const SecureSessionStore());
  final sync = SyncService(
    api: api,
    store: EncryptedFileStore(),
    connected: Connectivity().onConnectivityChanged.where(
      (networks) => networks.any((network) => network != ConnectivityResult.none),
    ),
  );
  final lock = AccessLock(
    api: api,
    store: const SecureSessionStore('access'),
    auth: SystemDeviceAuth(),
  );
  runApp(EloideApp(api: api, sync: sync, lock: lock));
  // Antes da sessão: sem isso, os dados apareceriam por um instante.
  await lock.restore();
  await api.restore();
}
