import 'package:material_ui/material_ui.dart';

import '../access_lock.dart';
import '../api/api_client.dart';
import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/message.dart';
import 'account_screen.dart';
import 'invoice_screen.dart';
import 'movement_screen.dart';
import 'obligation_screen.dart';
import 'obligations_view.dart';
import 'settle_screen.dart';
import 'summary_view.dart';
import 'titles_view.dart';
import 'transfer_screen.dart';

enum _Tab {
  summary('Resumo', Icons.home_outlined),
  titles('Em aberto', Icons.event_note_outlined),
  obligations('Obrigações', Icons.fact_check_outlined);

  const _Tab(this.label, this.icon);

  final String label;
  final IconData icon;
}

/// Resumo do mês, valores em aberto e obrigações do MEI.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.api, required this.lock});

  final ApiClient api;
  final AccessLock lock;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Workspace? _workspace;
  Summary? _summary;
  Object? _error;
  _Tab _tab = _Tab.summary;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// Lê tudo de novo, porque o contrato e a empresa podem ter mudado no site.
  Future<void> _load() async {
    if (_error != null) setState(() => _error = null);
    try {
      final workspace = await Workspace.load(widget.api);
      final summary = workspace.blocker == null ? await workspace.summary(todayInBrazil()) : null;
      if (!mounted) return;
      setState(() {
        _workspace = workspace;
        _summary = summary;
      });
    } on SessionEnded {
      // O app já voltou para a entrada.
    } on Object catch (error) {
      if (!mounted) return;
      if (_summary == null) {
        setState(() => _error = error);
      } else {
        // Os números anteriores continuam na tela.
        _notify(errorText(error));
      }
    }
  }

  void _notify(String message) => ScaffoldMessenger.of(context)
    ..clearSnackBars()
    ..showSnackBar(SnackBar(content: Text(message)));

  /// Abre um formulário. Se ele gravou algo, avisa e lê os números de novo.
  Future<void> _open(Widget Function(Workspace workspace) screen) async {
    final saved = await Navigator.of(context)
        .push<String>(MaterialPageRoute(builder: (_) => screen(_workspace!)));
    if (saved == null || !mounted) return;
    _notify(saved);
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final workspace = _workspace;
    final summary = _workspace?.blocker == null ? _summary : null;
    final tabs = [
      for (final tab in _Tab.values)
        if (tab != _Tab.obligations || summary?.obligations != null) tab,
    ];
    // O recurso fiscal pode ter saído do contrato com a aba aberta.
    final tab = tabs.contains(_tab) ? _tab : _Tab.summary;
    return Scaffold(
      appBar: AppBar(
        title: Text(switch (workspace?.companyName) {
          final name? when name.isNotEmpty => name,
          _ => 'EloideERP',
        }),
        actions: [
          IconButton(
            tooltip: 'Conta',
            icon: const Icon(Icons.account_circle_outlined),
            onPressed: () => Navigator.of(context).push<void>(
              MaterialPageRoute(
                builder: (_) =>
                    AccountScreen(api: widget.api, lock: widget.lock, workspace: workspace),
              ),
            ),
          ),
        ],
      ),
      floatingActionButton: switch (tab) {
        _ when summary == null => null,
        _Tab.summary => FloatingActionButton.extended(
          onPressed: () => _open((workspace) => MovementScreen(workspace: workspace)),
          icon: const Icon(Icons.add),
          label: const Text('Registrar'),
        ),
        _Tab.titles => FloatingActionButton.extended(
          onPressed: () =>
              _open((workspace) => MovementScreen(workspace: workspace, start: Origin.later)),
          icon: const Icon(Icons.add),
          label: const Text('Registrar'),
        ),
        _Tab.obligations => null,
      },
      bottomNavigationBar: summary == null
          ? null
          : NavigationBar(
              selectedIndex: tabs.indexOf(tab),
              onDestinationSelected: (index) => setState(() => _tab = tabs[index]),
              destinations: [
                for (final tab in tabs)
                  NavigationDestination(icon: Icon(tab.icon), label: tab.label),
              ],
            ),
      body: switch ((workspace?.blocker, summary)) {
        _ when _error != null => FullMessage(title: errorText(_error), onAction: _load),
        (final blocker?, _) => FullMessage(
          title: blocker.title,
          text: '${blocker.text}\n\n${widget.api.site.host}',
          onAction: _load,
        ),
        (_, final summary?) => RefreshIndicator(
          onRefresh: _load,
          child: switch (tab) {
            _Tab.summary => SummaryView(
              summary: summary,
              name: workspace!.name,
              today: todayInBrazil(),
              onTransfer: () => _open((workspace) => TransferScreen(workspace: workspace)),
            ),
            _Tab.titles => TitlesView(
              summary: summary,
              today: todayInBrazil(),
              onOpen: (item) => _open(
                (workspace) => switch (item) {
                  OpenTitle() => SettleScreen(workspace: workspace, title: item),
                  Invoice() => InvoiceScreen(workspace: workspace, invoice: item),
                },
              ),
            ),
            _Tab.obligations => ObligationsView(
              obligations: summary.obligations!,
              today: todayInBrazil(),
              onOpen: (item) =>
                  _open((workspace) => ObligationScreen(workspace: workspace, obligation: item)),
            ),
          },
        ),
        _ => const Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando')),
      },
    );
  }
}
