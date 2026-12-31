import 'package:material_ui/material_ui.dart';

import '../format.dart';
import '../theme.dart';

/// Ao lado do que ainda está só no aparelho.
const unsentNote = 'Ainda não enviado';

/// Cartão com título.
class Section extends StatelessWidget {
  const Section({super.key, required this.title, required this.children, this.note, this.color});

  final String title;
  final List<Widget> children;
  final String? note;

  /// Fundo de um aviso. Sem ela, branco.
  final Color? color;

  @override
  Widget build(BuildContext context) => Card(
    color: color,
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 14,
        children: [
          Semantics(
            header: true,
            child: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          ),
          ...children,
          if (note case final note?) Text(note, style: const TextStyle(fontSize: 13)),
        ],
      ),
    ),
  );
}

/// Nome e quantidade.
class ItemLine extends StatelessWidget {
  const ItemLine(this.label, this.value, {super.key, this.strong = false});

  final String label;
  final String value;
  final bool strong;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: _Pair(
      Text(label, style: TextStyle(fontSize: 16, fontWeight: strong ? FontWeight.w700 : null)),
      // Uma frase, como "Falta: 2 kg, 5 kg a caminho", quebra em vez de empurrar o nome.
      ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 180),
        child: Text(
          value,
          textAlign: TextAlign.end,
          style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
        ),
      ),
    ),
  );
}

/// Rótulo e valor em reais.
class Amount extends StatelessWidget {
  const Amount(
    this.label,
    this.value, {
    super.key,
    this.icon,
    this.color,
    this.valueColor,
    this.strong = false,
  });

  final String label;
  final String value;
  final IconData? icon;
  final Color? color;
  final Color? valueColor;
  final bool strong;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Row(
      spacing: 12,
      children: [
        if (icon case final icon?) Icon(icon, size: 22, color: color ?? Brand.primaria),
        Expanded(
          child: _Pair(
            Text(label, style: const TextStyle(fontSize: 16)),
            Text(
              formatReais(value),
              style: TextStyle(
                color: valueColor,
                fontSize: strong ? 18 : 16,
                fontWeight: strong ? FontWeight.w700 : FontWeight.w600,
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

/// Linha de uma lista. Com `onTap`, abre a tela do item.
class Item extends StatelessWidget {
  const Item({
    super.key,
    required this.title,
    required this.detail,
    this.value,
    this.valueNote,
    this.alert = false,
    this.color,
    this.onTap,
  });

  final String title;
  final String detail;
  final String? value;

  /// O que o valor é, quando a lista mistura os dois.
  final String? valueNote;
  final bool alert;

  /// Da linha inteira.
  final Color? color;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final label = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: TextStyle(fontSize: 16, color: color)),
        Text(detail, style: TextStyle(fontSize: 13, color: alert ? Brand.acao : color)),
      ],
    );
    final content = switch (value) {
      null => label,
      final value => _Pair(
        label,
        Text.rich(
          TextSpan(
            text: value,
            children: [
              if (valueNote case final note?)
                TextSpan(
                  text: '\n$note',
                  style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400),
                ),
            ],
          ),
          textAlign: TextAlign.end,
          style: TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: color),
        ),
      ),
    };
    return MergeSemantics(
      child: Semantics(
        button: onTap != null,
        child: InkWell(
          onTap: onTap,
          child: Container(
            constraints: BoxConstraints(minHeight: onTap == null ? 0 : 48),
            padding: const EdgeInsets.only(top: 12),
            decoration: const BoxDecoration(
              border: Border(top: BorderSide(color: Brand.areia)),
            ),
            child: onTap == null
                ? content
                : Row(
                    spacing: 8,
                    children: [
                      Expanded(child: content),
                      const Icon(Icons.chevron_right, color: Brand.primaria),
                    ],
                  ),
          ),
        ),
      ),
    );
  }
}

/// Rótulo e valor nas pontas da linha. Com o texto ampliado, o valor desce para a linha de baixo.
class _Pair extends StatelessWidget {
  const _Pair(this.label, this.value);

  final Widget label;
  final Widget value;

  @override
  Widget build(BuildContext context) => MediaQuery.textScalerOf(context).scale(1) > 1.3
      ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [label, value])
      : Row(
          spacing: 12,
          children: [
            Expanded(child: label),
            value,
          ],
        );
}
