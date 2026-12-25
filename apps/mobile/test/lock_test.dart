import 'dart:async';
import 'dart:convert';

import 'package:eloide_mobile/app.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:intl/date_symbol_data_local.dart';
import 'package:material_ui/material_ui.dart';

import 'fakes.dart';

const _path = 'POST auth/sign-in/email';
final _signedIn = json({}, 200, {'set-cookie': '$cookie; Path=/'});
final _unlock = find.text('Usar digital, rosto ou PIN');
final _home = find.text('Olá, Marina Souza');

String _saved(String? password) =>
    jsonEncode({'email': 'marina@example.com', 'password': password});

void main() {
  setUpAll(() => initializeDateFormatting('pt_BR'));

  Future<void> open(WidgetTester tester, FakeApi api, {double textScale = 1}) async {
    tester.view.physicalSize = const Size(360, 740);
    tester.view.devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    // Na mesma ordem de `main.dart`.
    await tester.pumpWidget(EloideApp(api: api.client, sync: api.sync, lock: api.lock));
    await api.lock.restore();
    await api.client.restore();
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, Finder finder) async {
    await tester.ensureVisible(finder);
    await tester.pumpAndSettle();
    await tester.tap(finder);
    await tester.pumpAndSettle();
  }

  Future<void> typePassword(WidgetTester tester, String password) async {
    await tester.enterText(find.widgetWithText(TextField, 'E-mail'), 'marina@example.com');
    await tester.enterText(find.widgetWithText(TextField, 'Senha'), password);
  }

  /// Sai do app por [away] e volta.
  Future<void> leave(WidgetTester tester, FakeApi api, Duration away) async {
    for (final state in const [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    api.now = api.now.add(away);
    for (final state in const [
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await tester.pumpAndSettle();
  }

  Future<void> expectAccessible(WidgetTester tester) async {
    await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
  }

  testWidgets('só lembra a senha se a pessoa marcar', (tester) async {
    final api = FakeApi({_path: _signedIn});
    api.store.value = null;
    await open(tester, api);
    await typePassword(tester, 'senha-de-teste');
    await tap(tester, find.widgetWithText(FilledButton, 'Entrar'));
    expect(_home, findsOneWidget);
    expect(api.access.value, isNull);
  });

  testWidgets('lembra a senha e, depois de sair, entra com a digital', (tester) async {
    final api = FakeApi({_path: _signedIn, 'POST auth/sign-out': <String, Object?>{}});
    api.store.value = null;
    await open(tester, api);
    await typePassword(tester, 'senha-de-teste');
    await tap(tester, find.text('Lembrar minha senha'));
    await expectAccessible(tester);
    await tap(tester, find.widgetWithText(FilledButton, 'Entrar'));
    expect(_home, findsOneWidget);
    expect(api.access.value, _saved('senha-de-teste'));
    // Quem acabou de digitar a senha não precisa confirmar de novo.
    expect(api.deviceAuth.asked, 0);

    await tap(tester, find.byTooltip('Conta'));
    expect(find.textContaining('Sua senha está lembrada'), findsOneWidget);
    await tap(tester, find.text('Sair'));
    // Quem saiu não é chamado a entrar de novo.
    expect(api.deviceAuth.asked, 0);
    await expectAccessible(tester);
    await tap(tester, _unlock);
    expect(_home, findsOneWidget);
    expect(jsonDecode(api.sent('POST', 'auth/sign-in/email').last.body), {
      'email': 'marina@example.com',
      'password': 'senha-de-teste',
    });
  });

  testWidgets('ao abrir, pede a digital e não mostra nada sem ela', (tester) async {
    final api = FakeApi();
    api.access.value = _saved('senha-de-teste');
    api.deviceAuth.recognizes = false;
    await open(tester, api);
    expect(api.deviceAuth.asked, 1);
    expect(_home, findsNothing);
    expect(api.requests, isEmpty);

    api.deviceAuth.recognizes = true;
    await tap(tester, _unlock);
    expect(_home, findsOneWidget);
    // A sessão ainda valia: a senha não foi usada.
    expect(api.sent('POST', 'auth/sign-in/email'), isEmpty);
  });

  testWidgets('com a sessão vencida, a digital entra de novo', (tester) async {
    final api = FakeApi({_path: _signedIn});
    api.store.value = null;
    api.access.value = _saved('senha-de-teste');
    await open(tester, api);
    expect(api.deviceAuth.asked, 1);
    expect(_home, findsOneWidget);
    expect(api.store.value, cookie);
  });

  testWidgets('a senha trocada no site é esquecida e pedida de novo', (tester) async {
    final api = FakeApi({
      _path: json({'code': 'INVALID_EMAIL_OR_PASSWORD'}, 401),
    });
    api.store.value = null;
    api.access.value = _saved('senha-antiga');
    await open(tester, api);
    expect(find.textContaining('A senha mudou'), findsOneWidget);
    expect(_unlock, findsNothing);
    expect(api.access.value, _saved(null));

    api.routes[_path] = _signedIn;
    await tester.enterText(find.widgetWithText(TextField, 'Senha'), 'senha-nova');
    await tap(tester, find.widgetWithText(FilledButton, 'Entrar'));
    expect(_home, findsOneWidget);
    expect(api.access.value, _saved('senha-nova'));
  });

  testWidgets('sem internet, a senha lembrada não se perde', (tester) async {
    final api = FakeApi()..offline = true;
    api.store.value = null;
    api.access.value = _saved('senha-de-teste');
    await open(tester, api);
    expect(find.textContaining('Sem conexão'), findsOneWidget);
    expect(_unlock, findsOneWidget);
    expect(api.access.value, _saved('senha-de-teste'));
  });

  testWidgets('volta a pedir depois de cinco minutos fora, sem perder o que foi digitado', (
    tester,
  ) async {
    final api = FakeApi();
    api.access.value = _saved('senha-de-teste');
    await open(tester, api);
    await tap(tester, find.text('Registrar'));
    await tester.enterText(find.widgetWithText(TextFormField, 'Descrição'), 'Pela metade');
    await leave(tester, api, const Duration(minutes: 4));
    expect(find.text('Pela metade'), findsOneWidget);
    expect(api.deviceAuth.asked, 1);

    api.deviceAuth.recognizes = false;
    await leave(tester, api, const Duration(minutes: 5));
    expect(api.deviceAuth.asked, 2);
    expect(find.text('Pela metade'), findsNothing);
    // O botão voltar não passa pela trava.
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(_unlock, findsOneWidget);

    api.deviceAuth.recognizes = true;
    await tap(tester, _unlock);
    expect(find.text('Pela metade'), findsOneWidget);
  });

  testWidgets('com a trava ativa, também dá para entrar com a senha', (tester) async {
    final api = FakeApi({_path: _signedIn});
    api.access.value = _saved('senha-de-teste');
    await open(tester, api);
    api.deviceAuth.recognizes = false;
    await leave(tester, api, const Duration(hours: 1));
    final asked = api.deviceAuth.asked;
    await tap(tester, find.text('Entrar com a senha'));
    await typePassword(tester, 'senha-de-teste');
    await tap(tester, find.text('Lembrar minha senha'));
    await tap(tester, find.widgetWithText(FilledButton, 'Entrar'));
    expect(_home, findsOneWidget);
    expect(api.deviceAuth.asked, asked);
    // Desmarcada, a senha sai do aparelho.
    expect(api.access.value, isNull);
  });

  testWidgets('entrar por cima de outra sessão não desliga a sincronização', (tester) async {
    final api = FakeApi({_path: _signedIn});
    api.access.value = _saved('senha-de-teste');
    await open(tester, api);
    api.deviceAuth.recognizes = false;
    await leave(tester, api, const Duration(hours: 1));
    await tap(tester, find.text('Entrar com a senha'));
    await typePassword(tester, 'senha-de-teste');
    await tap(tester, find.widgetWithText(FilledButton, 'Entrar'));
    expect(_home, findsOneWidget);
    api.offline = true;
    unawaited(api.sync.sync());
    await tester.pumpAndSettle();
    expect(find.textContaining('Sem internet'), findsOneWidget);
    api.offline = false;
    api.connected.add(null);
    await tester.pumpAndSettle();
    expect(find.textContaining('Sem internet'), findsNothing);
  });

  testWidgets('um envio que termina com a trava ativa não a retira', (tester) async {
    final answer = Completer<http.Response>();
    final api = FakeApi({'PUT companies/c1/mei-obligations/DAS/2026-11-01': answer.future});
    api.access.value = _saved('senha-de-teste');
    await open(tester, api);
    await tap(tester, find.text('Obrigações'));
    await tap(tester, find.text('DAS de novembro de 2026'));
    await tap(tester, find.text('Salvar'));
    api.deviceAuth.recognizes = false;
    await leave(tester, api, const Duration(hours: 1));
    expect(_unlock, findsOneWidget);
    answer.complete(json(null));
    await tester.pumpAndSettle();
    expect(_unlock, findsOneWidget);
    expect(find.text('Vencidas e sem registro'), findsNothing);
    api.deviceAuth.recognizes = true;
    await tap(tester, _unlock);
    // O formulário fechou por baixo, já com o registro gravado.
    expect(find.text('Registrar pagamento'), findsNothing);
    expect(find.text('Vencidas e sem registro'), findsOneWidget);
    expect(api.sync.unsent, isEmpty);
  });

  testWidgets('liga e desliga em Conta', (tester) async {
    final api = FakeApi();
    await open(tester, api);
    await tap(tester, find.byTooltip('Conta'));
    api.deviceAuth.recognizes = false;
    await tap(tester, find.byType(Switch));
    expect(api.access.value, isNull);
    api.deviceAuth.recognizes = true;
    await tap(tester, find.byType(Switch));
    expect(api.access.value, _saved(null));
    expect(find.textContaining('será lembrada na próxima vez'), findsOneWidget);
    await expectAccessible(tester);
    await tap(tester, find.byType(Switch));
    expect(api.access.value, isNull);
  });

  testWidgets('sem bloqueio de tela no celular, não oferece', (tester) async {
    final api = FakeApi();
    api.store.value = null;
    api.deviceAuth.hasScreenLock = false;
    // Lembrada antes de a pessoa tirar o bloqueio: só a senha abre.
    api.access.value = _saved('senha-de-teste');
    await open(tester, api);
    expect(api.deviceAuth.asked, 0);
    expect(_unlock, findsNothing);
    expect(find.text('Lembrar minha senha'), findsNothing);
    expect(find.widgetWithText(FilledButton, 'Entrar'), findsOneWidget);
  });

  testWidgets('a entrada cabe com o texto no dobro do tamanho', (tester) async {
    final api = FakeApi();
    api.access.value = _saved('senha-de-teste');
    api.deviceAuth.recognizes = false;
    await open(tester, api, textScale: 2);
    await tap(tester, find.text('Entrar com a senha'));
    expect(find.text('Lembrar minha senha'), findsOneWidget);
  });
}
