import 'dart:convert';

import 'package:bytebay/app/store.dart';
import 'package:bytebay/features/cart/shopping.dart';
import 'package:bytebay/features/pc_builder/build.dart';
import 'package:bytebay/features/setup_designer/layout.dart';
import 'package:bytebay/features/studio/scene.dart';
import 'package:bytebay/features/studio/studio.dart';
import 'package:bytebay/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

import 'app_test.dart' as fixtures;

void main() {
  test(
    'compatibility covers socket, cooling, board, GPU, power and memory',
    () {
      final stock = Build();
      expect(stock.total, 5930000);
      expect(stock.consumption, 435);
      expect(stock.conflicts, isEmpty);
      final bad = Build([2, 0, 2, 2, 2, 0, 2, 1]);
      expect(bad.conflicts, hasLength(6));
      final repaired = bad.repair(6);
      expect(repaired.parts[6], 2);
      expect(repaired.conflicts, isEmpty);
      expect(
        stock.select(2, 1).select(3, 1).conflicts.single,
        contains('cooler'),
      );
    },
  );

  test('room bounds, overlap and prices use each visible item once', () {
    final layout = Layout();
    expect(layout.clash, isNull);
    expect(layout.plan(true).length, 12);
    expect(layout.total(true), 5930000 + 1140000 + 420000 + 48000 + 749000);
    layout.hidden[0] = true;
    expect(layout.plan(true).length, 4);
    layout.move(3, layout.positions[2]);
    expect(layout.clash, (2, 3));
    layout.turns[3] = 3;
    layout.move(3, const Offset(500, 500));
    expect(layout.positions[3].dx, lessThan(73));
    expect(layout.clash, isNull);
    layout.arrange(true);
    expect(layout.positions[0].dx, isNegative);
    layout.hidden[0] = false;
    layout.models[0] = 1;
    expect(layout.plan(true).length, 5);
  });

  test('ultrawide fits after rotating, changing desk or loading a draft', () {
    final layout = Layout();
    layout.models[1] = 2;
    layout.turns[1] = 3;
    layout.models[4] = 2;
    final saved = layout.encode();
    layout.fit();
    expect(layout.turns[1], 2);
    expect(Layout.decode(saved)!.turns[1], 2);
    layout.rotate(1);
    expect(layout.turns[1], -2);
    for (int desk = 0; desk < 3; desk++) {
      layout.models[4] = desk;
      for (int i = 0; i < 8; i++) {
        layout.rotate(1);
        expect(layout.fitsDepth(1), isTrue);
      }
    }
  });

  test('screen dragging converts back to desk coordinates', () {
    const camera = Camera(-.38, .29, 1.27, true);
    const size = Size(380, 320);
    final delta =
        camera.project(size, 30, 74, -12) - camera.project(size, 10, 74, 14);
    expect(
      (camera.groundDelta(size, delta) - const Offset(20, -26)).distance,
      lessThan(.00001),
    );
  });

  test(
    'saved designs validate choices, finite positions and mandatory desk',
    () {
      final layout = Layout()..rgb = 3;
      final raw = layout.encode();
      expect(Layout.decode(raw)!.encode(), raw);
      expect(Layout.decode('invalid'), isNull);
      for (final entry in [
        {'rgb': -1},
        {
          'pc': [1, 2, 55],
        },
        {'positions': List.filled(5, null)},
        {'hidden': List.filled(5, true)},
        {
          'turns': [0, 0, 0, 0, 3],
        },
      ]) {
        expect(
          Layout.decode(jsonEncode({...jsonDecode(raw) as Map, ...entry})),
          isNull,
        );
      }
    },
  );

  test(
    'decrement reaches a valid quantity after stock drops by several units',
    () async {
      final item = {...fixtures.product, 'available': '2', 'quantity': 7};
      final api = fixtures.Fixtures()..qty = 7;
      final store = Store(api);
      await store.login('user@example.test', 'test');
      await store.change(item, quantity: lowerQuantity(item));
      expect(api.calls.last.$3, {'quantity': 2, 'previous': 7});
      expect(lowerQuantity({...item, 'active': false}), 0);
      expect(lowerQuantity({...item, 'available': '0'}), 0);
    },
  );

  testWidgets(
    'phone builder saves, repairs, switches to a room and checks live offers',
    (tester) async {
      tester.view.physicalSize = const Size(360, 780);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      SharedPreferencesAsyncPlatform.instance =
          InMemorySharedPreferencesAsync.empty();
      final api = fixtures.Fixtures();
      await tester.pumpWidget(ByteBay(Store(api)));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Open 3D Studio'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      await tester.tap(find.byTooltip('Pause effects'));
      await tester.pumpAndSettle();
      Future<void> tap(Finder f) async {
        await tester.ensureVisible(f);
        await tester.pumpAndSettle();
        await tester.tap(f);
        await tester.pumpAndSettle();
      }

      await tap(find.text('Mini Flux'));
      await tap(find.text('Apply compatible parts'));
      expect(find.textContaining('Compatible presets'), findsOneWidget);
      await tap(find.byTooltip('Mint'));
      await tap(find.byTooltip('Save design'));
      await tap(find.byTooltip('Sunset'));
      await tap(find.byTooltip('Load saved design'));
      expect(find.textContaining('RGB  /  Mint'), findsOneWidget);
      await tap(find.text('Setup designer'));
      await tap(find.text('Top'));
      final scene = find.byKey(const ValueKey('scene'));
      final layout = tester.widget<Studio>(find.byType(Studio));
      final painter =
          tester
                  .widget<CustomPaint>(
                    find
                        .descendant(
                          of: scene,
                          matching: find.byType(CustomPaint),
                        )
                        .last,
                  )
                  .painter!
              as Scene;
      final start = painter.layout.positions[0];
      final point =
          tester.getTopLeft(scene) +
          painter.camera.project(tester.getSize(scene), start.dx, 74, start.dy);
      expect(painter.handles.pick(point - tester.getTopLeft(scene)), 0);
      final gesture = await tester.startGesture(point);
      await gesture.moveBy(const Offset(0, 10));
      await gesture.moveBy(const Offset(0, 25));
      await tester.pump(const Duration(milliseconds: 16));
      await gesture.moveBy(const Offset(0, 3));
      await gesture.up();
      await tester.pumpAndSettle();
      expect(painter.layout.positions[0], isNot(start));
      expect(layout.store.signedIn, isFalse);
      await tap(find.text('Check store'));
      expect(find.text('Store availability'), findsOneWidget);
      expect(
        api.calls.where((r) => r.$1.contains('inStock=true')),
        hasLength(12),
      );
      expect(tester.takeException(), isNull);
    },
  );
}
