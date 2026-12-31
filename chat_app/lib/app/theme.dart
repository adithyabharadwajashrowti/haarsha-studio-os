import 'package:flutter/material.dart';

/// Calm, readable on site in daylight: a deep stone green with warm neutrals, large tap targets.
const _seed = Color(0xFF2F5D50);

ThemeData buildTheme(Brightness b) {
  final cs = ColorScheme.fromSeed(seedColor: _seed, brightness: b);
  return ThemeData(
    colorScheme: cs,
    useMaterial3: true,
    visualDensity: VisualDensity.standard,
    appBarTheme: AppBarTheme(backgroundColor: cs.surface, foregroundColor: cs.onSurface, elevation: 0, scrolledUnderElevation: 1),
    inputDecorationTheme: const InputDecorationTheme(border: OutlineInputBorder()),
    listTileTheme: const ListTileThemeData(minVerticalPadding: 10),
  );
}
