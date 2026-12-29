import 'package:material_ui/material_ui.dart';

import 'access_lock.dart';
import 'api/api_client.dart';
import 'offline/sync_service.dart';
import 'screens/home_screen.dart';
import 'screens/sign_in_screen.dart';
import 'theme.dart';
import 'widgets/lock_gate.dart';

/// Tela inicial de quem já entrou.
typedef Home = Widget Function(SyncService sync, AccessLock lock);

class EloideApp extends StatefulWidget {
  const EloideApp({
    super.key,
    required this.api,
    required this.sync,
    required this.lock,
    this.name = 'EloideERP',
    this.slogan = 'Gestão simples, na medida do seu negócio MEI',
    this.home = _management,
  });

  static Widget _management(SyncService sync, AccessLock lock) =>
      HomeScreen(sync: sync, lock: lock);

  final ApiClient api;
  final SyncService sync;
  final AccessLock lock;
  final String name;

  /// Aparece na entrada.
  final String slogan;
  final Home home;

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
      title: widget.name,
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
          slogan: widget.slogan,
          child: widget.home(widget.sync, widget.lock),
        ),
        false => SignInScreen(api: widget.api, lock: widget.lock, slogan: widget.slogan),
      },
    ),
  );
}
