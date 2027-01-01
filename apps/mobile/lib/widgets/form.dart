import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import 'message.dart';

/// Mensagem de sucesso, que diz se o registro ainda está só no aparelho.
String savedMessage(String message, {required bool sent}) =>
    sent ? message : '$message Guardado neste aparelho até a internet voltar.';

/// Campos e botão de um formulário. Depois de gravar, fecha a tela com a mensagem de sucesso.
class FormBody extends StatefulWidget {
  const FormBody({
    super.key,
    required this.children,
    required this.onSubmit,
    this.submitLabel = 'Salvar',
    this.enabled = true,
    this.andContinue,
  });

  final List<Widget> children;

  /// Grava e devolve a mensagem de sucesso. Só é chamado com os campos válidos.
  final Future<String> Function() onSubmit;
  final String submitLabel;
  final bool enabled;

  /// Segundo botão: grava do mesmo jeito e, antes de fechar, chama `onSaved`.
  final ({String label, String hint, VoidCallback onSaved})? andContinue;

  @override
  State<FormBody> createState() => _FormBodyState();
}

class _FormBodyState extends State<FormBody> {
  final _form = GlobalKey<FormState>();
  bool _sending = false;
  String? _error;

  void _close(String message) {
    final navigator = Navigator.of(context);
    final route = ModalRoute.of<String>(context)!;
    // A trava pode ter coberto o formulário durante o envio: fechar a tela de cima a retiraria.
    route.isCurrent ? navigator.pop(message) : navigator.removeRoute(route, message);
  }

  Future<void> _submit([VoidCallback? onSaved]) async {
    if (_sending || !_form.currentState!.validate()) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final message = await widget.onSubmit();
      if (!mounted) return;
      onSaved?.call();
      _close(message);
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
              if (widget.andContinue case (:final label, :final hint, :final onSaved)) ...[
                OutlinedButton(
                  onPressed: _sending || !widget.enabled ? null : () => _submit(onSaved),
                  child: Text(label),
                ),
                Text(hint, style: const TextStyle(fontSize: 13)),
              ],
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

/// Preço ou outro valor em reais, a partir de zero, que pode ficar em branco.
class PriceField extends StatelessWidget {
  const PriceField({
    super.key,
    required this.controller,
    required this.label,
    this.hint,
    this.onChanged,
  });

  final TextEditingController controller;
  final String label;
  final String? hint;
  final VoidCallback? onChanged;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    decoration: InputDecoration(
      labelText: label,
      helperText: hint,
      helperMaxLines: 3,
      errorMaxLines: 3,
    ),
    keyboardType: const TextInputType.numberWithOptions(decimal: true),
    textInputAction: TextInputAction.next,
    maxLength: 24,
    buildCounter: noCounter,
    onChanged: (_) => onChanged?.call(),
    validator: (value) => (value ?? '').trim().isNotEmpty && parsePrice(value!) == null
        ? 'Informe o valor com vírgula nos centavos, por exemplo 45,90, ou deixe em branco.'
        : null,
  );
}

/// Nome de um cadastro.
class NameField extends StatelessWidget {
  const NameField({
    super.key,
    required this.controller,
    this.hint,
    this.maxLength = 60,
    this.capitalization = TextCapitalization.words,
  });

  final TextEditingController controller;
  final String? hint;
  final int maxLength;
  final TextCapitalization capitalization;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    autofocus: true,
    decoration: InputDecoration(labelText: 'Nome', helperText: hint),
    textCapitalization: capitalization,
    textInputAction: TextInputAction.next,
    maxLength: maxLength,
    buildCounter: noCounter,
    validator: (value) => (value ?? '').trim().isEmpty ? 'Informe o nome.' : null,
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
    validator: (id) => id == null ? 'Escolha uma opção.' : validator?.call(id),
  );
}

class DateField extends StatelessWidget {
  const DateField({
    super.key,
    required this.label,
    required this.value,
    required this.last,
    required this.onChanged,
    this.first,
  });

  final String label;

  /// `null` enquanto a pessoa não escolheu. O campo é obrigatório.
  final DateTime? value;
  final DateTime last;

  /// Sem ele, vale o começo de 2000.
  final DateTime? first;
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
            // Sem isto, um aparelho em outro fuso abriria no mês errado na virada do dia.
            currentDate: todayInBrazil(),
            firstDate: first ?? DateTime(2000),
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
