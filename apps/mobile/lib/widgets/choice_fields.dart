import 'package:material_ui/material_ui.dart';

import '../api/models.dart';
import '../api/workspace.dart';
import '../format.dart';
import '../screens/account_form_screen.dart';
import '../screens/card_screen.dart';
import '../screens/category_screen.dart';
import '../screens/contact_screen.dart';

/// O que dá para escolher em um formulário aberto, com o que for cadastrado a partir dele.
class Choices {
  Choices(this.workspace)
    : accounts = [...workspace.accounts],
      cards = [...workspace.cards],
      categories = [...workspace.categories],
      contacts = [...workspace.contacts],
      products = [...workspace.products];

  final Workspace workspace;
  final List<Account> accounts;
  final List<CreditCard> cards;
  final List<Option> categories;
  final List<Option> contacts;
  final List<Product> products;

  /// Com uma conta só, não há o que escolher. `cash` separa o caixa dos bancos.
  String? onlyAccount({bool? cash}) => switch (accountsOf(cash)) {
    [final account] => account.id,
    _ => null,
  };

  /// O que já está no registro continua na lista, mesmo arquivado depois.
  static void keep<T extends Option>(List<T> options, T current) {
    if (options.every((option) => option.id != current.id)) options.insert(0, current);
  }

  List<Account> accountsOf(bool? cash) =>
      accounts.where((account) => cash == null || account.isCash == cash).toList();
}

/// Lista de escolha com um botão que cadastra outro item, que já fica escolhido.
class _ChoiceField<T extends Option> extends StatelessWidget {
  const _ChoiceField({
    super.key,
    required this.label,
    required this.options,
    required this.value,
    required this.onChanged,
    required this.addLabel,
    required this.form,
    required this.onCreated,
    this.optional = false,
    this.validator,
  });

  final String label;
  final List<T> options;
  final String? value;
  final ValueChanged<String?> onChanged;
  final String addLabel;

  /// Tela de cadastro. Chama a função com o que foi cadastrado.
  final Widget Function(ValueChanged<T> onCreated) form;
  final ValueChanged<T> onCreated;

  /// Se dá para não escolher nada.
  final bool optional;

  /// Confere a opção escolhida.
  final String? Function(String id)? validator;

  void _add(BuildContext context) => Navigator.of(context).push<String>(
    MaterialPageRoute(
      builder: (_) => form((created) {
        onCreated(created);
        onChanged(created.id);
      }),
    ),
  );

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      if (options.isNotEmpty || !optional)
        DropdownButtonFormField<String>(
          // Com outra lista, o campo recomeça com a escolha de agora.
          key: ValueKey(options.map((option) => option.id).join()),
          initialValue: value,
          isExpanded: true,
          decoration: InputDecoration(labelText: label),
          items: [
            if (optional) const DropdownMenuItem(child: Text('Não informar')),
            for (final option in options)
              DropdownMenuItem(
                value: option.id,
                child: Text(option.name, overflow: TextOverflow.ellipsis),
              ),
          ],
          onChanged: onChanged,
          validator: (id) => switch (id) {
            final id? => validator?.call(id),
            _ when optional => null,
            _ when options.isEmpty => 'Cadastre no botão abaixo.',
            _ => 'Escolha uma opção.',
          },
        ),
      TextButton.icon(
        onPressed: () => _add(context),
        icon: const Icon(Icons.add),
        label: Text(addLabel),
      ),
    ],
  );
}

/// Categorias do tipo escolhido.
class CategoryField extends StatelessWidget {
  const CategoryField({
    super.key,
    required this.choices,
    required this.kind,
    required this.value,
    required this.onChanged,
  });

  final Choices choices;
  final Kind kind;
  final String? value;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) => _ChoiceField(
    label: 'Categoria',
    options: choices.categories.where((category) => category.kind == kind).toList(),
    value: value,
    onChanged: onChanged,
    addLabel: 'Nova categoria de ${kind.label.toLowerCase()}',
    form: (onCreated) => CategoryScreen(
      workspace: choices.workspace,
      kind: kind,
      parents: choices.workspace.categories.where((category) => category.kind == kind).toList(),
      onCreated: onCreated,
    ),
    onCreated: choices.categories.add,
  );
}

/// Quem o contato é no formulário.
enum ContactRole {
  any('Cliente ou fornecedor, se quiser', 'Novo cliente ou fornecedor'),
  customer('Cliente', 'Novo cliente'),
  supplier('Fornecedor, se quiser', 'Novo fornecedor');

  const ContactRole(this.label, this.addLabel);

  final String label;
  final String addLabel;
}

class ContactField extends StatelessWidget {
  const ContactField({
    super.key,
    required this.choices,
    required this.value,
    required this.onChanged,
    this.role = ContactRole.any,
    this.required = false,
  });

  final Choices choices;
  final String? value;
  final ValueChanged<String?> onChanged;
  final ContactRole role;

  /// O cliente é sempre obrigatório.
  final bool required;

  @override
  Widget build(BuildContext context) => _ChoiceField(
    label: required ? role.label.split(',').first : role.label,
    options: choices.contacts,
    value: value,
    onChanged: onChanged,
    addLabel: role.addLabel,
    form: (onCreated) => ContactScreen(
      workspace: choices.workspace,
      supplier: role == ContactRole.supplier,
      onCreated: onCreated,
    ),
    onCreated: choices.contacts.add,
    optional: !required && role != ContactRole.customer,
  );
}

/// Caixa ou banco. `cash` separa um do outro; sem ele, valem todos.
class AccountField extends StatelessWidget {
  const AccountField({
    super.key,
    required this.choices,
    required this.label,
    required this.date,
    required this.value,
    required this.onChanged,
    this.cash,
  });

  final Choices choices;
  final String label;

  /// Dia em que o dinheiro se moveu.
  final DateTime date;
  final String? value;
  final ValueChanged<String?> onChanged;
  final bool? cash;

  @override
  Widget build(BuildContext context) {
    final accounts = choices.accountsOf(cash);
    return _ChoiceField(
      label: label,
      options: accounts,
      value: value,
      onChanged: onChanged,
      addLabel: switch (cash) {
        true => 'Novo caixa',
        false => 'Novo banco',
        null => 'Novo caixa ou banco',
      },
      form: (onCreated) =>
          AccountFormScreen(workspace: choices.workspace, cash: cash, onCreated: onCreated),
      onCreated: choices.accounts.add,
      // A API também recusa, mas sem internet o motivo só chegaria depois.
      validator: (id) {
        final opening = accounts.firstWhere((account) => account.id == id).openingDate;
        return toApiDate(date).compareTo(opening) < 0
            ? 'O saldo inicial é de ${formatDate(opening)}. Escolha uma data a partir desse dia.'
            : null;
      },
    );
  }
}

class CardField extends StatelessWidget {
  const CardField({super.key, required this.choices, required this.value, required this.onChanged});

  final Choices choices;
  final String? value;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) => _ChoiceField(
    label: 'Cartão',
    options: choices.cards,
    value: value,
    onChanged: onChanged,
    addLabel: 'Novo cartão',
    form: (onCreated) => CardScreen(workspace: choices.workspace, onCreated: onCreated),
    onCreated: choices.cards.add,
  );
}
