import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';
import '../catalog/catalog.dart';
import '../setup_designer/layout.dart';
import 'presets.dart';
import 'scene.dart';

const designKey = 'bytebay.studio.v1';

class Studio extends StatefulWidget {
  final Store store;
  final Layout draft;
  final ValueChanged<Layout> remember;
  const Studio(this.store, this.draft, this.remember, {super.key});
  @override
  State<Studio> createState() => _StudioState();
}

class _StudioState extends State<Studio> with TickerProviderStateMixin {
  late Layout layout = widget.draft;
  late final clock = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 12),
  );
  late final assembly = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1450),
    value: 1,
  );
  late final split = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 440),
  );
  final handles = Handles();
  bool room = false, motion = true, reduced = false, exploded = false;
  int active = 0, last = -1, view = 0;
  int? changed, drag;
  double yaw = .57, pitch = .24, zoom = 1;
  late Camera startCamera;
  Offset start = Offset.zero, position = Offset.zero;
  bool get playing => motion && !reduced;
  Camera get camera => Camera(yaw, pitch, zoom, room);
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    reduced = MediaQuery.disableAnimationsOf(context);
    animate();
  }

  void animate() {
    if (playing) {
      if (!clock.isAnimating) clock.repeat();
    } else {
      clock.stop();
      assembly.value = 1;
      split.value = exploded ? 1 : 0;
    }
  }

  void replay([int? slot]) {
    changed = slot;
    if (playing) {
      assembly.duration = Duration(milliseconds: slot == null ? 1450 : 500);
      assembly.forward(from: 0);
    }
  }

  @override
  void dispose() {
    clock.dispose();
    assembly.dispose();
    split.dispose();
    super.dispose();
  }

  void resetCamera([int mode = 0]) {
    view = mode;
    yaw = room ? (mode == 0 ? -.32 : 0) : .57;
    pitch = room ? [.34, .19, math.pi / 2][mode] : .24;
    zoom = 1;
    drag = null;
  }

  void switchMode(bool next) => setState(() {
    room = next;
    active = 0;
    resetCamera();
    if (!room) replay();
  });
  void choose(int id) => setState(() {
    if (room) {
      layout.models[active] = id;
      layout.hidden[active] = false;
    } else {
      last = active;
      layout.pc = layout.pc.select(active, id);
      replay(active);
    }
    layout.fit();
  });
  Future<void> persist(bool save) async {
    final prefs = SharedPreferencesAsync();
    try {
      if (save) {
        await prefs.setString(designKey, layout.encode());
        if (mounted) notice(context, 'Design saved on this device.');
      } else {
        final restored = Layout.decode(await prefs.getString(designKey));
        if (!mounted) return;
        if (restored == null) {
          notice(context, 'No valid design saved yet.');
          return;
        }
        widget.remember(restored);
        setState(() {
          layout = restored;
          last = -1;
          resetCamera();
          replay();
        });
        notice(context, 'Saved design restored.');
      }
    } on Exception {
      if (mounted) notice(context, 'Device storage unavailable.');
    }
  }

  Widget scene() => LayoutBuilder(
    builder: (context, bounds) {
      final size = bounds.biggest;
      return ClipRRect(
        borderRadius: BorderRadius.circular(24),
        child: Stack(
          fit: StackFit.expand,
          children: [
            Semantics(
              label: room
                  ? '3D room. Drag furniture or equipment to move.'
                  : '3D PC. Drag to orbit and pinch to zoom.',
              child: Listener(
                onPointerDown: (event) {
                  start = event.localPosition;
                },
                child: GestureDetector(
                  key: const ValueKey('scene'),
                  onTapUp: (event) {
                    if (room) {
                      final id = handles.pick(event.localPosition);
                      if (id != null) setState(() => active = id);
                    }
                  },
                  behavior: HitTestBehavior.opaque,
                  onDoubleTap: () => setState(() => resetCamera()),
                  onScaleStart: (d) {
                    startCamera = camera;

                    drag = room ? handles.pick(start) : null;
                    if (drag != null) {
                      position = layout.positions[drag!];
                      setState(() => active = drag!);
                    }
                  },
                  onScaleUpdate: (d) => setState(() {
                    final delta = d.localFocalPoint - start;
                    if (d.pointerCount > 1) {
                      drag = null;
                      zoom = (startCamera.zoom * d.scale).clamp(.65, 1.75);
                    } else if (drag != null) {
                      layout.move(
                        drag!,
                        position + startCamera.groundDelta(size, delta),
                      );
                    } else if (!room || view != 2) {
                      yaw = (startCamera.yaw - delta.dx * .011).clamp(
                        room ? -.76 : -1.28,
                        room ? .76 : 1.28,
                      );
                      pitch = (startCamera.pitch + delta.dy * .008).clamp(
                        .1,
                        1.25,
                      );
                    }
                  }),
                  child: RepaintBoundary(
                    child: CustomPaint(
                      painter: Scene(
                        layout,
                        camera,
                        handles,
                        active,
                        clock,
                        assembly,
                        split,
                        changed,
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              top: 8,
              right: 8,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(32),
                child: BackdropFilter(
                  filter: ui.ImageFilter.blur(sigmaX: 9, sigmaY: 9),
                  child: ColoredBox(
                    color: Colors.white10,
                    child: IconTheme(
                      data: const IconThemeData(color: Colors.white, size: 18),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          if (!reduced)
                            IconButton(
                              color: Colors.white,
                              tooltip: motion
                                  ? 'Pause effects'
                                  : 'Resume effects',
                              onPressed: () => setState(() {
                                motion = !motion;
                                animate();
                              }),
                              icon: Icon(
                                motion ? Icons.pause : Icons.play_arrow,
                              ),
                            ),
                          IconButton(
                            color: Colors.white,
                            tooltip: 'Reset camera',
                            onPressed: () => setState(() => resetCamera()),
                            icon: const Icon(Icons.center_focus_strong),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
            Positioned(
              bottom: 9,
              left: 5,
              right: 5,
              child: IgnorePointer(
                child: Text(
                  room
                      ? 'Drag objects to move • Pinch to zoom'
                      : 'Drag to orbit • Pinch to zoom',
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 11, color: Colors.white70),
                ),
              ),
            ),
          ],
        ),
      );
    },
  );
  Widget tools() => Wrap(
    alignment: WrapAlignment.center,
    spacing: 6,
    children: [
      if (room)
        for (final (i, name) in ['Orbit', 'Front', 'Top'].indexed)
          ChoiceChip(
            showCheckmark: false,
            label: Text(name),
            selected: view == i,
            onSelected: (_) => setState(() => resetCamera(i)),
          )
      else ...[
        FilterChip(
          label: const Text('Explode'),
          selected: exploded,
          onSelected: (v) => setState(() {
            exploded = v;
            if (playing) {
              split.animateTo(v ? 1 : 0, curve: Curves.easeOutCubic);
            } else {
              split.value = v ? 1 : 0;
            }
          }),
        ),
        if (!reduced)
          TextButton.icon(
            onPressed: playing ? () => setState(() => replay()) : null,
            icon: const Icon(Icons.replay),
            label: const Text('Replay assembly'),
          ),
      ],
    ],
  );
  Widget lighting() => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        'RGB  /  ${lightNames[layout.rgb]}',
        style: Theme.of(context).textTheme.labelLarge,
      ),
      Row(
        children: [
          for (final (i, color) in leds.indexed)
            Expanded(
              child: Tooltip(
                message: lightNames[i],
                child: Semantics(
                  button: true,
                  selected: layout.rgb == i,
                  child: InkWell(
                    onTap: () => setState(() => layout.rgb = i),
                    child: SizedBox(
                      height: 46,
                      child: Center(
                        child: Container(
                          width: 28,
                          height: 28,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            color: color,
                            gradient: i == 0
                                ? const SweepGradient(
                                    colors: [
                                      Color(0xffb799ff),
                                      Color(0xff75fff1),
                                      Color(0xffff8acf),
                                      Color(0xffb799ff),
                                    ],
                                  )
                                : null,
                            border: Border.all(
                              width: 2,
                              color: layout.rgb == i
                                  ? Theme.of(context).colorScheme.onSurface
                                  : Colors.transparent,
                            ),
                          ),
                          child: i == layout.rgb
                              ? const Icon(Icons.check, size: 17, color: night)
                              : i == 6
                              ? const Icon(
                                  Icons.power_settings_new,
                                  size: 17,
                                  color: Colors.white,
                                )
                              : null,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    ],
  );
  Widget status() {
    final errors = room && !layout.custom ? <String>[] : layout.pc.conflicts;
    final clash = room ? layout.clash : null;
    return Semantics(
      liveRegion: true,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (errors.isEmpty && clash == null)
            Text(
              room
                  ? 'Clear layout'
                  : 'Compatible presets  ·  ${layout.pc.consumption} W / ${layout.pc.supply} W',
              style: TextStyle(
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.primary,
              ),
            ),
          if (clash != null)
            Text(
              '${equipmentLabels[clash.$1]} and ${equipmentLabels[clash.$2]} overlap.',
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          for (final error in errors)
            Text(
              error,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          if (errors.isNotEmpty)
            OutlinedButton(
              onPressed: () => setState(() {
                layout.pc = layout.pc.repair(last);
                layout.fit();
                replay();
              }),
              child: const Text('Apply compatible parts'),
            ),
        ],
      ),
    );
  }

  Widget choices() {
    final labels = room ? equipmentLabels : partLabels;
    final selected = room ? layout.models[active] : layout.pc.parts[active];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 6,
          children: [
            for (final (i, label) in labels.indexed)
              ChoiceChip(
                label: Text(label),
                selected: active == i,
                showCheckmark: false,
                onSelected: (_) => setState(() => active = i),
              ),
          ],
        ),
        if (room)
          Wrap(
            spacing: 6,
            children: [
              if (active != 4) ...[
                TextButton(
                  onPressed: () => setState(
                    () => layout.hidden[active] = !layout.hidden[active],
                  ),
                  child: Text(layout.hidden[active] ? 'Show' : 'Hide'),
                ),
                TextButton(
                  onPressed: () => setState(() {
                    layout.rotate(active);
                  }),
                  child: Text('Rotate · ${layout.turns[active] * 15}°'),
                ),
              ],
              TextButton(
                onPressed: () => setState(() => layout.arrange(true)),
                child: const Text('PC left'),
              ),
              TextButton(
                onPressed: () => setState(() => layout.arrange(false)),
                child: const Text('PC right'),
              ),
            ],
          ),
        for (int i = 0; i < 3; i++)
          option(
            room ? layout.item(active, i) : components[active][i],
            i,
            selected == i && (!room || !layout.hidden[active]),
          ),
        space,
        const Text(
          'Preset prices and dimensions are estimates. Verify specifications with the seller before ordering.',
          style: TextStyle(fontSize: 12),
        ),
        space,
      ],
    );
  }

  Widget option(Preset preset, int index, bool selected) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Material(
        color: selected ? colors.primaryContainer : colors.surfaceContainerLow,
        borderRadius: BorderRadius.circular(18),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: () => choose(index),
          child: Semantics(
            selected: selected,
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: 12,
                    children: [
                      Text(
                        preset.name,
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      Text(khr(preset.price)),
                    ],
                  ),
                  Text(
                    preset.description,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final controls = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [tools(), lighting(), status(), space, choices()],
    );
    return Scaffold(
      appBar: AppBar(
        title: const Text('3D Studio'),
        actions: [
          IconButton(
            tooltip: 'Load saved design',
            onPressed: () => persist(false),
            icon: const Icon(Icons.folder_open_outlined),
          ),
          IconButton(
            tooltip: 'Save design',
            onPressed: () => persist(true),
            icon: const Icon(Icons.save_outlined),
          ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Estimated total',
                      style: TextStyle(fontSize: 12),
                    ),
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        khr(layout.total(room)),
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              FilledButton(
                onPressed: () => panel(
                  context,
                  Offers(widget.store, layout.plan(room).toList()),
                ),
                child: Text(
                  widget.store.preview ? 'Check samples' : 'Check store',
                ),
              ),
            ],
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14),
          child: Column(
            children: [
              SegmentedButton<bool>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: false, label: Text('PC builder')),
                  ButtonSegment(value: true, label: Text('Setup designer')),
                ],
                selected: {room},
                onSelectionChanged: (s) => switchMode(s.first),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: LayoutBuilder(
                  builder: (context, b) {
                    if (b.maxWidth > 660)
                      return Row(
                        children: [
                          Expanded(child: scene()),
                          const SizedBox(width: 16),
                          Expanded(
                            child: SingleChildScrollView(child: controls),
                          ),
                        ],
                      );
                    if (b.maxHeight < 390)
                      return ListView(
                        children: [
                          SizedBox(height: 255, child: scene()),
                          controls,
                        ],
                      );
                    return Column(
                      children: [
                        SizedBox(
                          height: math.min(b.maxHeight * .48, 355.0),
                          child: scene(),
                        ),
                        Expanded(child: SingleChildScrollView(child: controls)),
                      ],
                    );
                  },
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class Offers extends StatelessWidget {
  final Store store;
  final List<Entry> plan;
  const Offers(this.store, this.plan, {super.key});
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      heading(
        context,
        store.preview ? 'Sample products' : 'Store availability',
      ),
      if (store.preview)
        const Text('These examples are saved on your device.')
      else
        const Text(
          'Current in-stock matches by name and category. Check specifications before ordering.',
        ),
      for (final item in plan) ...[
        const Divider(),
        Text(
          item.model.name,
          style: const TextStyle(fontWeight: FontWeight.bold),
        ),
        Query(
          store,
          Uri(
            path: 'catalog',
            queryParameters: {
              'search': item.model.name,
              'category': item.category,
              'inStock': 'true',
              'sort': 'price_asc',
              'limit': '48',
            },
          ).toString(),
          (rows) {
            final listing = rows
                .where(
                  (row) =>
                      row['category'] == item.category &&
                      units(row['available']) > 0 &&
                      row['name'].toString().trim().toLowerCase() ==
                          item.model.name.toLowerCase(),
                )
                .firstOrNull;
            if (listing == null) return const Text('No exact match found');
            return TextButton(
              onPressed: () => panel(context, Product(store, listing)),
              child: Text(
                "${listing['seller']} · ${khr(listing['price_khr'])}",
              ),
            );
          },
        ),
      ],
    ],
  );
}
