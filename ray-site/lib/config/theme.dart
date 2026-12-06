import 'package:flutter/material.dart';

/// Ray Infrastructures branding: the logo's crimson (#970E2C) on clean white surfaces.
class AppTheme {
  static const Color brand = Color(0xFF970E2C);
  static const Color brandDeep = Color(0xFF6B0A1F);
  static const Color ink = Color(0xFF1E1A1B);
  static const Color canvas = Color(0xFFF6F3F4);
  static const Color line = Color(0xFFE8E1E3);

  static const Color present = Color(0xFF2E7D32);
  static const Color late = Color(0xFFB26A00);
  static const Color halfDay = Color(0xFF1565C0);
  static const Color absent = Color(0xFFC62828);
  static const Color pending = Color(0xFF8D6E00);
  static const Color leave = Color(0xFF6A1B9A);
  static const Color offline = Color(0xFF455A64);

  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(
      seedColor: brand,
      primary: brand,
      onPrimary: Colors.white,
      surface: Colors.white,
      onSurface: ink,
    );
    final rounded = RoundedRectangleBorder(borderRadius: BorderRadius.circular(12));
    return ThemeData(
      colorScheme: scheme,
      useMaterial3: true,
      scaffoldBackgroundColor: canvas,
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.white,
        foregroundColor: ink,
        surfaceTintColor: Colors.white,
        elevation: 0,
        scrolledUnderElevation: 1,
        centerTitle: false,
        titleTextStyle: TextStyle(color: ink, fontSize: 19, fontWeight: FontWeight.w700),
      ),
      cardTheme: CardThemeData(
        margin: EdgeInsets.zero,
        color: Colors.white,
        surfaceTintColor: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: line),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: line),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(shape: rounded)),
      outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(shape: rounded)),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: Colors.white,
        surfaceTintColor: Colors.white,
        indicatorColor: brand.withValues(alpha: 0.12),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(color: states.contains(WidgetState.selected) ? brand : const Color(0xFF6B6164)),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: brand,
        foregroundColor: Colors.white,
      ),
      dividerTheme: const DividerThemeData(color: line, space: 1),
    );
  }

  static Color forStatus(String status) {
    switch (status) {
      case 'present':
        return present;
      case 'late':
        return late;
      case 'half-day':
        return halfDay;
      default:
        return absent;
    }
  }

  static Color forApproval(String approvalStatus) {
    switch (approvalStatus) {
      case 'approved':
      case 'auto-approved':
      case 'fulfilled':
      case 'resolved':
        return present;
      case 'rejected':
        return absent;
      default:
        return pending;
    }
  }

  static Color forSeverity(String severity) {
    switch (severity) {
      case 'critical':
        return absent;
      case 'high':
        return const Color(0xFFD84315);
      case 'medium':
        return late;
      default:
        return halfDay;
    }
  }
}
