import 'package:material_ui/material_ui.dart';

/// Pergunta com todas as respostas à vista, cada uma com a sua explicação.
class ChoiceList<T extends Object> extends StatelessWidget {
  const ChoiceList({
    super.key,
    required this.label,
    required this.choices,
    required this.title,
    required this.value,
    required this.onChanged,
    this.hint,
  });

  final String label;
  final List<T> choices;
  final String Function(T choice) title;
  final String? Function(T choice)? hint;
  final T value;
  final ValueChanged<T> onChanged;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(label, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
      RadioGroup<T>(
        groupValue: value,
        onChanged: (choice) => onChanged(choice!),
        child: Column(
          children: [
            for (final choice in choices)
              RadioListTile<T>(
                contentPadding: EdgeInsets.zero,
                value: choice,
                title: Text(title(choice)),
                subtitle: switch (hint?.call(choice)) {
                  final hint? => Text(hint),
                  null => null,
                },
              ),
          ],
        ),
      ),
    ],
  );
}
