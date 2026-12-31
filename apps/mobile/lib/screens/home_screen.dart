import 'package:material_ui/material_ui.dart';

import '../access_lock.dart';
import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../notices.dart';
import '../offline/sync_service.dart';
import '../setup/setup_entry.dart';
import '../theme.dart';
import '../widgets/message.dart';
import '../widgets/movement_fields.dart';
import '../widgets/open_form.dart';
import '../widgets/sync_banner.dart';
import 'account_screen.dart';
import 'edit_screen.dart';
import 'entries_screen.dart';
import 'invoice_screen.dart';
import 'movement_screen.dart';
import 'notices_screen.dart';
import 'obligation_screen.dart';
import 'obligations_view.dart';
import 'quote_screen.dart';
import 'products_screen.dart';
import 'purchases_screen.dart';
import 'quote_details_screen.dart';
import 'quotes_view.dart';
import 'settle_screen.dart';
import 'summary_view.dart';
import 'titles_view.dart';
import 'transfer_screen.dart';
import 'unsent_screen.dart';
import 'vehicles_screen.dart';

enum _Tab {
  summary('Resumo', Icons.home_outlined),
  quotes('Vendas', Icons.request_quote_outlined),
  titles('Em aberto', Icons.event_note_outlined),
  obligations('Obrigações', Icons.fact_check_outlined);

  const _Tab(this.label, this.icon);

  final String label;
  final IconData icon;
}

/// Resumo do mês, orçamentos, valores em aberto e obrigações do MEI.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.sync, required this.lock});

  final SyncService sync;
  final AccessLock lock;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  _Tab _tab = _Tab.summary;
  late final AppLifecycleListener _lifecycle;

  SyncService get _sync => widget.sync;

  @override
  void initState() {
    super.initState();
    // Na volta, algo pode ter mudado no site, e a internet pode ter voltado.
    _lifecycle = AppLifecycleListener(onShow: _sync.resume, onHide: _sync.pause);
    _sync.start();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _sync.stop();
    super.dispose();
  }

  Future<void> _open(Widget Function(Workspace workspace) form) => openForm(context, _sync, form);

  void _editEntry(Entry entry) =>
      _open((workspace) => EditEntryScreen(workspace: workspace, entry: entry));

  void _openEntries() => openScreen(context, EntriesScreen(sync: _sync, onOpen: _editEntry));

  void _openProducts() => openScreen(context, ProductsScreen(sync: _sync));

  void _openPurchases() => openScreen(context, PurchasesScreen(sync: _sync));

  void _openVehicles() => openScreen(context, VehiclesScreen(sync: _sync));

  void _openUnsent() => openScreen(context, UnsentScreen(sync: _sync));

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: _sync, builder: _content);

  Widget _content(BuildContext context, Widget? _) {
    final workspace = _sync.workspace;
    final summary = workspace?.summary;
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
          if (workspace != null && workspace.blocker == null)
            _Bell(
              count: noticesOf(workspace, todayInBrazil()).length,
              onPressed: () => openScreen(context, NoticesScreen(sync: _sync)),
            ),
          IconButton(
            tooltip: 'Conta',
            icon: const Icon(Icons.account_circle_outlined),
            onPressed: () => openScreen(
              context,
              AccountScreen(sync: _sync, lock: widget.lock, workspace: workspace),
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
        _Tab.quotes => FloatingActionButton.extended(
          onPressed: () => _open((workspace) => QuoteScreen(workspace: workspace)),
          icon: const Icon(Icons.add),
          label: const Text('Orçamento'),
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
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SyncBanner(sync: _sync, onOpen: _openUnsent),
          SetupBanner(_sync),
          Expanded(child: _body(workspace, summary, tab)),
        ],
      ),
    );
  }

  Widget _body(Workspace? workspace, Summary? summary, _Tab tab) {
    if (workspace == null) {
      return _sync.isLoading
          ? const Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando'))
          : FullMessage(title: errorText(_sync.error), onAction: _sync.sync);
    }
    if (needsCompany(_sync)) return SetupInvite(_sync);
    if (workspace.blocker case final blocker?) {
      return FullMessage(
        title: blocker.title,
        text: '${blocker.text}\n\n${_sync.api.site.host}',
        onAction: _sync.sync,
      );
    }
    final today = todayInBrazil();
    return RefreshIndicator(
      onRefresh: _sync.sync,
      child: switch (tab) {
        _Tab.summary => SummaryView(
          summary: summary!,
          name: workspace.name,
          today: today,
          catalog: workspace.hasStock ? workspace.catalog : const [],
          vehicles: workspace.vehicles,
          onProducts: _openProducts,
          onPurchases: _openPurchases,
          onEntry: _editEntry,
          onAllEntries: _openEntries,
          onTransfer: () => _open((workspace) => TransferScreen(workspace: workspace)),
        ),
        _Tab.quotes => QuotesView(
          quotes: summary!.quotes,
          today: today,
          onProducts: _openProducts,
          onPurchases: workspace.hasStock ? _openPurchases : null,
          onVehicles: workspace.hasVehicles ? _openVehicles : null,
          onOpen: (quote) =>
              _open((workspace) => QuoteDetailsScreen(workspace: workspace, quote: quote)),
        ),
        _Tab.titles => TitlesView(
          summary: summary!,
          today: today,
          onOpen: (item) => _open(
            (workspace) => switch (item) {
              OpenTitle() => SettleScreen(workspace: workspace, title: item),
              Invoice() => InvoiceScreen(workspace: workspace, invoice: item),
            },
          ),
        ),
        _Tab.obligations => ObligationsView(
          obligations: summary!.obligations!,
          today: today,
          onOpen: (item) =>
              _open((workspace) => ObligationScreen(workspace: workspace, obligation: item)),
        ),
      },
    );
  }
}

/// Leva aos avisos e mostra quantos há.
class _Bell extends StatelessWidget {
  const _Bell({required this.count, required this.onPressed});

  final int count;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: count == 0 ? 'Avisos' : 'Avisos: $count',
    onPressed: onPressed,
    icon: ExcludeSemantics(
      child: Badge(
        isLabelVisible: count > 0,
        label: Text(count > 99 ? '99+' : '$count'),
        backgroundColor: Brand.acao,
        textColor: Colors.white,
        child: const Icon(Icons.notifications_outlined),
      ),
    ),
  );
}
