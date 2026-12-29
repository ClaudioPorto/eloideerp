import '../start.dart';
import 'driver_app.dart';

/// App de quem dirige. Como compilar está no README da raiz.
Future<void> main() => startApp(name: driverAppName, driving: true, build: driverApp);
