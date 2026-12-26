import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// Aviso no meio de um formulário ou de um cartão. Não impede nada.
class Notice extends StatelessWidget {
  const Notice(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(color: Brand.alertaClaro, borderRadius: BorderRadius.circular(12)),
    child: Padding(padding: const EdgeInsets.all(12), child: Text(text)),
  );
}
