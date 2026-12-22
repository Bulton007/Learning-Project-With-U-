import 'package:bytebay/app/store.dart';
import 'package:bytebay/core/network/api.dart';
import 'package:bytebay/features/orders/item_returns.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'app_test.dart' as fixtures;

class Returns extends fixtures.Fixtures {
  int writes = 0;
  @override
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    if (path != 'orders/order/returns')
      return super.request(path, method: method, body: body, token: token);
    expect(token, 'test-only');
    if (method == 'POST') {
      expect(body, {
        'lineId': 'line',
        'quantity': 2,
        'reason': 'Wrong size',
        'revision': 0,
      });
      writes++;
      return <String, dynamic>{'applied': 1};
    }
    return [
      <String, dynamic>{
        'line_id': 'line',
        'description': 'Case',
        'seller': 'Shop',
        'sku': 'CASE-1',
        'unit_price_khr': '12000',
        'eligible': writes == 0 ? 2 : 0,
        'revision': writes,
        'claims': [
          if (writes > 0)
            {
              'state': 'requested',
              'quantity': 2,
              'amount_khr': '24000',
              'reason': 'Wrong size',
            },
        ],
      },
    ];
  }
}

void main() {
  testWidgets(
    'return checks available quantity, shows exact estimate and reloads claims',
    (tester) async {
      tester.view.physicalSize = const Size(320, 660);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final api = Returns();
      final store = Store(api);
      await store.login('x@example.test', 'test');
      await tester.pumpWidget(
        MaterialApp(home: Scaffold(body: ItemReturns(store, 'orders/order'))),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Return item'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).first, '3');
      await tester.enterText(find.byType(TextField).last, ' Wrong size ');
      await tester.pumpAndSettle();
      expect(find.text('Check the quantity'), findsOneWidget);
      expect(
        tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
        isNull,
      );
      await tester.enterText(find.byType(TextField).first, '2');
      await tester.pumpAndSettle();
      expect(find.textContaining(khr(24000)), findsOneWidget);
      await tester.ensureVisible(find.text('Submit return'));
      await tester.tap(find.text('Submit return'));
      await tester.pumpAndSettle();
      expect(find.text('Awaiting seller review'), findsOneWidget);
      expect(find.text('Return item'), findsNothing);
      expect(api.writes, 1);
      expect(tester.takeException(), isNull);
    },
  );
}
