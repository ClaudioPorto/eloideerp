import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../format.dart';
import '../theme.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';
import '../widgets/notice.dart';
import 'setup.dart';
import 'step_form.dart';

/// Primeiro o CNPJ, que preenche o que a consulta pública souber; depois, a pessoa confere.
class CompanyStep extends StatefulWidget {
  const CompanyStep({super.key, required this.scope, required this.company, required this.onReady});

  final StepScope scope;

  /// O que a pessoa já preencheu.
  final Json? company;

  /// `activities`: as da consulta pública. `null` se não houve uma consulta nova.
  final Future<void> Function(Json company, List<Activity>? activities) onReady;

  @override
  State<CompanyStep> createState() => _CompanyStepState();
}

/// O MEI passou a existir nesta data.
final _firstMeiDay = DateTime(2009, 7);

class _CompanyStepState extends State<CompanyStep> {
  late final _cnpj = TextEditingController(text: widget.company?['cnpj']);
  late final _legalName = TextEditingController(text: widget.company?['legalName']);
  late final _tradeName = TextEditingController(text: widget.company?['tradeName']);
  late DateTime? _meiSince = DateTime.tryParse(widget.company?['meiSince'] ?? '');
  late bool _typingCnpj = widget.company == null;
  ({Json? company, String? notice})? _lookup;
  bool _searching = false;
  String? _error;

  @override
  void dispose() {
    _cnpj.dispose();
    _legalName.dispose();
    _tradeName.dispose();
    super.dispose();
  }

  Future<void> _search() async {
    if (_searching) return;
    setState(() {
      _searching = true;
      _error = null;
    });
    try {
      final answer = await widget.scope.api.lookUp(_cnpj.text.trim());
      if (!mounted) return;
      setState(() {
        // Uma consulta nova vale mais do que o que estava preenchido.
        _lookup = answer;
        _legalName.text = answer.company?['legalName'] ?? '';
        _tradeName.text = answer.company?['tradeName'] ?? '';
        _meiSince = DateTime.tryParse(answer.company?['meiSince'] ?? '');
        _typingCnpj = false;
      });
    } on Object catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _searching = false);
    }
  }

  Future<void> _submit() async {
    final legalName = _legalName.text.trim();
    if (legalName.isEmpty) problem('Informe o nome empresarial.');
    final meiSince = _meiSince;
    if (meiSince == null || meiSince.isBefore(_firstMeiDay)) {
      problem('Informe desde quando é MEI: uma data entre 01/07/2009 e hoje.');
    }
    await widget.onReady(
      {
        'cnpj': _cnpj.text.trim(),
        'legalName': legalName,
        'tradeName': _tradeName.text.trim(),
        'meiSince': toApiDate(meiSince),
      },
      switch (_lookup?.company) {
        final found? => Activity.list(found['activities']),
        null => null,
      },
    );
  }

  @override
  Widget build(BuildContext context) => _typingCnpj ? _question() : _details();

  Widget _question() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 16,
    children: [
      TextField(
        controller: _cnpj,
        autocorrect: false,
        textCapitalization: TextCapitalization.characters,
        maxLength: 24,
        buildCounter: noCounter,
        onSubmitted: (_) => _search(),
        decoration: const InputDecoration(
          labelText: 'CNPJ',
          helperText:
              'Pode ter letras. A pontuação é opcional. Com ele, buscamos em uma consulta pública o '
              'nome da empresa e o que ela faz.',
          helperMaxLines: 5,
        ),
      ),
      if (_error case final error?) FormError(error),
      FilledButton(
        onPressed: _searching ? null : _search,
        child: Text(_searching ? 'Procurando…' : 'Continuar'),
      ),
    ],
  );

  Widget _details() => StepForm(
    scope: widget.scope,
    onSubmit: _submit,
    children: [
      Row(
        children: [
          Expanded(child: Text('CNPJ ${formatCnpj(_cnpj.text.trim())}')),
          TextButton(
            onPressed: () => setState(() => _typingCnpj = true),
            child: const Text('Trocar'),
          ),
        ],
      ),
      if (_lookup case (:final notice, company: _))
        Semantics(
          liveRegion: true,
          child: Text(notice ?? 'Achamos a empresa. Confira e corrija o que precisar.'),
        ),
      if (_lookup?.company?['isMei'] == false)
        const Notice(
          'Na consulta pública, esta empresa não aparece como MEI, e o EloideERP atende só MEI. A '
          'consulta pode estar atrasada: confira antes de continuar.',
        ),
      StepField(
        'Nome empresarial',
        _legalName,
        maxLength: 150,
        capitalization: TextCapitalization.words,
        hint: 'Também chamado de razão social.',
      ),
      DateField(
        label: 'MEI desde',
        value: _meiSince,
        first: _firstMeiDay,
        last: widget.scope.today,
        onChanged: (date) => setState(() => _meiSince = date),
      ),
      const Text('A data está no seu certificado de MEI (CCMEI).', style: TextStyle(fontSize: 13)),
      StepField(
        'Nome fantasia, se tiver',
        _tradeName,
        maxLength: 150,
        capitalization: TextCapitalization.words,
      ),
    ],
  );
}

/// O que a empresa faz. Cada mudança já é guardada.
class ActivityStep extends StatefulWidget {
  const ActivityStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<ActivityStep> createState() => _ActivityStepState();
}

class _ActivityStepState extends State<ActivityStep> {
  final _query = TextEditingController();
  bool _busy = false;
  String? _error;
  ({String text, List<Activity> options})? _found;

  List<Activity> get _chosen => widget.scope.data.activities;

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on Object catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _search() => _run(() async {
    final text = _query.text.trim();
    if (text.length < 2) problem('Digite pelo menos duas letras.');
    FocusScope.of(context).unfocus();
    final options = await widget.scope.api.findActivities(text);
    if (mounted) setState(() => _found = (text: text, options: options));
  });

  Future<void> _change(List<Activity> activities) => _run(() async {
    await widget.scope.store.setActivities(activities);
    await widget.scope.refresh();
    if (mounted) setState(() => _found = null);
  });

  @override
  Widget build(BuildContext context) {
    final options = [
      for (final option in _found?.options ?? const <Activity>[])
        if (!_chosen.any((item) => item.code == option.code)) option,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        if (_chosen.isEmpty) const Text('Nenhuma atividade ainda. Procure a sua aqui embaixo.'),
        for (final (index, activity) in _chosen.indexed) _row(activity, isMain: index == 0),
        TextField(
          controller: _query,
          maxLength: 100,
          buildCounter: noCounter,
          textInputAction: TextInputAction.search,
          onSubmitted: (_) => _search(),
          decoration: const InputDecoration(
            labelText: 'Incluir uma atividade',
            helperText:
                'Por exemplo: motorista de aplicativo, salão de beleza, padaria ou o código CNAE.',
            helperMaxLines: 5,
          ),
        ),
        OutlinedButton.icon(
          onPressed: _busy ? null : _search,
          icon: const Icon(Icons.search),
          label: Text(_busy ? 'Aguarde…' : 'Procurar'),
        ),
        if (_error case final error?) FormError(error),
        if (_found case (:final text, options: _) when options.isEmpty)
          Semantics(
            liveRegion: true,
            child: Text('Nada para incluir com “$text”. Tente outra palavra.'),
          ),
        for (final option in options)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.add_circle_outline, color: Brand.acao),
            title: Text(option.name),
            subtitle: Text(option.readableCode),
            onTap: _busy ? null : () => _change([..._chosen, option]),
          ),
        if (_chosen.isNotEmpty)
          FilledButton(onPressed: _busy ? null : widget.scope.next, child: const Text('Continuar')),
      ],
    );
  }

  Widget _row(Activity activity, {required bool isMain}) {
    final others = [
      for (final item in _chosen)
        if (item != activity) item,
    ];
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(activity.name, style: const TextStyle(fontWeight: FontWeight.w600)),
              Text('CNAE ${activity.readableCode}${isMain ? ', principal' : ''}'),
            ],
          ),
        ),
        if (!isMain)
          IconButton(
            tooltip: 'Tornar principal ${activity.name}',
            icon: const Icon(Icons.star_outline),
            onPressed: _busy ? null : () => _change([activity, ...others]),
          ),
        IconButton(
          tooltip: 'Retirar ${activity.name}',
          icon: const Icon(Icons.delete_outline),
          onPressed: _busy ? null : () => _change(others),
        ),
      ],
    );
  }
}

/// O salário do dono e os dias de trabalho: deles saem os encargos, a meta e os km do ano. No MEI, o
/// dono vira colaborador.
class SalaryStep extends StatefulWidget {
  const SalaryStep({super.key, required this.scope});

  final StepScope scope;

  @override
  State<SalaryStep> createState() => _SalaryStepState();
}

class _SalaryStepState extends State<SalaryStep> {
  final _fields = Fields();
  final _salaryFocus = FocusNode();
  late Json? _charges = _goal?.charges;
  String? _asked = '';

  SetupData get _data => widget.scope.data;
  SetupGoal? get _goal => _data.goal;

  @override
  void initState() {
    super.initState();
    _salaryFocus.addListener(() {
      if (!_salaryFocus.hasFocus) _showCharges();
    });
  }

  @override
  void dispose() {
    _salaryFocus.dispose();
    _fields.dispose();
    super.dispose();
  }

  /// Ao sair do campo do salário, os encargos aparecem calculados.
  Future<void> _showCharges() async {
    final salary = parsePrice(_fields.text('salary'));
    if (salary == _asked) return;
    _asked = salary;
    Json? charges;
    try {
      if (salary != null) charges = await widget.scope.api.chargesOf(salary);
    } on Object {
      // Os encargos só não aparecem agora. Ao continuar, a pessoa vê o motivo.
      _asked = '';
      return;
    }
    // Uma resposta atrasada não troca a do valor mais novo.
    if (mounted && _asked == salary) setState(() => _charges = charges);
  }

  Future<void> _submit() async {
    final salary =
        parsePrice(_fields.text('salary')) ??
        problem('Informe o seu salário em reais, como 3.000,00.');
    final days = int.tryParse(_fields.text('days')) ?? 0;
    if (days < 1 || days > 31) problem('Informe os dias de trabalho só com números, como 22.');
    final pay = {'monthlyIncome': salary, 'daysPerMonth': days};
    if (!_data.isMei) return widget.scope.store.setPay(pay);
    final payDay = int.tryParse(_fields.text('payDay')) ?? 0;
    if (payDay < 1 || payDay > 28) problem('Informe o dia do pagamento, de 1 a 28.');
    if (_fields.text('name').isEmpty) problem('Informe o seu nome.');
    final cpf = _fields.text('cpf').replaceAll(RegExp(r'\D'), '');
    if (cpf.length != 11) problem('Confira o CPF: ele tem 11 números.');
    if (_fields.text('specialty').isEmpty) problem('Informe o que você faz na empresa.');
    await widget.scope.store.setPay({
      ...pay,
      'payDay': payDay,
      'owner': {
        'name': _fields.text('name'),
        'document': cpf,
        'phone': _fields.text('phone'),
        'specialty': _fields.text('specialty'),
      },
    });
  }

  @override
  Widget build(BuildContext context) {
    final owner = ownerDefaults(_data);
    final salary = _goal?.salary;
    return StepForm(
      scope: widget.scope,
      onSubmit: _submit,
      skip: salary == null ? 'Não sei agora' : null,
      children: [
        if (_data.isMei) ...[
          StepField(
            'Seu nome',
            _fields.of('name', owner.name),
            maxLength: 120,
            capitalization: TextCapitalization.words,
            autofill: AutofillHints.name,
          ),
          StepField(
            'Seu CPF',
            _fields.of('cpf', formatCpf(owner.document)),
            kind: FieldKind.number,
            maxLength: 14,
          ),
          StepField(
            'Seu telefone com DDD, se quiser',
            _fields.of('phone', owner.phone),
            kind: FieldKind.phone,
            maxLength: 24,
          ),
          StepField(
            'O que você faz na empresa',
            _fields.of('specialty', owner.specialty),
            hint: 'Por exemplo, Motorista ou Cabeleireira.',
          ),
        ],
        Focus(
          focusNode: _salaryFocus,
          skipTraversal: true,
          child: StepField(
            'Seu salário por mês (R\$)',
            _fields.of('salary', salary == null ? '' : typedAmount(salary)),
            kind: FieldKind.amount,
            hint: 'Quanto quer ganhar: o que fica para você, além das contas.',
          ),
        ),
        StepField(
          'Quantos dias trabalha por mês',
          _fields.of('days', '${_goal?.daysPerMonth ?? ''}'),
          kind: FieldKind.number,
          maxLength: 2,
        ),
        if (_data.isMei)
          StepField(
            'Em que dia do mês você recebe',
            _fields.of('payDay', '${_data.payDay ?? 5}'),
            kind: FieldKind.number,
            maxLength: 2,
            hint:
                'Nesse dia, o sistema lembra de pagar o salário e reserva o dinheiro dos encargos. '
                'De 1 a 28.',
          ),
        if (_charges case final charges?) ...[
          const Text('Encargos deste salário', style: TextStyle(fontWeight: FontWeight.w600)),
          Semantics(
            liveRegion: true,
            child: SummaryBox([
              for (final (label, amount) in chargeLines(charges)) (label, formatReais(amount)),
            ]),
          ),
          const Text(
            'Quem é MEI não recebe 13º nem férias: guardando estes valores todo mês, você paga os '
            'seus. É uma estimativa, com o DAS de quem presta serviços.',
            style: TextStyle(fontSize: 13),
          ),
        ],
      ],
    );
  }
}
