// Orbit 75's layered projection, adapted from the supplied ByteBay Studio HTML.
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';

const _palettes = [
  [
    0xff9181ea,
    0xffdbd4ff,
    0xfff7f6ff,
    0xffb7a5ff,
    0xff7052dc,
    0xffff764f,
    0xff201655,
    0xffa598ff,
    0xff47387c,
  ],
  [
    0xff1d2633,
    0xff343941,
    0xff373e51,
    0xff545d77,
    0xff2b3257,
    0xffbdf85e,
    0xffe0e5ff,
    0xffb8ff57,
    0xff17182b,
  ],
  [
    0xffd8a0a9,
    0xffffe7dc,
    0xfffff8ea,
    0xffffc9ad,
    0xfffc8058,
    0xffde4541,
    0xff672942,
    0xffffb772,
    0xff843b56,
  ],
];
const _layout = [
  'esc _:.4 F1 F2 F3 F4 _:.15 F5 F6 F7 F8 _:.15 F9 F10 F11 F12 _:.2 del _:.2 knob',
  '` 1 2 3 4 5 6 7 8 9 0 - = back:2 _:.25 home',
  r'tab:1.5 Q W E R T Y U I O P [ ] \:1.5 _:.25 pgUp',
  "caps:1.75 A S D F G H J K L ; ' enter:2.25 _:.25 pgDn",
  'shift:2.25 Z X C V B N M , . / shift:1.75 _:.25 ↑ _:.25 end',
  'ctrl:1.25 ◆:1.25 alt:1.25 BYTEBAY:6.25 alt fn ctrl _:.25 ← ↓ →',
];
typedef _Keycap = ({
  String label,
  double x,
  double y,
  double width,
  int row,
  int tone,
});

final List<_Keycap> _keys = [
  for (final (row, line) in _layout.indexed) ..._row(row, line),
];
List<_Keycap> _row(int row, String line) {
  double position = -8.125;
  final result = <_Keycap>[];
  for (final token in line.split(' ')) {
    final parts = token.split(':');
    final label = parts.first;
    final width = parts.length == 2 ? double.parse(parts.last) : 1.0;
    if (label != '_') {
      final tone = ['knob', 'esc', 'enter'].contains(label)
          ? 5
          : label == 'BYTEBAY' || '←↑↓→◆'.contains(label)
          ? 4
          : (row == 0
                ? ((int.tryParse(label.substring(1)) ?? 0) / 4.4).floor().isEven
                : label.length > 1)
          ? 3
          : 2;
      result.add((
        label: label,
        x: position + width / 2,
        y: row - 2.65 + (row == 0 ? 0 : .3),
        width: width - .064,
        row: row,
        tone: tone,
      ));
    }
    position += width;
  }
  return result;
}

class OrbitKeyboard extends StatefulWidget {
  final int theme;
  const OrbitKeyboard({super.key, required this.theme});
  @override
  State<OrbitKeyboard> createState() => _OrbitKeyboardState();
}

class _OrbitKeyboardState extends State<OrbitKeyboard> {
  double yaw = -.265, pitch = .75;
  bool lifted = false;
  void reset() => setState(() {
    yaw = -.265;
    pitch = .75;
  });

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    return Column(
      children: [
        LayoutBuilder(
          builder: (context, bounds) {
            final height = (bounds.maxWidth / 1.65).clamp(170.0, 290.0);
            return GestureDetector(
              key: const ValueKey('orbit-keyboard'),
              onDoubleTap: reset,
              onPanUpdate: (event) => setState(() {
                yaw += event.delta.dx / bounds.maxWidth * 3.7;
                pitch = (pitch + event.delta.dy / height * 1.3).clamp(
                  .14,
                  1.23,
                );
              }),
              child: Semantics(
                image: true,
                label:
                    'Orbit 75 keyboard. Drag to rotate; double tap to reset.',
                child: TweenAnimationBuilder<double>(
                  tween: Tween(end: lifted ? 1.0 : 0.0),
                  duration: reduce
                      ? Duration.zero
                      : const Duration(milliseconds: 420),
                  curve: Curves.easeOutCubic,
                  builder: (_, lift, _) => CustomPaint(
                    size: Size(bounds.maxWidth, height),
                    painter: OrbitKeyboardPainter(
                      theme: widget.theme,
                      yaw: yaw,
                      pitch: pitch,
                      lift: lift,
                    ),
                  ),
                ),
              ),
            );
          },
        ),
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          children: [
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: Colors.white,
                side: const BorderSide(color: Colors.white38),
              ),
              onPressed: () => setState(() => lifted = !lifted),
              icon: const Icon(Icons.layers_outlined, size: 16),
              label: Text(lifted ? 'Assemble' : 'Lift keys'),
            ),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: Colors.white,
                side: const BorderSide(color: Colors.white38),
              ),
              onPressed: reset,
              icon: const Icon(Icons.restart_alt, size: 16),
              label: const Text('Reset'),
            ),
            const Text(
              'Drag to rotate',
              style: TextStyle(color: Colors.white70, fontSize: 11),
            ),
          ],
        ),
      ],
    );
  }
}

class OrbitKeyboardPainter extends CustomPainter {
  final int theme;
  final double yaw, pitch, lift;
  const OrbitKeyboardPainter({
    required this.theme,
    required this.yaw,
    required this.pitch,
    required this.lift,
  });
  @override
  bool shouldRepaint(OrbitKeyboardPainter old) =>
      theme != old.theme ||
      yaw != old.yaw ||
      pitch != old.pitch ||
      lift != old.lift;

  @override
  void paint(Canvas canvas, Size size) {
    final colors = _palettes[theme].map(Color.new).toList();
    final c = math.cos(yaw),
        s = math.sin(yaw),
        cp = math.cos(pitch),
        sp = math.sin(pitch);
    final extentX = 17.35 * c.abs() + 7.2 * s.abs();
    final extentY =
        (17.35 * s.abs() + 7.2 * c.abs()) * cp + sp * (1.8 + lift * 2.35);
    final scale = math.min(
      size.width * .94 / extentX,
      size.height * .92 / extentY,
    );
    final cx = size.width * .507,
        cy = size.height * .51 + (.08 + 1.06 * lift) * scale * sp;
    Color shade(Color a, int n) => Color.fromARGB(
      255,
      ((a.r * 255).round() + n).clamp(0, 255),
      ((a.g * 255).round() + n).clamp(0, 255),
      ((a.b * 255).round() + n).clamp(0, 255),
    );
    void plane(double x, double y, double z, void Function() paint) {
      canvas.save();
      canvas.transform(
        Float64List.fromList([
          scale * c,
          scale * s * cp,
          0,
          0,
          -scale * s,
          scale * c * cp,
          0,
          0,
          0,
          0,
          1,
          0,
          cx + (x * c - y * s) * scale,
          cy + ((x * s + y * c) * cp - z * sp) * scale,
          0,
          1,
        ]),
      );
      paint();
      canvas.restore();
    }

    void rounded(
      double w,
      double h,
      double radius,
      List<Color> fill, {
      Color? stroke,
    }) {
      final rect = Rect.fromCenter(center: Offset.zero, width: w, height: h);
      final shape = RRect.fromRectAndRadius(rect, Radius.circular(radius));
      final paint = Paint()..color = fill.first;
      if (fill.length > 1) {
        paint.shader = LinearGradient(colors: fill).createShader(rect);
      }
      canvas.drawRRect(shape, paint);
      if (stroke != null)
        canvas.drawRRect(
          shape,
          Paint()
            ..color = stroke
            ..style = PaintingStyle.stroke
            ..strokeWidth = .018,
        );
    }

    void plate(
      double z,
      List<Color> fill, [
      double w = 16.96,
      double h = 6.96,
      double radius = .47,
    ]) => plane(0, 0, z, () => rounded(w, h, radius, fill));
    plane(0, .63, -1.08, () {
      canvas.scale(1, .37);
      canvas.drawCircle(
        Offset.zero,
        9.2,
        Paint()
          ..shader = const RadialGradient(
            colors: [Color(0xcc050216), Color(0x00080221)],
          ).createShader(const Rect.fromLTWH(-9.2, -9.2, 18.4, 18.4)),
      );
    });
    plate(-.86, [colors[8]], 16.82, 6.82);
    for (var i = 0; i < 10; i++) {
      plate(-.81 + i * .047, [
        colors[0],
        colors[8],
        shade(colors[8], -30),
        colors[8],
        colors[0],
        colors[8],
      ]);
    }
    plate(-.359, [
      colors[7],
      colors[1],
      colors[7],
      colors[4],
      colors[5],
      colors[1],
    ]);
    for (var i = 0; i < 9; i++) {
      plate(-.302 + i * .038, [
        colors[1],
        colors[0],
        shade(colors[0], -68),
        colors[0],
        colors[1],
      ]);
    }
    plate(.02, [colors[1], colors[0], colors[1], colors[0]]);
    plate(
      .057,
      [colors[8], shade(colors[8], -37), colors[8]],
      16.36,
      6.39,
      .19,
    );
    final posed = [..._keys]
      ..sort((a, b) => (a.x * s + a.y * c).compareTo(b.x * s + b.y * c));
    for (final key in posed) {
      plane(
        key.x,
        key.y,
        .09,
        () => rounded(key.width + .026, .956, .12, [const Color(0xb0090528)]),
      );
      if (lift > .015) {
        plane(
          key.x,
          key.y,
          .14,
          () => rounded(.61, .6, .095, [colors[8]], stroke: colors[1]),
        );
        plane(key.x, key.y, .23, () {
          rounded(.41, .42, .055, [colors[5]]);
          rounded(.27, .09, .016, [const Color(0xff54274e)]);
          rounded(.09, .27, .016, [const Color(0xff54274e)]);
        });
      }
    }
    for (final key in posed) {
      final color = colors[key.tone];
      final bottom =
          .1 + lift * (1.58 + .16 * (5 - key.row) + .14 * math.cos(key.x));
      if (key.label == 'knob') {
        for (var i = 0; i < 11; i++) {
          plane(
            key.x,
            key.y,
            bottom + i * .058,
            () => rounded(.89, .89, .445, [
              shade(color, -40),
              color,
              shade(color, 27),
              shade(color, -55),
            ]),
          );
        }
        plane(
          key.x,
          key.y,
          bottom + .63,
          () => rounded(.9, .9, .45, [
            shade(color, 70),
            color,
            shade(color, -37),
          ], stroke: Colors.white54),
        );
        continue;
      }
      final thickness = .47 + (3 - key.row).abs() * .022;
      final layers = (thickness * sp / .059).ceil() + 1;
      final side = [
        shade(color, -53),
        shade(color, -117),
        shade(color, -58),
        shade(color, -31),
      ];
      for (var i = 0; i < layers; i++) {
        final f = i / layers;
        plane(
          key.x,
          key.y,
          bottom + thickness * f,
          () => rounded(key.width - .154 * f, .933 - .15 * f, .119, side),
        );
      }
      plane(key.x, key.y, bottom + thickness, () {
        rounded(key.width - .134, .801, .12, [
          shade(color, 17),
          color,
          shade(color, -29),
        ], stroke: theme == 1 ? Colors.white24 : Colors.white60);
        rounded(key.width - .215, .723, .093, [
          shade(color, -6),
          shade(color, 7),
          color,
        ]);
        final label = key.label == 'back'
            ? '⌫'
            : key.label == 'BYTEBAY'
            ? 'B Y T E B A Y'
            : key.label;
        final font = label.length == 1
            ? 32.2
            : key.label == 'BYTEBAY'
            ? 16.8
            : label.length >= 4
            ? 17.9
            : 21.8;
        final text = TextPainter(
          text: TextSpan(
            text: label,
            style: TextStyle(
              fontSize: font,
              color: key.tone == 5 || (key.tone == 4 && theme == 0)
                  ? theme == 1
                        ? const Color(0xff161c29)
                        : Colors.white
                  : colors[6],
              fontWeight: FontWeight.bold,
            ),
          ),
          textDirection: TextDirection.ltr,
        )..layout();
        canvas.save();
        canvas.scale(.01);
        text.paint(canvas, Offset(-text.width / 2, -text.height / 2));
        canvas.restore();
        text.dispose();
      });
    }
  }
}
