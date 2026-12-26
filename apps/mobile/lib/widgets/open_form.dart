import 'package:material_ui/material_ui.dart';

import '../api/workspace.dart';
import '../offline/sync_service.dart';

/// Abre um formulário com os dados de agora e, se ele gravou algo, avisa.
Future<void> openForm(
  BuildContext context,
  SyncService sync,
  Widget Function(Workspace workspace) form,
) async {
  // O aviso anterior cobriria o botão do formulário.
  final messenger = ScaffoldMessenger.of(context)..clearSnackBars();
  final saved = await Navigator.of(context)
      .push<String>(MaterialPageRoute(builder: (_) => form(sync.workspace!)));
  if (saved == null || !context.mounted) return;
  messenger
    ..clearSnackBars()
    ..showSnackBar(SnackBar(content: Text(saved)));
}

/// Abre uma tela que acompanha os dados sozinha.
Future<void> openScreen(BuildContext context, Widget screen) =>
    Navigator.of(context).push<void>(MaterialPageRoute(builder: (_) => screen));
