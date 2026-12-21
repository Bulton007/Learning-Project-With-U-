import 'package:bytebay/app/setup.dart';
import 'package:bytebay/core/network/api.dart';
import 'package:bytebay/core/network/preview.dart';
import 'package:bytebay/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences_platform_interface/in_memory_shared_preferences_async.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_async_platform_interface.dart';

void main() {
  setUp(() {
    SharedPreferencesAsyncPlatform.instance =
        InMemorySharedPreferencesAsync.empty();
  });
  test('offline samples support sorting, filters and product details without writes', () async {
    final api = PreviewCatalog();
    final all = await api.request('catalog');
    expect(all.length, 12);
    expect(all.every((i) => i['offlinePreview'] == true), isTrue);
    final rows = await api.request(
      'catalog?category=laptop&inStock=true&sort=price_asc',
    );
    expect(rows.single['name'], 'NovaBook 16');
    final first = (await api.request('catalog?sort=price_asc&limit=1')).single;
    expect(first['name'], 'Arc Mouse');
    expect(
      (await api.request('catalog/${first['sku_id']}')).single['name'],
      first['name'],
    );
    expect((await api.request('catalog?search=ORBIT')).length, 2);
    await expectLater(
      api.request('checkout', method: 'POST'),
      throwsA(isA<ApiError>()),
    );
    await expectLater(api.request('auth/me'), throwsA(isA<ApiError>()));
  });
  testWidgets(
    'a phone can open offline products, enter the studio and switch back to setup',
    (tester) async {
      tester.view.physicalSize = const Size(360, 760);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(const Launch());
      await tester.pumpAndSettle();
      await tester.tap(find.text('Explore offline'));
      await tester.pumpAndSettle();
      expect(find.text('Offline preview'), findsOneWidget);
      expect(find.text('Cart'), findsNothing);
      expect(find.byTooltip('Sign in'), findsNothing);
      await tester.enterText(find.byType(TextField), 'KB-75');
      await tester.testTextInput.receiveAction(TextInputAction.search);
      await tester.pumpAndSettle();
      await tester.tap(find.text('Orbit 75'));
      await tester.pumpAndSettle();
      expect(find.textContaining('Sample price'), findsOneWidget);
      expect(find.text('Sign in to shop'), findsNothing);
      await tester.tap(find.byTooltip('Close'));
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Open 3D Studio'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      await tester.tap(find.byTooltip('Pause effects'));
      await tester.pumpAndSettle();
      await tester.pageBack();
      await tester.pumpAndSettle();
      await tester.tap(find.text('Store setup'));
      await tester.pumpAndSettle();
      expect(find.text('Connect to store'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
  testWidgets(
    'validate HTTPS, recover from failed connection and remember only a connected origin',
    (tester) async {
      final attempts = <Uri>[];
      Transport? connected;
      Future<void> open() async {
        await tester.pumpWidget(
          MaterialApp(
            home: StoreSetup(
              (value) => connected = value,
              key: UniqueKey(),
              connect: (url) async {
                attempts.add(url);
                if (url.host == 'down.test') throw const ApiError(503);
                return PreviewCatalog();
              },
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      Future<void> enter(String value) async {
        await tester.enterText(find.byType(TextField), value);
        await tester.ensureVisible(find.text('Connect to store'));
        await tester.tap(find.text('Connect to store'));
        await tester.pumpAndSettle();
      }

      await open();
      for (final url in [
        'http://localhost',
        'https://key@shop.test',
        'https://shop.test/?token=abc',
        'https://shop.test/api/v1',
      ]) {
        await enter(url);
        expect(attempts, isEmpty);
      }
      await enter('https://down.test');
      expect(connected, isNull);
      expect(find.textContaining('Couldn’t load'), findsOneWidget);
      await open();
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller!.text,
        isEmpty,
      );
      await enter('https://bytebay.test:443/');
      expect(connected, isNotNull);
      expect(attempts.last.toString(), 'https://bytebay.test/api/v1/');
      await open();
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller!.text,
        'https://bytebay.test',
      );
    },
  );
}
