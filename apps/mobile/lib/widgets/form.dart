import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../format.dart';
import 'message.dart';

/// Carrega o que a tela precisa antes de mostrá-la.
class LoadView<T extends Object> extends StatefulWidget {
  const LoadView({super.key, required this.load, required this.builder});

  final Future<T> Function() load;
  final Widget Function(T data, VoidCallback reload) builder;

  @override
  State<LoadView<T>> createState() => _LoadViewState<T>();
}

class _LoadViewState<T extends Object> extends State<LoadView<T>> {
  T? _data;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_error != null) setState(() => _error = null);
    try {
      final data = await widget.load();
      if (mounted) setState(() => _data = data);
    } on SessionEnded {
      // O app já voltou para a entrada.
    } on Object catch (error) {
      if (mounted) setState(() => _error = error);
    }
  }

  @override
  Widget build(BuildContext context) => switch (_data) {
    _ when _error != null => FullMessage(title: errorText(_error), onAction: _load),
    null => const Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando')),
    final data => widget.builder(data, _load),
  };
}

/// Campos e botão de um formulário. Depois de gravar, fecha a tela com a mensagem de sucesso.
class FormBody extends StatefulWidget {
  const FormBody({
    super.key,
    required this.children,
    required this.onSubmit,
    this.submitLabel = 'Salvar',
    this.enabled = true,
  });

  final List<Widget> children;

  /// Grava e devolve a mensagem de sucesso. Só é chamado com os campos válidos.
  final Future<String> Function() onSubmit;
  final String submitLabel;
  final bool enabled;

  @override
  State<FormBody> createState() => _FormBodyState();
}

class _FormBodyState extends State<FormBody> {
  final _form = GlobalKey<FormState>();
  bool _sending = false;
  String? _error;

  Future<void> _submit() async {
    if (_sending || !_form.currentState!.validate()) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final message = await widget.onSubmit();
      if (mounted) Navigator.of(context).pop(message);
    } on Object catch (error) {
      if (mounted) {
        setState(() {
          _error = errorText(error);
          _sending = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 16,
            children: [
              ...widget.children,
              if (_error case final error?) FormError(error),
              FilledButton(
                onPressed: _sending || !widget.enabled ? null : _submit,
                child: Text(_sending ? 'Salvando…' : widget.submitLabel),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

/// O limite de tamanho vale sem mostrar a contagem.
Widget? noCounter(
  BuildContext context, {
  required int currentLength,
  required int? maxLength,
  required bool isFocused,
}) => null;

class AmountField extends StatelessWidget {
  const AmountField({
    super.key,
    required this.controller,
    this.label = 'Valor (R\$)',
    this.hint,
    this.optional = false,
  });

  final TextEditingController controller;
  final String label;
  final String? hint;

  /// Aceita ficar em branco, e aparece menor que o valor principal.
  final bool optional;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    autofocus: !optional,
    decoration: InputDecoration(labelText: label, helperText: hint),
    style: optional ? null : const TextStyle(fontSize: 24, fontWeight: FontWeight.w600),
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    textInputAction: TextInputAction.next,
    maxLength: 24,
    buildCounter: noCounter,
    validator: (value) =>
        parseReais(value ?? '') == null && !(optional && (value ?? '').trim().isEmpty)
        ? 'Informe o valor com vírgula nos centavos, por exemplo 1.234,56.'
        : null,
  );
}

class DescriptionField extends StatelessWidget {
  const DescriptionField({super.key, required this.controller});

  final TextEditingController controller;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: const InputDecoration(labelText: 'Descrição'),
    textCapitalization: TextCapitalization.sentences,
    maxLength: 140,
    buildCounter: noCounter,
    validator: (value) => value == null || value.trim().isEmpty ? 'Informe a descrição.' : null,
  );
}

/// Escolha entre despesa e receita, com o nome que cada tela dá a elas.
class KindField extends StatelessWidget {
  const KindField({
    super.key,
    required this.expense,
    required this.income,
    required this.value,
    required this.onChanged,
  });

  final String expense;
  final String income;
  final Kind value;
  final ValueChanged<Kind> onChanged;

  @override
  Widget build(BuildContext context) => SegmentedButton(
    segments: [
      ButtonSegment(value: Kind.expense, label: Text(expense)),
      ButtonSegment(value: Kind.income, label: Text(income)),
    ],
    selected: {value},
    onSelectionChanged: (kinds) => onChanged(kinds.single),
  );
}

/// Categorias do tipo escolhido.
class CategoryField extends StatelessWidget {
  const CategoryField({
    super.key,
    required this.kind,
    required this.categories,
    required this.value,
    required this.onChanged,
  });

  final Kind kind;

  /// Só as do tipo `kind`.
  final List<Option> categories;
  final String? value;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) => categories.isEmpty
      ? Text(
          'Não há categoria de ${kind.label.toLowerCase()}. Cadastre no site, em '
          'Financeiro, Contas e categorias.',
        )
      : OptionField(
          // A lista muda com o tipo; a escolha anterior não vale mais.
          key: ValueKey(kind),
          label: 'Categoria',
          options: categories,
          value: value,
          onChanged: onChanged,
        );
}

class OptionField extends StatelessWidget {
  const OptionField({
    super.key,
    required this.label,
    required this.options,
    required this.value,
    required this.onChanged,
    this.validator,
  });

  final String label;
  final List<Option> options;
  final String? value;
  final ValueChanged<String?> onChanged;

  /// Confere a opção escolhida. A escolha é sempre obrigatória.
  final String? Function(String id)? validator;

  @override
  Widget build(BuildContext context) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(labelText: label),
    items: [
      for (final option in options)
        DropdownMenuItem(
          value: option.id,
          child: Text(option.name, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: onChanged,
    validator: (id) => id == null ? 'Escolha a ${label.toLowerCase()}.' : validator?.call(id),
  );
}

/// Cliente ou fornecedor, opcional, com a opção de cadastrar um novo.
class ContactField extends StatelessWidget {
  const ContactField({
    super.key,
    required this.contacts,
    required this.value,
    required this.onChanged,
    required this.onAdd,
  });

  final List<Option> contacts;
  final String? value;
  final ValueChanged<String?> onChanged;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (contacts.isNotEmpty)
        DropdownButtonFormField<String>(
          // Um cadastro novo já entra escolhido.
          key: ValueKey(contacts.length),
          initialValue: value,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Cliente ou fornecedor, se quiser'),
          items: [
            const DropdownMenuItem(child: Text('Não informar')),
            for (final contact in contacts)
              DropdownMenuItem(
                value: contact.id,
                child: Text(contact.name, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: onChanged,
        ),
      TextButton.icon(
        onPressed: onAdd,
        icon: const Icon(Icons.person_add_alt),
        label: const Text('Novo cliente ou fornecedor'),
      ),
    ],
  );
}

class DateField extends StatelessWidget {
  const DateField({
    super.key,
    required this.label,
    required this.value,
    required this.last,
    required this.onChanged,
  });

  final String label;

  /// `null` enquanto a pessoa não escolheu. O campo é obrigatório.
  final DateTime? value;
  final DateTime last;
  final ValueChanged<DateTime> onChanged;

  @override
  Widget build(BuildContext context) => FormField<DateTime>(
    validator: (_) => value == null ? 'Escolha a data.' : null,
    builder: (field) => Semantics(
      button: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () async {
          final date = await showDatePicker(
            context: context,
            initialDate: value,
            firstDate: DateTime(2000),
            lastDate: last,
          );
          if (date != null) onChanged(date);
        },
        child: InputDecorator(
          isEmpty: value == null,
          decoration: InputDecoration(
            labelText: label,
            errorText: value == null ? field.errorText : null,
            suffixIcon: const Icon(Icons.calendar_today_outlined),
          ),
          child: Text(value == null ? '' : formatDay(value!)),
        ),
      ),
    ),
  );
}
