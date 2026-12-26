import 'package:material_ui/material_ui.dart';

import 'access_lock.dart';
import 'api/api_client.dart';
import 'offline/sync_service.dart';
import 'screens/home_screen.dart';
import 'screens/sign_in_screen.dart';
import 'theme.dart';
import 'widgets/lock_gate.dart';

class EloideApp extends StatefulWidget {
  const EloideApp({super.key, required this.api, required this.sync, required this.lock});

  final ApiClient api;
  final SyncService sync;
  final AccessLock lock;

  @override
  State<EloideApp> createState() => _EloideAppState();
}

class _EloideAppState extends State<EloideApp> {
  late final _lifecycle = AppLifecycleListener(
    onHide: widget.lock.left,
    onShow: widget.lock.returned,
  );

  @override
  void initState() {
    super.initState();
    _lifecycle;
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
    valueListenable: widget.api.signedIn,
    // Trocar a chave descarta todas as telas abertas de quem saiu ou de quem entrou antes.
    builder: (context, signedIn, _) => MaterialApp(
      key: ValueKey((signedIn, widget.api.signIns)),
      title: 'EloideERP',
      theme: brandTheme(),
      locale: const Locale('pt', 'BR'),
      supportedLocales: const [Locale('pt', 'BR')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      debugShowCheckedModeBanner: false,
      home: switch (signedIn) {
        null => const Scaffold(
          body: Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando')),
        ),
        true => LockGate(
          api: widget.api,
          lock: widget.lock,
          child: HomeScreen(sync: widget.sync, lock: widget.lock),
        ),
        false => SignInScreen(api: widget.api, lock: widget.lock),
      },
    ),
  );
}
