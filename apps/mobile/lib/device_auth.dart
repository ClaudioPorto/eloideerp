import 'package:local_auth/local_auth.dart';
import 'package:local_auth_android/local_auth_android.dart';

/// Confirma que é a dona do aparelho, com digital, rosto ou o PIN da tela de bloqueio.
abstract class DeviceAuth {
  /// Falso em aparelho sem bloqueio de tela: não há o que pedir.
  Future<bool> get available;

  /// Falso se a pessoa desistiu ou não foi reconhecida.
  Future<bool> confirm();
}

/// O sistema do celular faz a conferência; o app só recebe o resultado.
class SystemDeviceAuth implements DeviceAuth {
  SystemDeviceAuth(this._app);

  /// Nome do app, na pergunta do sistema.
  final String _app;

  final _auth = LocalAuthentication();

  @override
  Future<bool> get available async {
    try {
      return await _auth.isDeviceSupported();
    } on Exception {
      return false;
    }
  }

  @override
  Future<bool> confirm() async {
    try {
      return await _auth.authenticate(
        localizedReason: 'Confirme que é você para abrir o $_app.',
        authMessages: [AndroidAuthMessages(signInTitle: 'Entrar no $_app', signInHint: '')],
        // Sem um toque a mais depois de reconhecer o rosto.
        sensitiveTransaction: false,
        persistAcrossBackgrounding: true,
      );
    } on LocalAuthException {
      return false;
    }
  }
}
