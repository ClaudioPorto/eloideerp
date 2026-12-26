import 'package:material_ui/material_ui.dart';

/// Mesmas cores de `apps/web/src/app/globals.css`.
abstract final class Brand {
  static const primaria = Color(0xFF5C6F7B);
  static const primariaClaro = Color(0xFFEEF2F4);
  static const destaque = Color(0xFFC9725E);
  static const areia = Color(0xFFF3E7D3);
  static const texto = Color(0xFF3F342C);
  static const fundo = Color(0xFFFAF6EF);
  static const acao = Color(0xFFA64F3E);
  static const acaoClaro = Color(0xFFF9E9E4);
  static const painel = Color(0xFF344650);
  static const sucesso = Color(0xFF2F6B3A);
  static const sucessoClaro = Color(0xFFE4F0E1);
  static const alerta = Color(0xFF7A4B00);
  static const alertaClaro = Color(0xFFFCEFCF);
}

ThemeData brandTheme() {
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(12));
  const size = Size(64, 48);
  final colors = ColorScheme.fromSeed(
    seedColor: Brand.acao,
    primary: Brand.acao,
    onPrimary: Colors.white,
    secondary: Brand.primaria,
    onSecondary: Colors.white,
    secondaryContainer: Brand.primariaClaro,
    onSecondaryContainer: Brand.texto,
    error: Brand.acao,
    onError: Colors.white,
    surface: Brand.fundo,
    onSurface: Brand.texto,
    onSurfaceVariant: Brand.texto,
    outline: Brand.primaria,
  );
  return ThemeData(
    colorScheme: colors,
    fontFamily: 'Figtree',
    scaffoldBackgroundColor: Brand.fundo,
    appBarTheme: const AppBarTheme(
      backgroundColor: Brand.painel,
      foregroundColor: Colors.white,
      scrolledUnderElevation: 0,
      titleTextStyle: TextStyle(
        fontFamily: 'Figtree',
        fontSize: 20,
        fontWeight: FontWeight.w600,
        color: Colors.white,
      ),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: Brand.areia),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: size, shape: shape),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: size, shape: shape),
    ),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: Brand.acao,
      foregroundColor: Colors.white,
    ),
    navigationBarTheme: const NavigationBarThemeData(
      backgroundColor: Colors.white,
      indicatorColor: Brand.acaoClaro,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      errorMaxLines: 3,
      helperMaxLines: 3,
    ),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}
