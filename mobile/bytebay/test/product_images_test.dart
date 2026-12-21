import 'package:bytebay/app/ui.dart';
import 'package:bytebay/core/network/product_images.dart';
import 'package:bytebay/features/catalog/keyboard_hero.dart';
import 'package:bytebay/features/catalog/keyboard_painter.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

const imageUrl = 'https://thumb.wikimedia.org/example.jpg';
const payload = {
  'query': {
    'pages': [
      {
        'imageinfo': [
          {'thumburl': '$imageUrl?tracking=1'},
        ],
      },
    ],
  },
};

void main() {
  test('choose common product types and explicit category previews', () {
    expect(
      imageKind({'category': 'accessory', 'name': 'Orbit 75'}),
      'keyboard',
    );
    expect(imageKind({'category': 'accessory', 'name': 'Arc Mouse'}), 'mouse');
    expect(
      imageKind({'category': 'accessory', 'name': 'Gaming mouse pad'}),
      'accessory',
    );
    expect(imageKind({'category': 'accessory', 'name': 'USB-C Hub'}), 'hub');
    expect(
      imageKind({'category': 'component', 'name': 'Aurora RTX 5070'}),
      'gpu',
    );
    expect(
      imageKind({'category': 'component', 'name': 'Core DDR5 kit'}),
      'ram',
    );
    expect(imageKind({'category': 'component', 'name': 'Ryzen 7 7700'}), 'cpu');
    expect(
      imageKind({'category': 'component', 'name': 'NVMe SSD 1 TB'}),
      'storage',
    );
    expect(
      imageKind({'category': 'furniture', 'name': 'Gaming chair'}),
      'chair',
    );
    expect(commonsUrl('keyboard'), isNull);
    expect(commonsUrl('hub')!.queryParameters['iiurlwidth'], '500');
    expect(
      fallbackFile({'category': 'accessory', 'name': 'Orbit Noir'}),
      'orbit-carbon.webp',
    );
    expect(
      fallbackFile({'category': 'accessory', 'name': 'Orbit 75 Peach cream'}),
      'orbit-peach.webp',
    );
  });

  test('accept only safe HTTPS image sources', () {
    expect(httpsImage('http://example.test/product.jpg'), isNull);
    expect(httpsImage('https://user:pass@example.test/x.jpg'), isNull);
    expect(commonsImage(payload).toString(), imageUrl);
    expect(
      commonsImage({
        'query': {
          'pages': [
            {
              'imageinfo': [
                {
                  'thumburl': 'https://commons.wikimedia.org/wiki/Special:FilePath/ComputerMouseCloseup.jpg?width=500',
                },
              ],
            },
          ],
        },
      }, 'mouse'),
      commonsFilePath('mouse'),
    );
    expect(
      commonsImage({
        'query': {'pages': []},
      }),
      isNull,
    );
    expect(
      commonsImage({
        'query': {
          'pages': [
            {
              'imageinfo': [
                {'thumburl': 'https://unknown.test/x.jpg'},
              ],
            },
          ],
        },
      }),
      isNull,
    );
    expect(
      commonsUrl('mouse')!.queryParameters['titles'],
      'File:ComputerMouseCloseup.jpg',
    );
  });

  test(
    'deduplicate lookups and retry transient failures after cooldown',
    () async {
      var calls = 0;
      var clock = DateTime.utc(2026, 1, 1);
      var fail = false;
      final images = ProductImages(
        now: () => clock,
        request: (uri) async {
          calls++;
          expect(uri.host, 'commons.wikimedia.org');
          return fail ? null : payload;
        },
      );
      final first = images.resolve('mouse');
      expect(identical(images.resolve('mouse'), first), isTrue);
      expect((await first).toString(), imageUrl);
      expect(await images.resolve('mouse'), Uri.parse(imageUrl));
      expect(calls, 1);
      fail = true;
      expect(await images.resolve('laptop'), isNull);
      expect(await images.resolve('laptop'), isNull);
      expect(calls, 2);
      clock = clock.add(const Duration(seconds: 121));
      fail = false;
      expect(await images.resolve('laptop'), Uri.parse(imageUrl));
      expect(calls, 3);
    },
  );
  testWidgets('restore original keyboard colors and keep Studio navigation', (
    tester,
  ) async {
    var opened = false;
    await tester.pumpWidget(
      MaterialApp(home: Scaffold(body: KeyboardHero(() => opened = true))),
    );
    await tester.pumpAndSettle();
    expect(find.text('Orbit 75 · Lilac frost'), findsOneWidget);
    await tester.tap(find.byTooltip('Carbon lime'));
    await tester.pumpAndSettle();
    expect(find.text('Orbit 75 · Carbon lime'), findsOneWidget);
    await tester.tap(find.byTooltip('Peach cream'));
    await tester.pumpAndSettle();
    expect(find.text('Orbit 75 · Peach cream'), findsOneWidget);
    OrbitKeyboardPainter pose() =>
        tester
                .widget<CustomPaint>(
                  find.byWidgetPredicate(
                    (widget) =>
                        widget is CustomPaint &&
                        widget.painter is OrbitKeyboardPainter,
                  ),
                )
                .painter!
            as OrbitKeyboardPainter;
    expect(pose().theme, 2);
    await tester.tap(find.text('Lift keys'));
    await tester.pumpAndSettle();
    expect(pose().lift, 1);
    final initialYaw = pose().yaw;
    await tester.drag(
      find.byKey(const ValueKey('orbit-keyboard')),
      const Offset(80, 20),
    );
    await tester.pumpAndSettle();
    expect(pose().yaw, isNot(initialYaw));
    await tester.tap(find.text('Reset'));
    await tester.pumpAndSettle();
    expect(pose().yaw, initialYaw);
    await tester.tap(find.text('Assemble'));
    await tester.pumpAndSettle();
    expect(pose().lift, 0);
    await tester.tap(find.text('3D Studio'));
    expect(opened, isTrue);
  });

  testWidgets('keyboard listing renders the matching labeled offline preview', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SizedBox(
            width: 240,
            height: 160,
            child: ProductImage({
              'category': 'accessory',
              'name': 'Orbit Noir',
            }),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Reference image'), findsOneWidget);
    final image = tester.widget<Image>(find.byType(Image));
    expect(
      (image.image as AssetImage).assetName,
      'assets/catalog/orbit-carbon.webp',
    );
  });
}
