import 'package:bytebay/app/store.dart';
import 'package:bytebay/core/network/api.dart';
import 'package:bytebay/features/checkout/checkout.dart';
import 'package:bytebay/features/payments/payments.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'app_test.dart' as fixtures;

class BankStore extends fixtures.Fixtures {
  int checks = 0;
  @override
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    if (path.startsWith('payments')) {
      expect(token, 'test-only');
      final row = <String, dynamic>{
        'order_id': 'order',
        'reference': 'BB-77',
        'amount_khr': '333000',
        'provider': 'sit',
        'method': 'khqr',
        'transaction_id': 'reference',
        'created_at': '2026-01-01T12:00:00Z',
        'expires_at': DateTime.now()
            .toUtc()
            .add(const Duration(minutes: 5))
            .toIso8601String(),
      };
      if (path.startsWith('payments?'))
        return [
          {...row, 'status': 'paid'},
        ];
      expect(path, 'payments/order/verify');
      expect(method, 'POST');
      expect(body, isEmpty);
      checks++;
      if (checks == 2) throw const ApiError(503);
      return {
        ...row,
        'status': checks > 2 ? 'paid' : 'pending',
        if (checks == 1) 'image': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      };
    }
    final response = await super.request(
      path,
      method: method,
      body: body,
      token: token,
    );
    if (path == 'checkout/quote')
      return <String, dynamic>{...response as RowData, 'khqr': 'sit'};
    if (path == 'checkout') {
      expect(body!['method'], 'khqr');
      expect(body.containsKey('amount'), isFalse);
      return <String, dynamic>{...response as RowData, 'method': 'khqr'};
    }
    return response;
  }
}

void main() {
  testWidgets(
    'choose KHQR, resume from bank, retry and open verified history on a small phone',
    (tester) async {
      tester.view.physicalSize = const Size(360, 740);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final api = BankStore()..qty = 1;
      final store = Store(api);
      await store.login('x@example.test', 'test');
      Future<void> show(Widget child) async {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(
              body: SingleChildScrollView(
                padding: const EdgeInsets.all(32),
                child: child,
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
      }

      Future<void> tap(String name) async {
        final target = find.text(name).last;
        await tester.ensureVisible(target);
        await tester.pumpAndSettle();
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      await show(Checkout(store));
      for (final (i, value) in [
        'Sam',
        '012345678',
        'Street 1',
        'Phnom Penh',
      ].indexed) {
        await tester.enterText(find.byType(TextFormField).at(i), value);
      }
      await tap('Review order');
      await tap('Bakong KHQR · Test only');
      await tap('Place order and show QR');
      expect(find.byType(Image), findsOneWidget);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      await tester.pump(const Duration(seconds: 11));
      expect(api.checks, 1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(find.textContaining('Check unavailable'), findsOneWidget);
      await tap('Verify payment');
      expect(find.text('Payment verified'), findsOneWidget);
      expect(find.byType(Image), findsNothing);
      await show(Payments(store));
      await tap('333,000 KHR');
      expect(find.text('Payment verified'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );
}
