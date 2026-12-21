import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui';

import '../pc_builder/build.dart';
import '../studio/presets.dart';

typedef Entry = ({String category, Preset model});

class Layout {
  Build pc = Build();
  int rgb = 0;
  final models = [2, 1, 0, 0, 0];
  final hidden = List.filled(5, false);
  final turns = List.filled(5, 0);
  final positions = List<Offset>.filled(5, Offset.zero);
  Layout() {
    arrange(false);
  }
  bool get custom => !hidden[0] && models[0] == 2;
  Preset item(int i, [int? variant]) {
    final v = variant ?? models[i];
    if (i == 0 && v == 2)
      return Preset(
        'My custom PC',
        '8 parts',
        pc.total,
        pc.compact ? 21 : 24,
        pc.compact ? 36 : 43,
      );
    return equipment[i][v];
  }

  Iterable<Entry> plan(bool room) sync* {
    if (!room || custom) {
      for (int i = 0; i < 8; i++) {
        yield (category: 'component', model: pc[i]);
      }
    }
    if (room) {
      for (int i = 0; i < 5; i++) {
        if (!hidden[i] && !(i == 0 && custom)) {
          yield (
            category: [
              'desktop',
              'accessory',
              'accessory',
              'accessory',
              'furniture',
            ][i],
            model: item(i),
          );
        }
      }
    }
  }

  int total(bool room) =>
      plan(room).fold(0, (sum, line) => sum + line.model.price);

  void arrange(bool left) {
    final side = left ? -1.0 : 1.0;
    turns.fillRange(0, 5, 0);
    positions.setAll(0, [
      Offset((item(4).width / 2 - 16) * side, -9),
      Offset(-12 * side, -18),
      Offset(-13 * side, 17),
      Offset(17 * side, 17),
      Offset.zero,
    ]);
    fit();
  }

  double angle(int i) => turns[i] * math.pi / 12;
  Offset axis(int i) => Offset(math.cos(angle(i)), math.sin(angle(i)));
  Offset cross(int i) => Offset(-axis(i).dy, axis(i).dx);
  double dot(Offset a, Offset b) => a.dx * b.dx + a.dy * b.dy;
  double extent(int i, Offset direction) =>
      (dot(axis(i), direction).abs() * item(i).width +
          dot(cross(i), direction).abs() * item(i).depth) /
      2;
  // Leave a centimetre free on each edge, even on the shallowest desk.
  bool fitsDepth(int i) =>
      extent(i, const Offset(0, 1)) <= item(4).depth / 2 - 1;
  void rotate(int i) {
    if (i == 4) return;
    do {
      turns[i] = turns[i] == 3 ? -3 : turns[i] + 1;
    } while (turns[i] != 0 && !fitsDepth(i));
    move(i, positions[i]);
  }

  void move(int i, Offset next) {
    while (turns[i] != 0 && !fitsDepth(i)) {
      turns[i] -= turns[i].sign;
    }
    final x =
        (i == 4 ? 128 : item(4).width / 2 - 1) - extent(i, const Offset(1, 0));
    final z =
        (i == 4 ? 72 : item(4).depth / 2 - 1) - extent(i, const Offset(0, 1));
    positions[i] = Offset(next.dx.clamp(-x, x), next.dy.clamp(-z, z));
  }

  void fit() {
    for (int i = 0; i < 5; i++) {
      move(i, positions[i]);
    }
  }

  // Separating axes for the two rotated footprints in desk-local centimetres.
  bool intersects(int i, int j) {
    final delta = positions[i] - positions[j];
    for (final direction in [axis(i), cross(i), axis(j), cross(j)]) {
      if (dot(direction, delta).abs() + .0001 >=
          extent(i, direction) + extent(j, direction))
        return false;
    }
    return true;
  }

  (int, int)? get clash {
    for (int i = 1; i < 4; i++) {
      for (int j = 0; j < i; j++) {
        if (!hidden[i] && !hidden[j] && intersects(j, i)) return (j, i);
      }
    }
    return null;
  }

  String encode() => jsonEncode({
    'v': 1,
    'pc': pc.parts,
    'rgb': rgb,
    'models': models,
    'hidden': hidden,
    'turns': turns,
    'positions': [
      for (final p in positions) [p.dx, p.dy],
    ],
  });
  static Layout? decode(String? raw) {
    if (raw == null || raw.length > 2000) return null;
    try {
      final data = jsonDecode(raw);
      if (data is! Map || data['v'] != 1) return null;
      bool indices(dynamic values, int count, int low, int high) =>
          values is List &&
          values.length == count &&
          values.every((v) => v is int && v >= low && v <= high);
      final hidden = data['hidden'], points = data['positions'];
      if (!indices(data['pc'], 8, 0, 2) ||
          !indices(data['models'], 5, 0, 2) ||
          !indices([data['rgb']], 1, 0, 6) ||
          !indices(data['turns'], 5, -3, 3) ||
          data['turns'][4] != 0 ||
          hidden is! List ||
          hidden.length != 5 ||
          !hidden.every((x) => x is bool) ||
          hidden[4] != false ||
          points is! List ||
          points.length != 5 ||
          !points.every(
            (p) =>
                p is List &&
                p.length == 2 &&
                p.every((v) => v is num && v.isFinite),
          ))
        return null;
      final room = Layout()
        ..pc = Build(List<int>.from(data['pc']))
        ..rgb = data['rgb'];
      room.models.setAll(0, List<int>.from(data['models']));
      room.turns.setAll(0, List<int>.from(data['turns']));
      room.hidden.setAll(0, hidden.cast<bool>());
      for (int i = 0; i < 5; i++) {
        room.move(i, Offset(points[i][0].toDouble(), points[i][1].toDouble()));
      }
      return room;
    } on FormatException {
      return null;
    }
  }
}
