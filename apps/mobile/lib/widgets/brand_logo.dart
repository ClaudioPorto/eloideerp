import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// "E" em ondas e o nome. Repete os traços de `apps/web/src/components/brand.tsx`.
class BrandLogo extends StatelessWidget {
  const BrandLogo({super.key, this.negative = false});

  /// Versão para fundo escuro.
  final bool negative;

  @override
  Widget build(BuildContext context) {
    final color = negative ? Colors.white : Brand.primaria;
    return Semantics(
      label: 'EloideERP',
      excludeSemantics: true,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: 8,
        children: [
          CustomPaint(size: const Size(35, 34), painter: _Symbol(color)),
          Text.rich(
            TextSpan(
              text: 'Eloide',
              children: [
                TextSpan(
                  text: 'ERP',
                  style: TextStyle(color: negative ? Brand.areia : Brand.acao),
                ),
              ],
            ),
            style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: color),
          ),
        ],
      ),
    );
  }
}

class _Symbol extends CustomPainter {
  const _Symbol(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 70, size.height / 68);
    final top = Path()
      ..moveTo(64, 8)
      ..cubicTo(62, 15, 58, 20, 50, 20)
      ..lineTo(30, 20)
      ..cubicTo(24, 20, 20, 22, 15, 25.5)
      ..cubicTo(17, 16, 23, 10, 32, 10)
      ..lineTo(54, 10)
      ..cubicTo(58, 10, 61, 9, 64, 8)
      ..close();
    final bottom = Path()
      ..moveTo(52, 27)
      ..cubicTo(50, 33, 47, 38, 40, 38)
      ..lineTo(27, 38)
      ..cubicTo(22, 38, 18.5, 42, 18, 48)
      ..cubicTo(18, 48.7, 18.5, 49, 19.5, 49)
      ..lineTo(42, 49)
      ..cubicTo(48, 49, 52.5, 46.5, 57, 43)
      ..cubicTo(55, 51, 51, 58, 42, 58)
      ..lineTo(14, 58)
      ..cubicTo(11, 58, 8.5, 59, 6, 60.5)
      ..cubicTo(6.8, 53, 8, 46, 11, 40)
      ..cubicTo(14.5, 33, 19.5, 29.5, 26, 29.5)
      ..lineTo(42, 29.5)
      ..cubicTo(46, 29.5, 49, 28.7, 52, 27)
      ..close();
    canvas
      ..drawPath(top, Paint()..color = Brand.destaque)
      ..drawPath(bottom, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_Symbol old) => old.color != color;
}
