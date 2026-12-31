import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../widgets/form.dart';
import '../widgets/message.dart';

/// Cria a conta. Devolve o e-mail, para a pessoa entrar depois de confirmar.
class SignUpScreen extends StatefulWidget {
  const SignUpScreen({super.key, required this.api});

  final ApiClient api;

  @override
  State<SignUpScreen> createState() => _SignUpScreenState();
}

class _SignUpScreenState extends State<SignUpScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _hidden = true;
  bool _sending = false;
  bool _done = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    final name = _name.text.trim();
    final email = _email.text.trim();
    if (name.isEmpty || email.isEmpty || _password.text.isEmpty) {
      return setState(() => _error = 'Informe o nome, o e-mail e a senha.');
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.api.signUp(name: name, email: email, password: _password.text);
      if (mounted) setState(() => _done = true);
    } on Exception catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Criar conta')),
    body: _done
        ? FullMessage(
            title: 'Confirme seu e-mail',
            text:
                'Enviamos um e-mail com o próximo passo. Abra o link e depois volte aqui para '
                'entrar.\n\nNão chegou? Verifique o spam ou tente entrar: enviaremos outro link.',
            actionLabel: 'Entrar',
            onAction: () => Navigator.of(context).pop(_email.text.trim()),
          )
        : SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 440),
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 16,
                    children: [
                      const Text('Depois da conta, você cadastra a sua empresa aqui no app.'),
                      TextField(
                        controller: _name,
                        decoration: const InputDecoration(labelText: 'Nome'),
                        textCapitalization: TextCapitalization.words,
                        textInputAction: TextInputAction.next,
                        maxLength: 120,
                        buildCounter: noCounter,
                        autofillHints: const [AutofillHints.name],
                      ),
                      TextField(
                        controller: _email,
                        decoration: const InputDecoration(labelText: 'E-mail'),
                        keyboardType: TextInputType.emailAddress,
                        textInputAction: TextInputAction.next,
                        autofillHints: const [AutofillHints.email],
                        autocorrect: false,
                      ),
                      TextField(
                        controller: _password,
                        decoration: InputDecoration(
                          labelText: 'Senha',
                          helperText: 'Pelo menos 10 caracteres.',
                          suffixIcon: IconButton(
                            tooltip: _hidden ? 'Mostrar a senha' : 'Esconder a senha',
                            icon: Icon(
                              _hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined,
                            ),
                            onPressed: () => setState(() => _hidden = !_hidden),
                          ),
                        ),
                        obscureText: _hidden,
                        autofillHints: const [AutofillHints.newPassword],
                        onSubmitted: (_) => _submit(),
                      ),
                      if (_error case final error?) FormError(error),
                      FilledButton(
                        onPressed: _sending ? null : _submit,
                        child: Text(_sending ? 'Criando…' : 'Criar conta'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
  );
}
