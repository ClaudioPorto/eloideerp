import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../api/workspace.dart';
import '../widgets/message.dart';

class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key, required this.api, this.workspace});

  final ApiClient api;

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
    try {
      // Ao terminar, o app volta para a entrada.
      await widget.api.signOut();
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
          'O contrato, os cadastros e os relatórios completos ficam em ${widget.api.site.host}.',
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
