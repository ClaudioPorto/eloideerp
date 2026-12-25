import 'package:eloide_mobile/api/api_client.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fakes.dart';

Matcher fails(String message) =>
    throwsA(isA<ApiException>().having((error) => error.message, 'message', contains(message)));

void main() {
  test('entrar guarda só o cookie da sessão e o envia nas chamadas seguintes', () async {
    final api = FakeApi({
      'POST auth/sign-in/email': json({}, 200, {
        'set-cookie':
            'outro=1; Path=/,$cookie; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax',
      }),
    });
    api.store.value = null;
    await api.client.restore();
    expect(api.client.signedIn.value, isFalse);

    await api.client.signIn('a@example.com', 'segredo');
    expect(api.store.value, cookie);
    expect(api.client.signedIn.value, isTrue);
    await api.client.get('me');
    expect(api.requests.first.headers, isNot(contains('Cookie')));
    expect(api.requests.last.headers['Cookie'], cookie);
    expect(api.requests.last.followRedirects, isFalse);
  });

  test('explica por que não entrou', () async {
    Future<void> signIn(int status, String code) => FakeApi({
      'POST auth/sign-in/email': json({'code': code}, status),
    }).client.signIn('a@example.com', 'errada');
    await expectLater(signIn(401, 'INVALID_EMAIL_OR_PASSWORD'), fails('incorretos'));
    await expectLater(signIn(403, 'EMAIL_NOT_VERIFIED'), fails('Confirme seu e-mail'));
    await expectLater(signIn(429, 'ACCOUNT_RATE_LIMITED'), fails('15 minutos'));
    await expectLater(signIn(429, ''), fails('um minuto'));
    await expectLater(signIn(500, ''), fails('Não foi possível'));
  });

  test('sessão recusada apaga o cookie do aparelho', () async {
    final api = FakeApi({'GET me': json({}, 401)});
    await api.client.restore();
    await expectLater(api.client.get('me'), throwsA(isA<SessionEnded>()));
    expect(api.store.value, isNull);
    expect(api.client.signedIn.value, isFalse);
  });

  test('sair encerra a sessão no servidor; sem internet, avisa e não apaga', () async {
    final api = FakeApi({'POST auth/sign-out': <String, Object?>{}});
    await api.client.restore();
    api.offline = true;
    await expectLater(api.client.signOut(), fails('Sem conexão'));
    expect(api.store.value, cookie);

    api.offline = false;
    await api.client.signOut();
    // Com cookie, a API exige a origem do site.
    expect(api.requests.last.headers['Origin'], 'https://site.exemplo');
    expect(api.store.value, isNull);
  });

  test('mostra a mensagem da API só quando ela é para a pessoa', () async {
    final api = FakeApi({
      'GET conflito': json({'message': 'A conta está arquivada.'}, 409),
      'GET falha': json({'message': 'stack interno'}, 500),
    });
    await expectLater(api.client.get('conflito'), fails('A conta está arquivada.'));
    await expectLater(api.client.get('falha'), fails('Não foi possível'));
  });
}
