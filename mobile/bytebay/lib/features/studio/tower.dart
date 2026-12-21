part of 'scene.dart';

extension _Tower on _Space {
  void tower(double progress, double spread, int? changed) {
    final build = layout.pc, parts = build.parts;
    final w = build.compact ? 36.0 : 43.0, h = build.compact ? 41.0 : 48.0;
    final l = -w / 2,
        r = w / 2,
        body = [
          steel,
          const Color(0xffcbd0e0),
          const Color(0xff505574),
        ][parts[0]];
    final glow = lit ? light : edge;
    // Parts move into position in assembly order, including a separate CPU and cooler.
    double enter(int i) {
      if (changed != null && changed != i) return 0;
      final delay = changed != null
          ? 0.0
          : [0, .10, .19, .47, .27, .35, .58, .42][i];
      return math
          .pow(
            1 - ((progress - delay) / (changed == null ? .42 : 1)).clamp(0, 1),
            3,
          )
          .toDouble();
    }

    double z(int i, double base) =>
        base + enter(i) * 20 + spread * [0, 3, 7, 16, 11, 10, 13, 6][i];
    final shadow = p(0, 0, 0);
    canvas.drawOval(
      Rect.fromCenter(
        center: shadow,
        width: size.width * .61,
        height: size.height * .16,
      ),
      Paint()
        ..color = Colors.black54
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 13),
    );
    for (final x in [l + 4, r - 4]) {
      box(x, 0, 0, 5, 1.6, 17, night);
    }
    box(0, 1.5, 0, w, 1.2, 22, body);
    box(0, 2.7, -10.6, w, h - 3, .8, body);
    box(l + .55, 2, -.1, 1.1, h - 2, 22, body);
    final boardWidth = parts[1] == 0 ? 29.0 : 24.0;
    final cpuX = l + 12, cpuY = h - 15;
    box(
      l + 3 + boardWidth / 2,
      h - 30,
      z(1, -9),
      boardWidth,
      25,
      1.4,
      const Color(0xff191932),
      front: (width, height) {
        for (int i = 0; i < 14; i++) {
          line(
            Offset(i * 1.6 + 1, 0),
            Offset(i * 1.6 + 1, 24),
            const Color(0xff4b4863),
            .16,
          );
        }
        for (int i = 0; i < 8; i++) {
          rect(2, 2 + i * 2, 1.6, 1.5, edge);
        }
        rect(4, 1, 12, 1.4, steel);
        rect(5, 5, 9, 9, edge);
        rect(5.6, 5.6, 7.8, 7.8, night);
        label(parts[1] == 1 ? 'LGA1700' : 'AM5', 4, 15, 1.4, Colors.white70);
      },
    );
    box(
      cpuX,
      cpuY - 3,
      z(2, -7),
      6,
      6,
      1,
      const Color(0xffb3acac),
      front: (a, b) {
        label(['R5', 'R7', 'i5'][parts[2]], 1, 1.7, 2, night);
      },
    );
    final sticks = parts[4] == 1 ? 4 : 2;
    for (int i = 0; i < sticks; i++) {
      final x = cpuX + 6 + i * 2.0;
      box(
        x,
        h - 22,
        z(4, -5),
        1.5,
        14,
        4,
        edge,
        front: (a, b) {
          rect(.2, .4, 1.1, 13.2, i.isEven ? glow : accent, .5);
        },
      );
    }
    box(
      l + 11,
      h - 27,
      z(5, -5),
      12,
      2.6,
      1.8,
      steel,
      front: (a, b) {
        rect(0, 0, .8, b, const Color(0xffffc173));
        label(
          'NVMe    ${[1, 2, 4][parts[5]]} TB',
          1.4,
          .35,
          1.35,
          Colors.white,
        );
      },
    );
    final pump = z(3, -2) + (active == 2 ? 9 : 0);
    final water = parts[3] != 1;
    if (water) {
      for (int i = 0; i < 2; i++) {
        final path = Path()
          ..moveToOffset(p(cpuX - 2 + i * 2, cpuY + 2, pump))
          ..cubicToOffsets(
            p(cpuX - 12, cpuY + 6, 4),
            p(cpuX + 1, h - 7, 4),
            p(7 + i * 1.8, h - 2, 0),
          );
        for (final (c, thickness) in [(night, 5.0), (edge, 1.0)]) {
          canvas.drawPath(
            path,
            Paint()
              ..style = PaintingStyle.stroke
              ..strokeWidth = thickness
              ..color = c,
          );
        }
      }
    }
    box(
      cpuX,
      cpuY - 4,
      pump,
      8,
      8,
      5,
      night,
      front: (a, b) {
        if (!water) {
          fan(4, 4, 3.9);
          return;
        }
        canvas.drawCircle(
          const Offset(4, 4),
          3.25,
          Paint()
            ..color = glow
            ..style = PaintingStyle.stroke
            ..strokeWidth = .5,
        );
        label(['R5', 'R7', 'i5'][parts[2]], 2.5, 2.7, 2.2, Colors.white);
      },
    );
    final card = [30.5, 23.5, 34.0][parts[6]], gpuY = h - 33 - spread * 4;
    box(
      l + 2 + card / 2,
      gpuY,
      z(6, 1),
      card,
      5.5,
      14,
      night,
      front: (a, b) {
        rect(.5, .4, a - 1, .4, glow);
        for (int i = 0; i < 6; i++) {
          rect(1 + i * .6, 1.5, .25, 3, edge);
        }
        label(build[6].name, 6, 1.7, 1.8, Colors.white);
        rect(a - 4, 2, 2, 1, accent, .3);
      },
      top: (a, b) {
        final count = card < 25 ? 2 : 3;
        for (int i = 0; i < count; i++) {
          fan(a * (i + .5) / count, 7, 4.8);
        }
      },
    );
    box(
      l + 11,
      3,
      z(7, 0),
      21,
      7,
      17,
      steel,
      front: (a, b) {
        for (int i = 0; i < 10; i++) {
          rect(1 + i * .6, 1, .3, 5, night);
        }
        label('VOLT  ${build.supply} W', 8, 2, 1.65, Colors.white70);
      },
    );
    final front = r - 1 + spread * 5;
    box(
      front,
      2.5,
      0,
      2,
      h - 3,
      22,
      body,
      side: (a, b) {
        rect(1, 1, a - 2, b - 2, night, 1.2);
        for (int i = 0; i < 3; i++) {
          fan(a / 2, b * (i + .5) / 3, b / 6.3);
        }
      },
    );
    box(
      0,
      h + spread * 4,
      0,
      w,
      1.3,
      22,
      body,
      top: (a, b) {
        for (int i = 0; i < 2; i++)
          fan(a * .33 + i * a * .35, b / 2, parts[3] == 2 ? 7.6 : 6.4);
        rect(a - 4, 3, 2, 2, glow, 1);
      },
    );
    strip(p(l, 2.8, 11), p(r, 2.8, 11));
    final glass = 11.3 + spread * 21;
    face(
      p(l, h, glass),
      p(r, h, glass),
      p(l, 3, glass),
      w,
      h - 3,
      Colors.white.withValues(alpha: .035),
      (a, b) {
        canvas.drawPath(
          Path()
            ..moveTo(0, 0)
            ..lineTo(a * .76, 0)
            ..lineTo(0, b * .81)
            ..close(),
          Paint()..color = Colors.white.withValues(alpha: .045),
        );
        for (final dx in [1.2, a - 1.2]) {
          for (final dy in [1.2, b - 1.2]) {
            canvas.drawCircle(Offset(dx, dy), .42, Paint()..color = edge);
          }
        }
      },
    );
  }
}

extension _Curves on Path {
  void moveToOffset(Offset p) => moveTo(p.dx, p.dy);
  void cubicToOffsets(Offset a, Offset b, Offset c) =>
      cubicTo(a.dx, a.dy, b.dx, b.dy, c.dx, c.dy);
}
