import '../access_lock.dart';
import '../api/api_client.dart';
import '../app.dart';
import '../offline/sync_service.dart';
import 'driver_home_screen.dart';

const driverAppName = 'oMotora';

EloideApp driverApp(ApiClient api, SyncService sync, AccessLock lock) => EloideApp(
  api: api,
  sync: sync,
  lock: lock,
  name: driverAppName,
  slogan: 'oMotora: cada corrida, o lucro na hora',
  home: (sync, lock) => DriverHomeScreen(sync: sync, lock: lock),
);
