import 'dart:math' as math;

import '../studio/presets.dart';

class Build {
  final List<int> parts;
  Build([List<int>? parts])
    : parts = List.unmodifiable(parts ?? List.filled(8, 0));

  Preset operator [](int slot) => components[slot][parts[slot]];
  int get total =>
      List.generate(8, (i) => this[i].price).reduce((a, b) => a + b);
  int get consumption =>
      [90, 140, 145][parts[2]] + [250, 145, 360][parts[6]] + 95;
  int get supply => [750, 550, 1000][parts[7]];
  int get requiredWatts =>
      math.max((consumption * 1.25).ceil(), [650, 550, 850][parts[6]]);
  bool get compact => parts[0] == 2;
  Build select(int slot, int option) => Build([...parts]..[slot] = option);

  List<String> get conflicts {
    final intel = parts[2] == 2;
    return [
      if ((parts[1] == 1) != intel)
        'Choose a motherboard with an ${intel ? 'LGA1700' : 'AM5'} socket.',
      if ((parts[1] == 1) != (parts[4] == 2))
        'This board requires ${parts[1] == 1 ? 'DDR4' : 'DDR5'} memory.',
      if (compact && parts[1] == 0) 'Mini Flux only fits mATX boards.',
      if (compact && parts[6] != 1)
        'The graphics card exceeds the 275 mm case limit.',
      if (compact && parts[3] == 2) 'Mini Flux fits radiators up to 240 mm.',
      if (parts[3] == 1 && parts[2] != 0) 'Choose a cooler rated above 110 W.',
      if (supply < requiredWatts)
        'Choose at least $requiredWatts W for this build.',
    ];
  }

  // Prefer keeping the last selection, then changing fewer parts, then smaller price differences.
  Build repair(int last) {
    var best = this, score = 1 << 30;
    void visit(Build candidate, int slot, int penalty) {
      if (penalty >= score) return;
      if (slot == parts.length) {
        if (candidate.conflicts.isEmpty) {
          best = candidate;
          score = penalty;
        }
        return;
      }
      visit(candidate, slot + 1, penalty);
      for (var n = 1; n < 3; n++) {
        final revised = candidate.select(slot, (parts[slot] + n) % 3);
        visit(
          revised,
          slot + 1,
          penalty +
              (slot == last ? 100000 : 10000) +
              (revised[slot].price - this[slot].price).abs() ~/ 1000,
        );
      }
    }

    visit(this, 0, 0);
    return best;
  }
}
