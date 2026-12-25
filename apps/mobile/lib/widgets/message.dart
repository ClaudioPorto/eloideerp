import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';

/// Texto pronto para a pessoa ler, qualquer que seja a falha.
String errorText(Object? error) => error is ApiException
    ? error.message
    : 'Não foi possível concluir. Tente de novo em instantes.';

/// Aviso que ocupa a tela, com uma ação para seguir.
class FullMessage extends StatelessWidget {
  const FullMessage({
    super.key,
    required this.title,
    this.text,
    this.actionLabel = 'Tentar de novo',
    required this.onAction,
  });

  final String title;
  final String? text;
  final String actionLabel;
  final VoidCallback onAction;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
        spacing: 16,
        children: [
          Semantics(
            liveRegion: true,
            child: Text(
              title,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
            ),
          ),
          if (text case final text?) Text(text, textAlign: TextAlign.center),
          FilledButton(onPressed: onAction, child: Text(actionLabel)),
        ],
      ),
    ),
  );
}

/// Erro de um formulário, anunciado pelo leitor de tela.
class FormError extends StatelessWidget {
  const FormError(this.message, {super.key});

  final String message;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Text(
      message,
      style: TextStyle(color: Theme.of(context).colorScheme.error, fontWeight: FontWeight.w500),
    ),
  );
}

/// Pergunta antes de apagar algo.
Future<bool> confirm(
  BuildContext context, {
  required String title,
  required String text,
  required String action,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(text),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancelar'),
          ),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: Text(action)),
        ],
      ),
    ) ??
    false;
