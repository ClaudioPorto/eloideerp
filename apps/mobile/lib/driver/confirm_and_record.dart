import 'package:material_ui/material_ui.dart';

import '../widgets/form.dart';
import '../widgets/message.dart';

/// Confirma, grava e avisa, sem sair da tela. `record` devolve se a API já recebeu.
Future<void> confirmAndRecord(
  BuildContext context, {
  required String title,
  required String text,
  required String action,
  required Future<bool> Function() record,
  required String done,
}) async {
  final messenger = ScaffoldMessenger.of(context);
  if (!await confirm(context, title: title, text: text, action: action)) return;
  String message;
  try {
    message = savedMessage(done, sent: await record());
  } on Object catch (error) {
    message = errorText(error);
  }
  if (!messenger.mounted) return;
  messenger
    ..clearSnackBars()
    ..showSnackBar(SnackBar(content: Text(message)));
}
