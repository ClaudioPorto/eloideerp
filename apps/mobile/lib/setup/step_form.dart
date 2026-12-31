import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../api/api_client.dart';
import '../theme.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';
import 'setup.dart';
import 'setup_store.dart';

/// O que toda etapa recebe do guia.
class StepScope {
  const StepScope({
    required this.data,
    required this.store,
    required this.api,
    required this.today,
    required this.submitLabel,
    required this.refresh,
    required this.next,
    this.onRemove,
    this.canChangeOdometer = false,
  });

  final SetupData data;
  final SetupStore store;
  final SetupApi api;
  final DateTime today;
  final String submitLabel;

  /// Mostra o que acabou de ser guardado.
  final Future<void> Function() refresh;

  /// Vai para a próxima etapa.
  final VoidCallback next;

  /// Só no cadastro de uma empresa nova, que ainda pode mudar tudo.
  final ValueChanged<String>? onRemove;

  /// O km do painel só muda enquanto o veículo não foi salvo.
  final bool canChangeOdometer;
}

/// Os campos de uma etapa, pelo nome. Cada um é criado quando aparece pela primeira vez.
class Fields {
  final _all = <String, TextEditingController>{};

  TextEditingController of(String key, [String initial = '']) =>
      _all.putIfAbsent(key, () => TextEditingController(text: initial));

  /// O que está escrito, sem os espaços das pontas.
  String text(String key) => _all[key]?.text.trim() ?? '';

  void dispose() {
    for (final controller in _all.values) {
      controller.dispose();
    }
  }
}

/// O que a pessoa precisa corrigir.
Never problem(String message) => throw ApiException(message);

/// Uma linha preenchida, pronta para guardar.
typedef FilledRow = ({String key, String name, Future<void> Function(String id) send});

/// Etapa com várias linhas. As que já foram guardadas saem do formulário: tentar de novo não
/// duplica nem perde o que a pessoa corrigir nas outras.
mixin StepRows<T extends StatefulWidget> on State<T> {
  final fields = Fields();
  final _ids = <String, String>{};
  final _saved = <String>{};
  final _extras = <String, int>{};

  bool isPending(String key) => !_saved.contains(key);

  /// Linhas a mais, que a pessoa inclui uma a uma.
  List<String> extraRows(String prefix, [int initial = 0]) => [
    for (var index = 0; index < (_extras[prefix] ?? initial); index++)
      if (isPending('$prefix-$index')) '$prefix-$index',
  ];

  Widget addRowButton(String prefix, String label, [int initial = 0]) => AddRowButton(
    label,
    onPressed: () => setState(() => _extras[prefix] = (_extras[prefix] ?? initial) + 1),
  );

  Future<void> saveRows(StepScope scope, List<FilledRow> rows) async {
    var done = 0;
    for (final (:key, :name, :send) in rows) {
      try {
        await send(_ids[key] ??= const Uuid().v4());
      } on ApiException catch (error) {
        if (done > 0) {
          setState(() {});
          await scope.refresh();
        }
        problem('$name: ${error.message}${done > 0 ? ' O que vem antes já foi salvo.' : ''}');
      }
      _saved.add(key);
      done++;
    }
  }

  @override
  void dispose() {
    fields.dispose();
    super.dispose();
  }
}

/// Guarda o que foi preenchido e vai para a próxima etapa.
class StepForm extends StatefulWidget {
  const StepForm({
    super.key,
    required this.scope,
    required this.onSubmit,
    required this.children,
    this.skip,
  });

  final StepScope scope;

  /// Falha com um `ApiException` quando há o que corrigir.
  final Future<void> Function() onSubmit;
  final List<Widget> children;

  /// Texto do atalho para seguir sem guardar nada. Sem ele, a etapa é obrigatória.
  final String? skip;

  @override
  State<StepForm> createState() => _StepFormState();
}

class _StepFormState extends State<StepForm> {
  bool _sending = false;
  String? _error;

  Future<void> _submit() async {
    if (_sending) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _sending = true;
      _error = null;
    });
    final scope = widget.scope;
    try {
      await widget.onSubmit();
      await scope.refresh();
      if (mounted) scope.next();
    } on Object catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 16,
    children: [
      ...widget.children,
      if (_error case final error?) FormError(error),
      FilledButton(
        onPressed: _sending ? null : _submit,
        child: Text(_sending ? 'Aguarde…' : widget.scope.submitLabel),
      ),
      if (widget.skip case final skip?)
        OutlinedButton(onPressed: _sending ? null : widget.scope.next, child: Text(skip)),
    ],
  );
}

enum FieldKind {
  text(TextInputType.text),
  number(TextInputType.number),
  amount(TextInputType.numberWithOptions(decimal: true)),
  phone(TextInputType.phone);

  const FieldKind(this.keyboard);

  final TextInputType keyboard;
}

class StepField extends StatelessWidget {
  const StepField(
    this.label,
    this.controller, {
    super.key,
    this.kind = FieldKind.text,
    this.hint,
    this.maxLength = 60,
    this.capitalization = TextCapitalization.sentences,
    this.autofill,
    this.onChanged,
  });

  final String label;
  final TextEditingController controller;
  final FieldKind kind;
  final String? hint;
  final int maxLength;
  final TextCapitalization capitalization;
  final String? autofill;
  final VoidCallback? onChanged;

  @override
  Widget build(BuildContext context) => TextField(
    controller: controller,
    keyboardType: kind.keyboard,
    textInputAction: TextInputAction.next,
    textCapitalization: kind == FieldKind.text ? capitalization : TextCapitalization.none,
    maxLength: kind == FieldKind.amount ? 24 : maxLength,
    buildCounter: noCounter,
    autofillHints: autofill == null ? null : [autofill!],
    onChanged: onChanged == null ? null : (_) => onChanged!(),
    decoration: InputDecoration(labelText: label, helperText: hint, helperMaxLines: 5),
  );
}

/// Lista de escolha. As opções vão do valor da API ao nome.
class StepSelect extends StatelessWidget {
  const StepSelect(
    this.label, {
    super.key,
    required this.options,
    required this.value,
    required this.onChanged,
    this.hint,
  });

  final String label;
  final Map<String, String> options;
  final String? value;
  final ValueChanged<String> onChanged;
  final String? hint;

  @override
  Widget build(BuildContext context) => DropdownButtonFormField<String>(
    initialValue: value,
    isExpanded: true,
    decoration: InputDecoration(labelText: label, helperText: hint, helperMaxLines: 5),
    items: [
      for (final MapEntry(:key, value: name) in options.entries)
        DropdownMenuItem(
          value: key,
          child: Text(name, overflow: TextOverflow.ellipsis),
        ),
    ],
    onChanged: (value) => onChanged(value!),
  );
}

class StepCheckbox extends StatelessWidget {
  const StepCheckbox(this.label, {super.key, required this.value, required this.onChanged});

  final String label;
  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => CheckboxListTile(
    value: value,
    onChanged: (value) => onChanged(value!),
    title: Text(label),
    contentPadding: EdgeInsets.zero,
    controlAffinity: ListTileControlAffinity.leading,
  );
}

class AddRowButton extends StatelessWidget {
  const AddRowButton(this.label, {super.key, required this.onPressed});

  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) =>
      OutlinedButton.icon(onPressed: onPressed, icon: const Icon(Icons.add), label: Text(label));
}

/// O que já está guardado nesta etapa.
class DoneList extends StatelessWidget {
  const DoneList(this.items, {super.key, this.onRemove});

  final List<SetupItem> items;
  final ValueChanged<String>? onRemove;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (final SetupItem(:id, :name, :detail) in items)
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.check_circle, color: Brand.sucesso),
          title: Text(name),
          subtitle: Text(detail),
          trailing: onRemove == null
              ? null
              : IconButton(
                  tooltip: 'Tirar $name',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () => onRemove!(id),
                ),
        ),
    ],
  );
}

/// Rótulos e valores em um quadro, com o total embaixo.
class SummaryBox extends StatelessWidget {
  const SummaryBox(this.lines, {super.key, this.total});

  final List<(String, String)> lines;
  final (String, String)? total;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(color: Brand.primariaClaro, borderRadius: BorderRadius.circular(12)),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 6,
        children: [
          for (final (label, value) in lines) _line(label, value, FontWeight.w500, 16),
          if (total case (final label, final value)) ...[
            const Divider(height: 8, color: Brand.primaria),
            _line(label, value, FontWeight.w700, 18),
          ],
        ],
      ),
    ),
  );

  Widget _line(String label, String value, FontWeight weight, double size) => MergeSemantics(
    child: Row(
      spacing: 16,
      children: [
        Expanded(
          child: Text(label, style: TextStyle(fontSize: size)),
        ),
        Text(
          value,
          style: TextStyle(fontSize: size, fontWeight: weight),
        ),
      ],
    ),
  );
}
