part of 'scene.dart';

extension _Room on _Space {
  void wallpaper(double w, double h) {
    final area = Rect.fromLTWH(0, 0, w, h);
    canvas.drawRect(
      area,
      Paint()
        ..shader = ui.Gradient.linear(
          Offset.zero,
          Offset(0, h),
          [const Color(0xff20245b), light, const Color(0xffffaf8a)],
          const [0, .52, 1],
        ),
    );
    canvas.drawCircle(
      Offset(w * .65, h * .53),
      h * .31,
      Paint()..color = const Color(0xffffdfb6),
    );
    for (int i = 0; i < 3; i++) {
      final path = Path()..moveTo(0, h);
      for (int j = 0; j <= 32; j++) {
        final relief =
            .10 * math.sin(j * .6 + i * 7) +
            .025 * math.cos(j * 2.6) +
            .075 * math.cos(j * .25);
        path.lineTo(w * j / 32, h * (.56 + .14 * i + relief));
      }
      path.lineTo(w, h);
      canvas.drawPath(path, Paint()..color = mix(night, light, .43 - .2 * i));
    }
  }

  void room() {
    final desk = layout.item(4), dw = desk.width, dd = desk.depth;
    final deskColor = [
      const Color(0xff35364c),
      const Color(0xff956046),
      const Color(0xffdadcec),
    ][layout.models[4]];
    final wall = mix(night, light, lit ? .135 : .05);
    face(p(-200, 0, -94), p(200, 0, -94), p(-200, 0, 165), 400, 259, night, (
      w,
      h,
    ) {
      for (int i = 0; i < 16; i++) {
        rect(i * 26, 0, .35, h, Colors.white10);
      }
    });
    face(p(-200, 240, -94), p(200, 240, -94), p(-200, 0, -94), 400, 240, wall, (
      w,
      h,
    ) {
      for (int i = 0; i < 40; i++) {
        rect(236 + i * 3, 0, 1.4, h, Colors.black26);
      }
      if (lit) {
        canvas.drawCircle(
          const Offset(192, 134),
          108,
          Paint()
            ..shader = ui.Gradient.radial(const Offset(192, 134), 108, [
              light.withValues(alpha: .55),
              light.withValues(alpha: 0),
            ]),
        );
      }
      rect(122, 77, 38, 52, night, 1);
      canvas.save();
      canvas.translate(125, 80);
      wallpaper(32, 46);
      canvas.restore();
      for (int i = 0; i < 8; i++) {
        final x = 177 + i * 8.4, y = 90 + (i.isEven ? 0.0 : 5.0);
        final hex = Path()
          ..addPolygon([
            for (int j = 0; j < 6; j++)
              Offset(
                x + 5.3 * math.cos(j * tau / 6),
                y + 5.3 * math.sin(j * tau / 6),
              ),
          ], true);
        canvas.drawPath(
          hex,
          Paint()..color = lit ? mix(light, accent, (i % 3) * .5) : steel,
        );
      }
    });
    strip(p(-185, 6, -93), p(185, 6, -93));
    origin = layout.positions[4];
    final legs = layout.models[4] == 2 ? edge : night;
    for (final side in [-1, 1]) {
      final x = side * (dw / 2 - 12);
      box(x, 0, 0, 9, 3, dd - 10, legs, hit: 4);
      box(x, 3, 0, 7, 67, 8, legs, hit: 4);
    }
    box(0, 70, 0, dw, 4, dd, deskColor, hit: 4);
    strip(p(-dw / 2, 72, dd / 2), p(dw / 2, 72, dd / 2));
    floor = 74;
    face(p(-44, .1, -5), p(36, .1, -5), p(-44, .1, 32), 80, 37, night);
    final clash = layout.clash;
    final items = [
      for (int i = 0; i < 4; i++)
        if (!layout.hidden[i]) i,
    ];
    double depth(int i) {
      final pos = layout.positions[i];
      return math.sin(camera.yaw) * pos.dx + math.cos(camera.yaw) * pos.dy;
    }

    items.sort((a, b) => depth(a).compareTo(depth(b)));
    for (final i in items) {
      origin = layout.positions[4] + layout.positions[i];
      turn = layout.angle(i);
      final item = layout.item(i),
          w = item.width,
          d = item.depth,
          v = layout.models[i];
      final outline = quad(
        p(-w / 2 - 1, .2, -d / 2 - 1),
        p(w / 2 + 1, .2, -d / 2 - 1),
        p(-w / 2 - 1, .2, d / 2 + 1),
      );
      final conflict = clash?.$1 == i || clash?.$2 == i;
      canvas.drawPath(
        outline,
        Paint()
          ..color = Colors.black38
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 4),
      );
      if (active == i || conflict)
        canvas.drawPath(
          outline,
          Paint()
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.5
            ..color = conflict ? const Color(0xffff726c) : Colors.white70,
        );
      switch (i) {
        case 0:
          final ice = v == 1 || v == 2 && layout.pc.parts.first == 1;
          final height = d < 40 ? 39.0 : 48.0;
          final shell = ice ? const Color(0xffd2d2ed) : steel;
          box(
            0,
            0,
            0,
            w,
            height,
            d,
            shell,
            hit: i,
            front: (a, b) {
              rect(1, 1, a - 2, b - 2, night, 1);
              for (int j = 0; j < 3; j++) {
                fan(a * .5, (j + .5) * b / 3, b / 6.6);
              }
            },
            side: (a, b) {
              rect(2, 2, a - 4, b - 4, night);
              fan(a * .6, b * .36, b * .18);
              rect(4, b * .61, a - 8, 2, light);
              rect(4, b * .8, a - 8, 6, steel);
            },
            top: (a, b) {
              for (int j = 0; j < 2; j++) {
                fan(a / 2, b * (.26 + j * .48), a * .35);
              }
            },
          );
        case 1:
          box(0, 0, 0, w * .46, 1.8, d, night, hit: i);
          box(0, 1, 0, 4, 25, 4, edge, hit: i);
          final panel = v == 2 ? 34.0 : w * .57;
          box(
            0,
            12,
            0,
            w,
            panel,
            3,
            night,
            hit: i,
            front: (a, b) {
              canvas.save();
              canvas.translate(1, 1);
              wallpaper(a - 2, b - 3);
              canvas.restore();
              rect(a / 2 - 1, b - 1.2, 2, .3, Colors.white);
            },
          );
        case 2:
          final keys = [
            const Color(0xffc3b4fe),
            edge,
            const Color(0xffeeeeff),
          ][v];
          box(
            0,
            0,
            0,
            w,
            2.5,
            d,
            night,
            hit: i,
            top: (a, b) {
              for (int row = 0; row < 5; row++) {
                for (int k = 0; k < 14; k++) {
                  if (row == 4 && k > 3 && k < 10) continue;
                  rect(
                    .5 + k * a / 14,
                    .4 + row * b / 5,
                    (k == 3 && row == 4 ? 7 : 1) * a / 14 - .7,
                    b / 5 - .65,
                    k == 0 || k == 13 ? accent : keys,
                    .25,
                  );
                }
              }
            },
          );
          strip(p(-w / 2, 1, d / 2), p(w / 2, 1, d / 2), accent);
        case 3:
          final body = [steel, Colors.white, const Color(0xfffd816b)][v];
          handles.areas.add((i, quad(p(-6, 0, -8), p(6, 0, -8), p(-6, 0, 8))));
          for (int j = 0; j < 5; j++) {
            final inset = j * .44;
            face(
              p(-w / 2 + inset, j * .8, -d / 2 + inset),
              p(w / 2 - inset, j * .8, -d / 2 + inset),
              p(-w / 2 + inset, j * .8, d / 2 - inset),
              w - 2 * inset,
              d - 2 * inset,
              Colors.transparent,
              (a, b) => rect(
                0,
                0,
                a,
                b,
                mix(body, Colors.black, .4 - j * .09),
                a / 2,
              ),
            );
          }
          strip(p(0, 3.6, -2), p(0, 3.6, 0));
      }
    }
  }
}
