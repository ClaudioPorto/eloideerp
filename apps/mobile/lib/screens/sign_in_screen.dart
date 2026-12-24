import 'package:material_ui/material_ui.dart';

import '../api/api_client.dart';
import '../theme.dart';
import '../widgets/brand_logo.dart';
import '../widgets/message.dart';

class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, required this.api});

  final ApiClient api;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _email = TextEditingController();
  final _password = TextEditingController();
  bool _hidden = true;
  bool _sending = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_sending) return;
    final email = _email.text.trim();
    if (email.isEmpty || _password.text.isEmpty) {
      setState(() => _error = 'Informe o e-mail e a senha.');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.api.signIn(email, _password.text);
    } on Exception catch (error) {
      if (mounted) setState(() => _error = errorText(error));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Brand.painel,
    body: SafeArea(
      bottom: false,
      child: CustomScrollView(
        slivers: [
          SliverFillRemaining(
            hasScrollBody: false,
            child: Column(
              children: [
                const Expanded(child: _Welcome()),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.fromLTRB(24, 28, 24, 24),
                  decoration: const BoxDecoration(
                    color: Brand.fundo,
                    borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
                  ),
                  child: SafeArea(
                    top: false,
                    child: Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 440),
                        child: _form(),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );

  Widget _form() => AutofillGroup(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        Semantics(
          header: true,
          child: const Text('Entrar', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
        ),
        TextField(
          controller: _email,
          decoration: const InputDecoration(labelText: 'E-mail'),
          keyboardType: TextInputType.emailAddress,
          textInputAction: TextInputAction.next,
          autofillHints: const [AutofillHints.username, AutofillHints.email],
          autocorrect: false,
        ),
        TextField(
          controller: _password,
          decoration: InputDecoration(
            labelText: 'Senha',
            suffixIcon: IconButton(
              tooltip: _hidden ? 'Mostrar a senha' : 'Esconder a senha',
              icon: Icon(_hidden ? Icons.visibility_outlined : Icons.visibility_off_outlined),
              onPressed: () => setState(() => _hidden = !_hidden),
            ),
          ),
          obscureText: _hidden,
          autofillHints: const [AutofillHints.password],
          onSubmitted: (_) => _submit(),
        ),
        if (_error case final error?) FormError(error),
        FilledButton(
          onPressed: _sending ? null : _submit,
          child: Text(_sending ? 'Entrando…' : 'Entrar'),
        ),
        Text(
          'Para criar a conta ou trocar a senha, acesse ${widget.api.site.host}.',
          textAlign: TextAlign.center,
        ),
      ],
    ),
  );
}

class _Welcome extends StatelessWidget {
  const _Welcome();

  @override
  Widget build(BuildContext context) => Stack(
    clipBehavior: Clip.hardEdge,
    children: [
      Positioned(
        right: -60,
        bottom: -90,
        child: Container(
          width: 240,
          height: 240,
          decoration: const BoxDecoration(color: Brand.destaque, shape: BoxShape.circle),
        ),
      ),
      // Só ocupa o espaço que sobra: o teclado aberto ou o texto ampliado podem não deixar nenhum.
      Positioned(
        top: 24,
        right: -52,
        bottom: 0,
        child: ExcludeSemantics(
          child: Image.asset(
            'assets/eloide.webp',
            width: 215,
            fit: BoxFit.cover,
            alignment: Alignment.topCenter,
          ),
        ),
      ),
      const Padding(
        padding: EdgeInsets.fromLTRB(24, 24, 160, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 20,
          children: [
            FittedBox(child: BrandLogo(negative: true)),
            Text(
              'Gestão simples, na medida do seu negócio MEI',
              style: TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w700),
            ),
          ],
        ),
      ),
    ],
  );
}
