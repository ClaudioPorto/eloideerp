import 'package:material_ui/material_ui.dart';

import '../access_lock.dart';
import '../api/api_client.dart';
import '../theme.dart';
import '../widgets/brand_logo.dart';
import '../widgets/message.dart';
import 'sign_up_screen.dart';

/// Entrada, com a senha ou com a confirmação do aparelho. Também é a tela da trava.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, required this.api, required this.lock, required this.slogan});

  final ApiClient api;
  final AccessLock lock;
  final String slogan;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  late final _email = TextEditingController(text: widget.lock.email);
  final _password = TextEditingController();
  late bool _remember = widget.lock.enabled;
  bool _hidden = true;
  bool _sending = false;

  /// Preferiu digitar a senha, mesmo podendo usar a confirmação do aparelho.
  bool _typing = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    // Ao abrir o app, a confirmação já aparece. Depois de sair, só se a pessoa tocar no botão.
    if (widget.lock.locked && widget.lock.canUnlock) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _unlock());
    }
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _signUp() async {
    final email = await Navigator.of(context)
        .push<String>(MaterialPageRoute(builder: (_) => SignUpScreen(api: widget.api)));
    if (email != null && mounted) _email.text = email;
  }

  Future<void> _unlock() => _run(widget.lock.unlock);

  Future<void> _submit() async {
    final email = _email.text.trim();
    if (email.isEmpty || _password.text.isEmpty) {
      setState(() => _error = 'Informe o e-mail e a senha.');
      return;
    }
    await _run(() => widget.lock.signIn(email, _password.text, remember: _remember));
  }

  Future<void> _run(Future<void> Function() enter) async {
    if (_sending || !mounted) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await enter();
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
                Expanded(child: _Welcome(widget.slogan)),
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

  Widget _form() => ListenableBuilder(
    listenable: widget.lock,
    builder: (context, _) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 16,
      children: [
        Semantics(
          header: true,
          child: const Text('Entrar', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w700)),
        ),
        ...widget.lock.canUnlock && !_typing ? _confirmation() : _fields(),
      ],
    ),
  );

  List<Widget> _confirmation() => [
    if (widget.lock.email case final email?) Text(email),
    if (_error case final error?) FormError(error),
    FilledButton.icon(
      onPressed: _sending ? null : _unlock,
      icon: const Icon(Icons.fingerprint),
      label: Text(_sending ? 'Aguarde…' : 'Usar digital, rosto ou PIN'),
    ),
    TextButton(
      onPressed: _sending ? null : () => setState(() => _typing = true),
      child: const Text('Entrar com a senha'),
    ),
  ];

  List<Widget> _fields() => [
    AutofillGroup(
      child: Column(
        spacing: 16,
        children: [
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
        ],
      ),
    ),
    if (widget.lock.available)
      _RememberPassword(value: _remember, onChanged: (value) => setState(() => _remember = value)),
    if (_error case final error?) FormError(error),
    FilledButton(
      onPressed: _sending ? null : _submit,
      child: Text(_sending ? 'Entrando…' : 'Entrar'),
    ),
    OutlinedButton(onPressed: _sending ? null : _signUp, child: const Text('Criar conta')),
    Text('Para trocar a senha, acesse ${widget.api.site.host}.', textAlign: TextAlign.center),
  ];
}

/// Não usa `CheckboxListTile`: ele calcula errado a própria altura, e a tela cortaria o fim.
class _RememberPassword extends StatelessWidget {
  const _RememberPassword({required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: InkWell(
      onTap: () => onChanged(!value),
      child: Row(
        children: [
          Checkbox(value: value, onChanged: (value) => onChanged(value!)),
          const Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Lembrar minha senha', style: TextStyle(fontSize: 16)),
                Text('Depois, entre com a digital, o rosto ou o PIN do celular.'),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _Welcome extends StatelessWidget {
  const _Welcome(this.slogan);

  final String slogan;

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
          // Mais alta que isso, a imagem seria ampliada e cortada na lateral.
          child: Align(
            alignment: Alignment.bottomCenter,
            widthFactor: 1,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 300),
              child: Image.asset(
                'assets/eloide.webp',
                width: 215,
                height: double.infinity,
                fit: BoxFit.cover,
                alignment: Alignment.topCenter,
              ),
            ),
          ),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(24, 24, 160, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 20,
          children: [
            const FittedBox(child: BrandLogo(negative: true)),
            Text(
              slogan,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 22,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
      ),
    ],
  );
}
