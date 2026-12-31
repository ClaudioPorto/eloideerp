import 'package:material_ui/material_ui.dart';

import '../api/workspace.dart';
import '../offline/sync_service.dart';
import '../theme.dart';
import '../widgets/message.dart';
import 'setup.dart';
import 'setup_screen.dart';

Future<void> _open(BuildContext context, SyncService sync, [String? companyId]) async {
  final messenger = ScaffoldMessenger.of(context)..clearSnackBars();
  final saved = await Navigator.of(context).push<String>(
    MaterialPageRoute(
      builder: (_) => SetupScreen(sync: sync, companyId: companyId),
    ),
  );
  if (saved != null) {
    messenger.showSnackBar(SnackBar(content: Text(saved)));
  } else if (companyId != null) {
    // O que a pessoa completou precisa aparecer.
    await sync.sync();
  }
}

/// Se a pessoa ainda precisa cadastrar a empresa ou terminar de salvar o que preencheu.
bool needsCompany(SyncService sync) =>
    sync.workspace?.blocker == Blocker.noCompany || sync.setup?['companyId'] != null;

/// Leva ao cadastro da empresa, no lugar da tela inicial.
class SetupInvite extends StatelessWidget {
  const SetupInvite(this.sync, {super.key});

  final SyncService sync;

  @override
  Widget build(BuildContext context) {
    final (title, text, action) = switch (sync.setup) {
      null => (
        'Cadastre sua empresa',
        'São algumas perguntas, uma de cada vez. Tenha em mãos o seu CNPJ de MEI. Se você já '
            'cadastrou no site, ela aparece aqui sozinha.',
        'Começar',
      ),
      {'companyId': String _} => (
        'Falta salvar uma parte do cadastro',
        'O que você preencheu está guardado neste aparelho.',
        'Continuar',
      ),
      _ => (
        'Continue o cadastro da empresa',
        'O que você já preencheu está guardado neste aparelho.',
        'Continuar',
      ),
    };
    return FullMessage(
      title: title,
      text: text,
      actionLabel: action,
      onAction: () => _open(context, sync),
    );
  }
}

/// Avisa que falta algo para o sistema funcionar. Vazio se não falta nada.
class SetupBanner extends StatelessWidget {
  const SetupBanner(this.sync, {super.key});

  final SyncService sync;

  @override
  Widget build(BuildContext context) {
    final workspace = sync.workspace;
    final missing = workspace?.setup?.blocking ?? const [];
    if (missing.isEmpty || needsCompany(sync)) return const SizedBox();
    // Com muita coisa, a lista não cabe no alto da tela: o cadastro mostra tudo.
    final names = missing.length > 2
        ? '.'
        : ': ${listNames([for (final step in missing) step.id.missing])}.';
    return Material(
      color: Brand.alertaClaro,
      child: InkWell(
        onTap: () => completeSetup(context, sync),
        child: Container(
          constraints: const BoxConstraints(minHeight: 48),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            spacing: 12,
            children: [
              const Icon(Icons.assignment_late_outlined, size: 22, color: Brand.alerta),
              Expanded(child: Text('Complete o cadastro$names')),
              const Icon(Icons.chevron_right, color: Brand.primaria),
            ],
          ),
        ),
      ),
    );
  }
}

/// Abre o cadastro da empresa em uso, para completar.
Future<void> completeSetup(BuildContext context, SyncService sync) =>
    _open(context, sync, sync.workspace!.companyId);
