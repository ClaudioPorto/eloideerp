import 'dart:convert';

import '../api/models.dart';

enum OperationType {
  entry,
  title,
  recurring,
  settlement,
  invoicePayment,
  transfer,
  obligation('PUT'),
  contact,
  product,
  productEdit('PATCH'),
  supplierTerms('PUT'),
  supplierRemoval('DELETE'),
  recipe('PUT'),
  recipeRemoval('DELETE'),
  stockMovement,
  production,
  purchaseOrder,
  purchaseReceipt,
  purchaseCancellation,
  account,
  category,
  card,
  entryEdit('PATCH'),
  titleEdit('PATCH'),
  invoicePaymentEdit('PATCH'),
  vehicleLog,
  quote,
  quoteEdit('PUT'),
  quoteApproval,
  quoteRefusal,
  driverShift,
  driverTrip,
  driverTripCancellation,
  driverShiftClosing,
  driverShiftReopening,
  driverShiftCancellation,
  driverGoal('PUT');

  const OperationType([this.method = 'POST']);

  final String method;

  /// Se o resultado depende do que já está no estoque ou o muda.
  bool get usesStock => const {
    recipe,
    recipeRemoval,
    stockMovement,
    production,
    purchaseReceipt,
    // O km também precisa subir na ordem.
    vehicleLog,
    quoteApproval,
    driverShift,
    driverShiftClosing,
    driverShiftReopening,
    driverShiftCancellation,
  }.contains(this);

  /// Se libera o veículo para outro turno.
  bool get endsShift => this == driverShiftClosing || this == driverShiftCancellation;
}

enum OperationState {
  waiting,

  /// Já está na API, mas ainda não na cópia do aparelho.
  sent,

  /// A API recusou. Espera a pessoa decidir.
  refused,
}

/// Um registro feito no app, guardado no aparelho antes de ser enviado. É o próprio pedido à API:
/// repetir o envio não duplica, porque o `id` vai junto.
class Operation {
  Operation({
    required this.id,
    required this.user,
    required this.type,
    required this.method,
    required this.path,
    required this.body,
    required this.title,
    required this.createdAt,
    this.amount,
  });

  Operation.fromJson(Json json)
    : id = json['id'],
      user = json['user'],
      type = OperationType.values.byName(json['type']),
      method = json['method'],
      path = json['path'],
      body = json['body'],
      title = json['title'],
      amount = json['amount'],
      createdAt = DateTime.parse(json['createdAt']),
      state = OperationState.values.byName(json['state']),
      attempted = json['attempted'],
      refusal = json['refusal'];

  final String id;

  /// E-mail de quem registrou. Só vai para a API na sessão da mesma pessoa.
  final String user;
  final OperationType type;
  final String method;
  final String path;
  final Json body;

  /// Como a pessoa reconhece o registro.
  final String title;
  final String? amount;
  final DateTime createdAt;
  OperationState state = OperationState.waiting;

  /// Se o envio já começou alguma vez. A resposta pode ter se perdido; por isso, desde então não
  /// dá para saber se a API gravou.
  bool attempted = false;

  /// Por que a API recusou.
  String? refusal;

  bool get canDiscard =>
      state == OperationState.refused || (state == OperationState.waiting && !attempted);

  /// Se precisa ir depois de `earlier`, que ainda não chegou à API.
  bool waitsFor(Operation earlier) =>
      _waitsForRecord(earlier) ||
      // Uma contagem ou uma venda dá outro resultado fora da ordem.
      (type.usesStock && earlier.type.usesStock && earlier.state == OperationState.waiting);

  bool _waitsForRecord(Operation earlier) => switch (earlier) {
    // O que foi cadastrado no aparelho vem antes do que o cita.
    Operation(
      type: OperationType.contact ||
          OperationType.account ||
          OperationType.category ||
          OperationType.card ||
          OperationType.product ||
          OperationType.purchaseOrder,
    ) =>
      _cites(earlier.id),
    // Recusado, também segura: aprovar sem a mudança venderia por outro valor.
    Operation(type: OperationType.quote || OperationType.quoteEdit) =>
      quoteId != null && quoteId == earlier.quoteId,
    // A quantidade está na unidade nova.
    Operation(type: OperationType.productEdit, state: OperationState.waiting)
        when _cites(earlier.path.split('/').last) =>
      true,
    // Qual fornecedor é o principal depende da ordem.
    Operation(
      type: OperationType.supplierTerms || OperationType.supplierRemoval,
      state: OperationState.waiting,
    )
        when _cites(earlier.path.split('/')[3]) =>
      true,
    // Marcar e desmarcar a mesma obrigação, ou editar de novo: vale a última.
    Operation(
      type: OperationType.obligation ||
          OperationType.entryEdit ||
          OperationType.titleEdit ||
          OperationType.invoicePaymentEdit ||
          OperationType.driverGoal,
      state: OperationState.waiting,
    ) =>
      path == earlier.path,
    // Recusado, também segura: fechar sem uma corrida registraria receita a menos, e o veículo só
    // faz um turno de cada vez.
    Operation(shiftId: final id?) =>
      shiftId == id || (type == OperationType.driverShift && earlier.type.endsShift),
    // A fatura é paga com o total que a pessoa viu, já com a compra.
    Operation(
      type: OperationType.title || OperationType.recurring,
      state: OperationState.waiting,
    ) =>
      type == OperationType.invoicePayment &&
          earlier.body['cardId'] != null &&
          path.contains('/${earlier.body['cardId']}/'),
    _ => false,
  };

  /// Turno que o registro abre ou muda.
  String? get shiftId => switch (type) {
    OperationType.driverShift => id,
    // companies/<empresa>/driver-shifts/<turno>
    OperationType.driverTrip ||
    OperationType.driverTripCancellation ||
    OperationType.driverShiftClosing ||
    OperationType.driverShiftReopening ||
    OperationType.driverShiftCancellation => path.split('/')[3],
    _ => null,
  };

  bool _cites(String id) => path.split('/').contains(id) || jsonEncode(body).contains('"$id"');

  /// Orçamento que o registro cria ou muda.
  String? get quoteId => switch (type) {
    OperationType.quote => id,
    // companies/<empresa>/quotes/<orçamento>
    OperationType.quoteEdit ||
    OperationType.quoteApproval ||
    OperationType.quoteRefusal => path.split('/')[3],
    _ => null,
  };

  Json toJson() => {
    'id': id,
    'user': user,
    'type': type.name,
    'method': method,
    'path': path,
    'body': body,
    'title': title,
    'amount': amount,
    'createdAt': createdAt.toIso8601String(),
    'state': state.name,
    'attempted': attempted,
    'refusal': refusal,
  };
}
