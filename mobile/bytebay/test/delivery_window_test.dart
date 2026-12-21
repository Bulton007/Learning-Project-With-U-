import 'package:bytebay/app/store.dart';
import 'package:bytebay/core/network/api.dart';
import 'package:bytebay/features/orders/orders.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'app_test.dart' as fixtures;

class Deliveries extends fixtures.Fixtures {
  int writes = 0;
  @override
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    if (path == 'orders/order/shipments/a/window') {
      expect(token, 'test-only');
      expect(method, 'POST');
      expect(body, {'day': '2027-01-01', 'slot': 'evening', 'version': writes});
      writes++;
      if (writes == 1) throw const ApiError(409);
      return <String, dynamic>{'applied': 1};
    }
    final result = await super.request(
      path,
      method: method,
      body: body,
      token: token,
    );
    if (path == 'orders/order/delivery') {
      result.first['shipments'] = [
        <String, dynamic>{
          'seller': 'Store A',
          'seller_id': 'a',
          'stage': 'Accepted',
          'schedule_version': writes,
          'first_day': '2027-01-01',
          'last_day': '2027-01-30',
          if (writes == 2) ...{
            'requested_day': '2027-01-01',
            'requested_slot': 'evening',
          },
        },
        <String, dynamic>{
          'seller': 'Store B',
          'seller_id': 'b',
          'stage': 'Shipped',
          'tracking': 'TRK9',
          'confirmed_day': '2026-12-31',
          'confirmed_slot': 'morning',
        },
      ];
    }
    return result;
  }
}

void main() {
  testWidgets(
    'split shipments keep the confirmed date and reload a stale request',
    (tester) async {
      tester.view.physicalSize = const Size(320, 660);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final api = Deliveries();
      final store = Store(api);
      await store.login('x@example.test', 'test');
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: OrderDetails(store, const {
                'order_id': 'order',
                'reference': 'BB-1',
                'total_khr': '333000',
              }),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      Future<void> tap(String text) async {
        final target = find.textContaining(text);
        await tester.ensureVisible(target);
        await tester.pumpAndSettle();
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      for (int i = 0; i < 2; i++) {
        expect(find.text('Request delivery time'), findsOneWidget);
        await tap('Request delivery time');
        await tap('Evening');
        await tap('Send time request');
        if (i == 0) await tap('Reload delivery');
      }
      expect(find.textContaining('Requested ·'), findsOneWidget);
      expect(find.textContaining('Confirmed ·'), findsOneWidget);
      expect(find.textContaining('TRK9'), findsOneWidget);
      expect(api.writes, 2);
      expect(tester.takeException(), isNull);
    },
  );
}
