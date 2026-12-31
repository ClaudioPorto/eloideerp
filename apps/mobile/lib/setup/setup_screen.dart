import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../format.dart';
import '../offline/sync_service.dart';
import '../theme.dart';
import '../vehicles.dart';
import '../widgets/message.dart';
import '../widgets/notice.dart';
import 'company_steps.dart';
import 'money_steps.dart';
import 'setup.dart';
import 'setup_draft.dart';
import 'setup_store.dart';
import 'step_form.dart';
import 'vehicle_steps.dart';

/// O título e o porquê de cada pergunta.
const _texts = <StepId, (String, String)>{
  StepId.company: (
    'Cadastre sua empresa',
    'O EloideERP atende MEI, e cada conta tem uma empresa. São algumas perguntas, uma de cada vez. '
        'Nada é salvo antes de você conferir tudo, na última etapa.',
  ),
  StepId.activity: (
    'O que a sua empresa faz?',
    'O sistema mostra só o que o seu ramo usa, e as próximas perguntas dependem desta resposta. '
        'Confira ou procure a atividade.',
  ),
  StepId.salary: (
    'Quanto você quer ganhar?',
    'No MEI, você é o dono e também quem trabalha. O sistema cadastra você como colaborador e separa '
        'o seu salário e os encargos do dinheiro da empresa.',
  ),
  StepId.vehicle: (
    'Qual é o seu veículo?',
    'Com ele, o sistema calcula quanto custa cada km e o lucro de cada dia de trabalho.',
  ),
  StepId.fuels: (
    'Quanto ele gasta de combustível?',
    'Um valor aproximado serve. O sistema acerta sozinho com os seus abastecimentos.',
  ),
  StepId.parts: (
    'O que se gasta com os km?',
    'Pneus, óleo e freios acabam aos poucos. O sistema põe um pedaço de cada um no custo do km e '
        'avisa quando a troca estiver perto.',
  ),
  StepId.costs: (
    'Quanto ele custa por ano?',
    'Rodando ou parado, o veículo tem estes custos. O sistema divide pelos km do ano.',
  ),
  StepId.money: (
    'Onde fica o dinheiro da empresa?',
    'O sistema parte do que você tem hoje e acompanha o saldo a cada entrada e saída.',
  ),
  StepId.categories: (
    'De onde vem e para onde vai o dinheiro?',
    'As categorias separam os ganhos e os gastos nos relatórios. Já marcamos as mais comuns do seu '
        'ramo: desmarque o que não usa.',
  ),
  StepId.bills: (
    'O que você paga todo mês?',
    'São as contas que vencem mesmo se você não trabalhar.',
  ),
};

/// Cadastro passo a passo, igual ao do site. Sem `companyId`, é uma empresa nova: a pessoa preenche
/// tudo, confere, e só então salva. Com ele, completa o que falta, e cada etapa é salva na hora.
/// Devolve a mensagem de sucesso.
class SetupScreen extends StatefulWidget {
  const SetupScreen({super.key, required this.sync, this.companyId});

  final SyncService sync;
  final String? companyId;

  @override
  State<SetupScreen> createState() => _SetupScreenState();
}

class _SetupScreenState extends State<SetupScreen> {
  final _today = todayInBrazil();
  late final _api = SetupApi(widget.sync.api);
  late SetupDraft _draft = SetupDraft(widget.sync.setup ?? const {});
  SetupData? _data;
  Object? _loadError;

  /// `null` é a tela final.
  StepId? _step;
  ({int done, int total})? _progress;
  SetupFailure? _failure;

  bool get _isDraft => widget.companyId == null;

  /// Depois que começou a salvar, o que já foi salvo não muda mais aqui.
  bool get _isPartlySaved => _draft.companyId != null;

  @override
  void initState() {
    super.initState();
    _isDraft ? _start(_draft.data) : _load();
  }

  void _start(SetupData data) {
    _data = data;
    _step = data.missing.firstOrNull?.id;
  }

  Future<void> _load() async {
    setState(() => _loadError = null);
    try {
      final data = await _api.load(widget.companyId!, _today);
      if (mounted) setState(() => _start(data));
    } on Object catch (error) {
      if (mounted) setState(() => _loadError = error);
    }
  }

  Future<void> _keep() async {
    await widget.sync.keepSetup(_draft.toJson());
    if (mounted) setState(() => _data = _draft.data);
  }

  Future<void> _refresh() async {
    if (_isDraft) return;
    final data = await _api.load(widget.companyId!, _today);
    if (mounted) setState(() => _data = data);
  }

  void _goTo(StepId? step) {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _step = _data!.reachable(step);
      _failure = null;
    });
  }

  int get _position =>
      _step == null ? _data!.steps.length : _data!.steps.indexWhere((step) => step.id == _step);

  SetupStep? get _previous => _data?.steps.take(_position).lastOrNull;

  void _next() => _goTo(_data!.steps.elementAtOrNull(_position + 1)?.id);

  Future<void> _restart() async {
    final isPartlySaved = _isPartlySaved;
    final confirmed = await confirm(
      context,
      title: isPartlySaved ? 'Desistir do que falta?' : 'Começar de novo?',
      text: isPartlySaved
          ? 'O que já foi salvo continua. O resto será apagado deste aparelho, e você pode '
                'cadastrar depois.'
          : 'O que você preencheu será apagado deste aparelho.',
      action: isPartlySaved ? 'Apagar o que falta' : 'Apagar o que preenchi',
    );
    if (!confirmed) return;
    await widget.sync.keepSetup(null);
    if (isPartlySaved) {
      await widget.sync.sync();
      if (mounted) Navigator.of(context).pop();
      return;
    }
    if (mounted) setState(() => _start((_draft = SetupDraft()).data));
  }

  Future<void> _save() async {
    if (_progress != null) return;
    setState(() {
      _failure = null;
      _progress = (done: 0, total: 1);
    });
    try {
      await _draft.save(
        _api,
        keep: () => widget.sync.keepSetup(_draft.toJson()),
        onProgress: (done, total) {
          if (mounted) setState(() => _progress = (done: done, total: total));
        },
      );
      await widget.sync.keepSetup(null);
      await widget.sync.sync();
      if (mounted) Navigator.of(context).pop('Empresa cadastrada. Já dá para usar o app.');
    } on SetupFailure catch (failure) {
      if (mounted) setState(() => _failure = failure);
    } finally {
      if (mounted) setState(() => _progress = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final previous = _previous;
    return PopScope(
      canPop: previous == null && _progress == null,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _progress == null) _goTo(previous!.id);
      },
      child: Scaffold(
        appBar: AppBar(
          leading: IconButton(
            tooltip: 'Continuar depois',
            icon: const Icon(Icons.close),
            onPressed: _progress == null ? () => Navigator.of(context).pop() : null,
          ),
          title: const Text('Cadastro'),
          actions: [
            if (_isDraft && _draft.company != null)
              IconButton(
                tooltip: _isPartlySaved ? 'Desistir do que falta' : 'Começar de novo',
                icon: Icon(_isPartlySaved ? Icons.delete_outline : Icons.restart_alt),
                onPressed: _progress == null ? _restart : null,
              ),
          ],
        ),
        body: switch (_data) {
          final data? => _guide(data, previous),
          null when _loadError != null => FullMessage(
            title: errorText(_loadError),
            onAction: _load,
          ),
          null => const Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando')),
        },
      ),
    );
  }

  Widget _guide(SetupData data, SetupStep? previous) {
    final step = _step;
    final (title, intro) = step == null ? _finalTexts(data) : _texts[step]!;
    final total = data.steps.length;
    return SingleChildScrollView(
      // Cada etapa começa do alto.
      key: ValueKey(step),
      padding: const EdgeInsets.fromLTRB(16, 20, 16, 32),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 560),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 16,
            children: [
              Text(
                step == null
                    ? 'Resumo do cadastro'
                    : 'Etapa ${_position + 1}${data.knowsAllSteps ? ' de $total' : ''}',
                style: const TextStyle(color: Brand.primaria, fontWeight: FontWeight.w600),
              ),
              if (data.knowsAllSteps)
                ExcludeSemantics(
                  child: LinearProgressIndicator(
                    value: step == null ? 1 : (_position + 1) / total,
                    minHeight: 8,
                    borderRadius: BorderRadius.circular(4),
                    backgroundColor: Brand.areia,
                  ),
                ),
              Semantics(
                header: true,
                child: Text(
                  title,
                  style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
                ),
              ),
              Text(intro),
              step == null ? _summary(data) : _content(step, data),
              if (previous != null)
                TextButton(
                  onPressed: _progress == null ? () => _goTo(previous.id) : null,
                  child: Text('Voltar para ${previous.id.title}'),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _content(StepId step, SetupData data) {
    final scope = StepScope(
      data: data,
      store: _isDraft ? DraftStore(_draft, _api, _keep) : _api.storeOf(widget.companyId!),
      api: _api,
      today: _today,
      submitLabel: _isDraft ? 'Continuar' : 'Salvar e continuar',
      refresh: _refresh,
      next: _next,
      onRemove: _isDraft && !_isPartlySaved
          ? (id) {
              _draft.remove(id);
              _keep();
            }
          : null,
      canChangeOdometer: _isDraft && !_draft.saved.contains(_draft.vehicle?['id']),
    );
    return switch (step) {
      StepId.company when _isPartlySaved => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 16,
        children: [
          Text('${data.legalName} já foi salva. Falta salvar o resto.'),
          FilledButton(onPressed: _next, child: const Text('Continuar')),
        ],
      ),
      StepId.company => CompanyStep(
        scope: scope,
        company: _draft.company,
        onReady: (company, activities) {
          _draft
            ..company = company
            ..activities = activities ?? _draft.activities;
          return _keep();
        },
      ),
      StepId.activity => ActivityStep(scope: scope),
      StepId.salary => SalaryStep(scope: scope),
      StepId.vehicle => VehicleStep(scope: scope),
      StepId.fuels => FuelStep(scope: scope),
      StepId.parts => PartsStep(scope: scope),
      StepId.costs => CostsStep(scope: scope),
      StepId.money => MoneyStep(scope: scope),
      StepId.categories => CategoriesStep(scope: scope),
      StepId.bills => BillsStep(scope: scope),
    };
  }

  (String, String) _finalTexts(SetupData data) => switch (data) {
    _ when _isPartlySaved => ('Confira e salve', 'Uma parte já foi salva. Falta o resto.'),
    _ when _isDraft => (
      'Confira e salve',
      'Nada foi salvo ainda. Toque em uma etapa para corrigir e, quando estiver tudo certo, salve.',
    ),
    SetupData(blocking: [_, ...]) => (
      'Falta pouco para começar',
      'Complete o que está marcado abaixo para o sistema funcionar.',
    ),
    SetupData(missing: [_, ...]) => (
      'Já dá para começar',
      'O principal está cadastrado. Complete o resto quando puder, para os números saírem certos.',
    ),
    _ => ('Tudo pronto para começar', 'O sistema já tem os dados de que precisa.'),
  };

  Widget _summary(SetupData data) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 16,
    children: [
      if (_draft.company case final company? when _isDraft)
        Text(
          '${company['legalName']}, CNPJ ${formatCnpj(company['cnpj'])}',
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
      if (data.vehicle case final vehicle? when data.usesVehicle) CostSoFar(vehicle),
      if (data.goal case final goal? when goal.dailyTarget != null) _GoalSummary(goal),
      Column(children: [for (final step in data.steps) _status(step)]),
      if (_isDraft && data.blocking.isNotEmpty)
        const Notice(
          'Dá para salvar assim e completar o que falta depois, mas o sistema só fica pronto para '
          'usar com tudo o que está marcado.',
        ),
      if (_failure case SetupFailure(:final step, :final name, :final error)) ...[
        FormError([?name, errorText(error)].join(': ')),
        if (error is! TemporaryFailure)
          TextButton(onPressed: () => _goTo(step), child: Text('Corrigir em ${step.title}')),
      ],
      FilledButton(
        onPressed: !_isDraft
            ? () => Navigator.of(context).pop()
            : _progress == null
            ? _save
            : null,
        child: Text(switch (_progress) {
          _ when !_isDraft => 'Ir para o app',
          null => 'Salvar e começar a usar',
          _ => 'Salvando…',
        }),
      ),
      if (_progress case (:final done, :final total))
        Semantics(
          liveRegion: true,
          child: Text(
            'Salvando ${done < total ? done + 1 : total} de $total. Não feche o app.',
            textAlign: TextAlign.center,
          ),
        ),
    ],
  );

  Widget _status(SetupStep step) {
    final (:id, :done, :need) = step;
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: Icon(
        done ? Icons.check_circle : Icons.error_outline,
        color: done
            ? Brand.sucesso
            : need == Need.optional
            ? Brand.primaria
            : Brand.alerta,
      ),
      title: Text(id.title),
      subtitle: Text(
        done
            ? 'Pronto'
            : need == Need.optional
            ? 'Nenhuma'
            : 'Falta',
      ),
      trailing: const Icon(Icons.chevron_right),
      onTap: _progress == null ? () => _goTo(id) : null,
    );
  }
}

/// A meta do dia, conta por conta.
class _GoalSummary extends StatelessWidget {
  const _GoalSummary(this.goal);

  final SetupGoal goal;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 12,
    children: [
      Semantics(
        header: true,
        child: const Text(
          'Sua meta do dia',
          style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
        ),
      ),
      SummaryBox(
        [for (final (label, amount) in goal.lines) (label, formatReais(amount))],
        total: ('Total para pagar no mês', formatReais(goal.monthlyTotal)),
      ),
      if (goal.driving case final driving?)
        SummaryBox([
          ('Esse total, dividido por ${goal.daysPerMonth} dias', formatReais(goal.dailyTarget!)),
          (
            'Combustível e desgaste de um dia, em ${formatKm(driving['kilometers'])}',
            formatReais(driving['cost']),
          ),
        ]),
      DecoratedBox(
        decoration: BoxDecoration(color: Brand.acaoClaro, borderRadius: BorderRadius.circular(12)),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: MergeSemantics(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  goal.driving == null
                      ? 'Meta: precisa sobrar por dia, em ${goal.daysPerMonth} dias de trabalho'
                      : 'Meta: fature por dia, em ${goal.daysPerMonth} dias de trabalho',
                  style: const TextStyle(color: Brand.acao, fontWeight: FontWeight.w600),
                ),
                Text(
                  formatReais(goal.driving?['revenue'] ?? goal.dailyTarget!),
                  style: const TextStyle(
                    color: Brand.acao,
                    fontSize: 24,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
      if (goal.driving case final driving?) ...[
        SummaryBox([('Por km rodado', formatReais(goal.revenuePerKm!))]),
        Text(
          'Faturando isso com ${formatKm(driving['kilometers'])} por dia, você paga o combustível e '
          'todas as contas acima.',
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        Text(
          'Sem o seu salário, só para as contas e os encargos, fature '
          '${formatReais(sumAmounts([goal.dailyMinimum!, driving['cost']]))} por dia.',
          style: const TextStyle(fontSize: 13),
        ),
      ] else
        Text(
          'Sem o seu salário, só para as contas e os encargos, precisa sobrar '
          '${formatReais(goal.dailyMinimum!)} por dia.',
          style: const TextStyle(fontSize: 13),
        ),
    ],
  );
}
