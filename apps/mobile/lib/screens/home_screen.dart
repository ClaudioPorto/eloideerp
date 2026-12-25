import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../widgets/message.dart';
import 'account_screen.dart';
import 'entry_screen.dart';
import 'summary_view.dart';

/// Resumo do mês, com o botão de lançar.
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.api});

  final ApiClient api;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  Workspace? _workspace;
  Summary? _summary;
  Object? _error;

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

  Future<void> _addEntry() async {
    final saved = await Navigator.of(context)
        .push<bool>(MaterialPageRoute(builder: (_) => EntryScreen(workspace: _workspace!)));
    if (saved != true || !mounted) return;
    _notify('Lançamento salvo.');
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final workspace = _workspace;
    final summary = _summary;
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
                builder: (_) => AccountScreen(api: widget.api, workspace: workspace),
              ),
            ),
          ),
        ],
      ),
      floatingActionButton: summary == null
          ? null
          : FloatingActionButton.extended(
              onPressed: _addEntry,
              icon: const Icon(Icons.add),
              label: const Text('Lançar'),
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
          child: SummaryView(summary: summary, name: workspace!.name, today: todayInBrazil()),
        ),
        _ => const Center(child: CircularProgressIndicator(semanticsLabel: 'Carregando')),
      },
    );
  }
}
