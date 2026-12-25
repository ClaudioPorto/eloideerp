import 'package:material_ui/material_ui.dart';

import '../api/workspace.dart';
import '../offline/sync_service.dart';
import '../widgets/message.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key, required this.sync, this.workspace});

  final SyncService sync;

  /// `null` se os dados não carregaram. Sair continua possível.
  final Workspace? workspace;

  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  bool _sending = false;
  String? _error;

  Future<void> _signOut() async {
    setState(() {
      _sending = true;
      _error = null;
    });
    // Uma última chance de enviar, para não apagar à toa.
    final sync = widget.sync;
    if (sync.waitingCount > 0) await sync.sync();
    if (!mounted) return;
    if (sync.unsent.length case final count when count > 0) {
      final confirmed = await confirm(
        context,
        title: 'Sair e apagar?',
        text: count == 1
            ? 'Um registro ainda não foi enviado e está só neste aparelho. Se você sair, ele será '
                  'apagado.'
            : '$count registros ainda não foram enviados e estão só neste aparelho. Se você sair, '
                  'eles serão apagados.',
        action: 'Sair e apagar',
      );
      if (!mounted) return;
      if (!confirmed) return setState(() => _sending = false);
    }
    try {
      // Ao terminar, o app volta para a entrada.
      await sync.signOut();
    } on Exception catch (error) {
      if (mounted) {
        setState(() {
          _error = errorText(error);
          _sending = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Conta')),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (widget.workspace case final workspace?) ...[
          Card(
            child: ListTile(
              leading: const Icon(Icons.account_circle_outlined),
              title: Text(workspace.name),
              subtitle: Text(workspace.email),
            ),
          ),
          const SizedBox(height: 16),
        ],
        Text(
          'O contrato, os cadastros e os relatórios completos ficam em ${widget.sync.api.site.host}.',
        ),
        const SizedBox(height: 16),
        if (_error case final error?) ...[FormError(error), const SizedBox(height: 16)],
        OutlinedButton(
          onPressed: _sending ? null : _signOut,
          child: Text(_sending ? 'Saindo…' : 'Sair'),
        ),
        const SizedBox(height: 16),
        TextButton(
          onPressed: () => showLicensePage(context: context, applicationName: 'EloideERP'),
          child: const Text('Licenças de software'),
        ),
      ],
    ),
  );
}
