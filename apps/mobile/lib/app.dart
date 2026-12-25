import 'package:material_ui/material_ui.dart';

import 'api/api_client.dart';
import 'offline/sync_service.dart';
import 'screens/home_screen.dart';
import 'screens/sign_in_screen.dart';
import 'theme.dart';

class EloideApp extends StatelessWidget {
  const EloideApp({super.key, required this.api, required this.sync});

  final ApiClient api;
  final SyncService sync;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
    valueListenable: api.signedIn,
    // Trocar a chave descarta todas as telas abertas de quem saiu.
    builder: (context, signedIn, _) => MaterialApp(
      key: ValueKey(signedIn),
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
        true => HomeScreen(sync: sync),
        false => SignInScreen(api: api),
      },
    ),
  );
}
