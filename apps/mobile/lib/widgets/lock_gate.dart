import 'package:material_ui/material_ui.dart';

import '../access_lock.dart';
import '../api/api_client.dart';
import '../screens/sign_in_screen.dart';

/// Mostra [child] só depois da confirmação. Quando a trava volta com o app aberto, ela cobre tudo
/// sem desmontar: um formulário pela metade continua lá.
class LockGate extends StatefulWidget {
  const LockGate({
    super.key,
    required this.api,
    required this.lock,
    required this.slogan,
    required this.child,
  });

  final ApiClient api;
  final AccessLock lock;
  final String slogan;
  final Widget child;

  @override
  State<LockGate> createState() => _LockGateState();
}

class _LockGateState extends State<LockGate> {
  late bool _opened = !widget.lock.locked;
  Route<void>? _cover;

  @override
  void initState() {
    super.initState();
    widget.lock.addListener(_update);
  }

  @override
  void dispose() {
    widget.lock.removeListener(_update);
    super.dispose();
  }

  void _update() {
    final locked = widget.lock.locked;
    if (!_opened) {
      if (!locked) setState(() => _opened = true);
      return;
    }
    final navigator = Navigator.of(context);
    if (locked && _cover == null) {
      FocusManager.instance.primaryFocus?.unfocus();
      final cover = PageRouteBuilder<void>(
        pageBuilder: (_, _, _) => PopScope(canPop: false, child: _signIn()),
        transitionDuration: Duration.zero,
        reverseTransitionDuration: Duration.zero,
      );
      _cover = cover;
      navigator.push(cover);
    } else if (!locked) {
      if (_cover case final cover?) navigator.removeRoute(cover);
      _cover = null;
    }
  }

  Widget _signIn() => SignInScreen(api: widget.api, lock: widget.lock, slogan: widget.slogan);

  @override
  Widget build(BuildContext context) => _opened ? widget.child : _signIn();
}
