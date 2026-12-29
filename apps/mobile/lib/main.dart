import 'app.dart';
import 'start.dart';

Future<void> main() => startApp(
  name: 'EloideERP',
  build: (api, sync, lock) => EloideApp(api: api, sync: sync, lock: lock),
);
