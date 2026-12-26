import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../widgets/form.dart';

/// Nova categoria, do tipo que o formulário de origem pede.
class CategoryScreen extends StatefulWidget {
  const CategoryScreen({
    super.key,
    required this.workspace,
    required this.kind,
    required this.onCreated,
  });

  final Workspace workspace;
  final Kind kind;
  final ValueChanged<Option> onCreated;

  @override
  State<CategoryScreen> createState() => _CategoryScreenState();
}

class _CategoryScreenState extends State<CategoryScreen> {
  final _name = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<String> _save() async {
    widget.onCreated(
      await widget.workspace.createCategory(name: _name.text.trim(), kind: widget.kind),
    );
    return 'Categoria salva.';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text('Nova categoria de ${widget.kind.label.toLowerCase()}')),
    body: FormBody(
      onSubmit: _save,
      children: [
        NameField(
          controller: _name,
          hint: widget.kind == Kind.expense
              ? 'Por exemplo, Aluguel ou Combustível.'
              : 'Por exemplo, Vendas.',
        ),
      ],
    ),
  );
}
