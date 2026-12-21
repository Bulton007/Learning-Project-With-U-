import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';

import '../setup_designer/layout.dart';

part 'tower.dart';
part 'room.dart';

const leds = [
  Color(0xffbb91ff),
  Color(0xff9a68ff),
  Color(0xff52deff),
  Color(0xff44f5bc),
  Color(0xffff914b),
  Color(0xffff69bf),
  Color(0xff686581),
];
const night = Color(0xff121222),
    steel = Color(0xff37374c),
    edge = Color(0xff64647e);
const tau = math.pi * 2;

// Orthographic camera. World Y is up. A positive Z points toward the viewer.
class Camera {
  final double yaw, pitch, zoom;
  final bool room;
  const Camera(this.yaw, this.pitch, this.zoom, this.room);
  double scale(Size size) =>
      zoom *
      math.min(size.width / (room ? 235 : 78), size.height / (room ? 181 : 69));
  Offset project(Size size, double x, double y, double z) {
    final depth = math.sin(yaw) * x + math.cos(yaw) * z;
    final relativeHeight = y - (room ? 68 : 24);
    return size.center(Offset.zero) +
        Offset(
              math.cos(yaw) * x - math.sin(yaw) * z,
              depth * math.sin(pitch) - relativeHeight * math.cos(pitch),
            ) *
            scale(size);
  }

  Offset groundDelta(Size size, Offset screenDelta) {
    final x = screenDelta.dx, z = screenDelta.dy / math.sin(pitch);
    return Offset(
          x * math.cos(yaw) + z * math.sin(yaw),
          -x * math.sin(yaw) + z * math.cos(yaw),
        ) /
        scale(size);
  }
}

class Handles {
  final areas = <(int, Path)>[];
  int? pick(Offset p) {
    for (final (index, shape) in areas.reversed) {
      if (shape.contains(p)) return index;
    }
    return null;
  }
}

class Scene extends CustomPainter {
  final Layout layout;
  final Camera camera;
  final Handles handles;
  final int active;
  final Animation<double> time, assembly, split;
  final int? changed;
  Scene(
    this.layout,
    this.camera,
    this.handles,
    this.active,
    this.time,
    this.assembly,
    this.split,
    this.changed,
  ) : super(repaint: Listenable.merge([time, assembly, split]));

  @override
  void paint(Canvas canvas, Size size) {
    handles.areas.clear();
    final scene = _Space(
      canvas,
      size,
      layout,
      camera,
      handles,
      active,
      time.value * tau,
    );
    scene.background();
    if (camera.room) {
      scene.room();
    } else {
      scene.tower(assembly.value, split.value, changed);
    }
  }

  @override
  bool shouldRepaint(Scene oldDelegate) => true;
}

typedef Texture = void Function(double width, double height);

class _Space {
  final Canvas canvas;
  final Size size;
  final Layout layout;
  final Camera camera;
  final Handles handles;
  final int active;
  final double time;
  _Space(
    this.canvas,
    this.size,
    this.layout,
    this.camera,
    this.handles,
    this.active,
    this.time,
  );

  bool get lit => layout.rgb != 6;
  Color get light => layout.rgb == 0
      ? HSVColor.fromAHSV(
          1,
          (260 + time * 180 / math.pi) % 360,
          .62,
          1,
        ).toColor()
      : leds[layout.rgb];
  Color get accent => layout.rgb == 0
      ? HSVColor.fromAHSV(
          1,
          (188 + time * 180 / math.pi) % 360,
          .73,
          1,
        ).toColor()
      : light;
  Color mix(Color a, Color b, double t) => Color.lerp(a, b, t)!;
  void background() {
    final screen = Offset.zero & size;
    canvas.drawRect(
      screen,
      Paint()
        ..shader = ui.Gradient.radial(screen.center, size.longestSide * .68, [
          mix(night, light, .24),
          const Color(0xff0c0b19),
        ]),
    );
    for (double x = 6; x < size.width; x += 17) {
      for (double y = 6; y < size.height; y += 17) {
        canvas.drawCircle(Offset(x, y), .65, Paint()..color = Colors.white12);
      }
    }
  }

  Offset origin = Offset.zero;
  double turn = 0, floor = 0;
  Offset p(double x, double y, double z) => camera.project(
    size,
    origin.dx + math.cos(turn) * x - math.sin(turn) * z,
    y + floor,
    origin.dy + math.sin(turn) * x + math.cos(turn) * z,
  );
  void line(Offset a, Offset b, Color color, [double width = 1]) {
    canvas.drawLine(
      a,
      b,
      Paint()
        ..strokeWidth = width
        ..strokeCap = StrokeCap.round
        ..color = color,
    );
  }

  void strip(Offset a, Offset b, [Color? color]) {
    if (!lit) return;
    final c = color ?? light;
    canvas.drawLine(
      a,
      b,
      Paint()
        ..strokeWidth = 5
        ..color = c.withValues(alpha: .5)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 5),
    );
    line(a, b, c, 1.6);
  }

  Path quad(Offset a, Offset b, Offset c) =>
      Path()..addPolygon([a, b, b + c - a, c], true);
  // Map the texture's local coordinates onto a projected rectangular face.
  void face(
    Offset a,
    Offset b,
    Offset c,
    double w,
    double h,
    Color color, [
    Texture? texture,
  ]) {
    final u = (b - a) / w, v = (c - a) / h;
    if ((u.dx * v.dy - u.dy * v.dx).abs() < .00001) return;
    final shape = quad(a, b, c);
    canvas.drawPath(shape, Paint()..color = color);
    if (texture != null) {
      canvas.save();
      canvas.clipPath(shape);
      canvas.transform(
        Float64List.fromList([
          u.dx,
          u.dy,
          0,
          0,
          v.dx,
          v.dy,
          0,
          0,
          0,
          0,
          1,
          0,
          a.dx,
          a.dy,
          0,
          1,
        ]),
      );
      texture(w, h);
      canvas.restore();
    }
    canvas.drawPath(
      shape,
      Paint()
        ..color = Colors.white.withValues(alpha: .13)
        ..strokeWidth = .65
        ..style = PaintingStyle.stroke,
    );
  }

  // Boxes are centred on x,z with a base at y. Draw the visible side, front and lid.
  void box(
    double x,
    double y,
    double z,
    double w,
    double h,
    double d,
    Color color, {
    Texture? front,
    Texture? side,
    Texture? top,
    int? hit,
  }) {
    final l = x - w / 2, r = x + w / 2, f = z + d / 2, b = z - d / 2, t = y + h;
    final right = math.sin(camera.yaw + turn) >= 0;
    final near = math.cos(camera.yaw + turn) >= 0;
    final sx = right ? r : l, nz = near ? f : b;
    void draw(
      Offset a,
      Offset end,
      Offset lower,
      double width,
      double height,
      Color shade,
      Texture? paint,
    ) {
      face(a, end, lower, width, height, shade, paint);
      if (hit != null) handles.areas.add((hit, quad(a, end, lower)));
    }

    draw(
      p(sx, t, f),
      p(sx, t, b),
      p(sx, y, f),
      d,
      h,
      mix(color, Colors.black, .28),
      side,
    );
    draw(
      p(l, t, nz),
      p(r, t, nz),
      p(l, y, nz),
      w,
      h,
      color,
      near ? front : null,
    );
    draw(
      p(l, t, b),
      p(r, t, b),
      p(l, t, f),
      w,
      d,
      mix(color, Colors.white, .14),
      top,
    );
  }

  void rect(
    double x,
    double y,
    double w,
    double h,
    Color color, [
    double radius = 0,
  ]) {
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromLTWH(x, y, w, h),
        Radius.circular(radius),
      ),
      Paint()..color = color,
    );
  }

  void label(String text, double x, double y, double fontSize, Color color) {
    final paragraph =
        (ui.ParagraphBuilder(
                ui.ParagraphStyle(
                  fontSize: fontSize * 10,
                  fontWeight: FontWeight.w800,
                ),
              )
              ..pushStyle(ui.TextStyle(color: color))
              ..addText(text))
            .build()
          ..layout(const ui.ParagraphConstraints(width: 600));
    canvas.save();
    canvas.translate(x, y);
    canvas.scale(.1);
    canvas.drawParagraph(paragraph, Offset.zero);
    canvas.restore();
    paragraph.dispose();
  }

  void fan(double x, double y, double r) {
    final center = Offset(x, y);
    final bounds = Rect.fromCircle(center: center, radius: r);
    canvas.drawCircle(center, r, Paint()..color = night);
    canvas.drawCircle(
      center,
      r * .94,
      Paint()
        ..shader = ui.Gradient.radial(
          center,
          r,
          [night, lit ? light.withValues(alpha: .5) : steel, night],
          const [0, .74, 1],
        ),
    );
    canvas.save();
    canvas.translate(x, y);
    canvas.rotate(time * 10);
    final blade = Path()
      ..moveTo(0, 0)
      ..quadraticBezierTo(-r * .2, -r * .48, 0, -r * .8)
      ..quadraticBezierTo(r * .32, -r * .75, r * .46, -r * .58)
      ..lineTo(0, 0);
    for (int i = 0; i < 9; i++) {
      canvas.drawPath(blade, Paint()..color = Colors.white24);
      canvas.rotate(tau / 9);
    }
    canvas.restore();
    canvas.drawCircle(center, r * .27, Paint()..color = night);
    final ink = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = r * .085
      ..shader = SweepGradient(
        colors: [light, accent, lit ? Colors.white : steel, light],
      ).createShader(bounds);
    for (final fraction in [.9, .3])
      canvas.drawCircle(center, r * fraction, ink);
  }
}
