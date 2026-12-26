import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import 'form.dart';
import 'message.dart';

/// O que se faz com um registro aberto. Depois de gravar algo, a tela fecha com a mensagem de
/// sucesso.
mixin RecordActions<T extends StatefulWidget> on State<T> {
  bool sending = false;
  String? error;

  /// Abre um formulário e, se ele gravou, fecha também esta tela.
  Future<void> openAndClose(Widget form) async {
    final saved = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => form));
    if (saved != null && mounted) Navigator.of(context).pop(saved);
  }

  /// `button` é de onde a lista de aplicativos sai no iPad.
  Future<void> share(BuildContext button, {required String subject, required String text}) async {
    final box = button.findRenderObject()! as RenderBox;
    setState(() => error = null);
    try {
      await SharePlus.instance.share(
        ShareParams(
          text: text,
          subject: subject,
          sharePositionOrigin: box.localToGlobal(Offset.zero) & box.size,
        ),
      );
    } on Object catch (failure) {
      if (mounted) setState(() => error = errorText(failure));
    }
  }

  /// Confirma, grava e fecha. `record` devolve se a API já recebeu.
  Future<void> confirmAndRecord({
    required String title,
    required String text,
    required String action,
    required Future<bool> Function() record,
    required String done,
  }) async {
    if (!await confirm(context, title: title, text: text, action: action) || !mounted) return;
    final route = ModalRoute.of<String>(context)!;
    final navigator = Navigator.of(context);
    setState(() {
      sending = true;
      error = null;
    });
    try {
      final message = savedMessage(done, sent: await record());
      if (!mounted) return;
      // A trava pode ter coberto a tela durante o envio.
      route.isCurrent ? navigator.pop(message) : navigator.removeRoute(route, message);
    } on Object catch (failure) {
      if (mounted) {
        setState(() {
          sending = false;
          error = errorText(failure);
        });
      }
    }
  }
}
