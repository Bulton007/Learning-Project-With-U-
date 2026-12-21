import 'package:bytebay/app/store.dart';
import 'package:bytebay/core/network/api.dart';
import 'package:bytebay/features/orders/orders.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'app_test.dart' as fixtures;

class Activity extends fixtures.Fixtures {
  bool read = false;
  @override
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    if (path.startsWith('insights?')) {
      expect(token, 'test-only');
      final days = int.parse(Uri.parse(path).queryParameters['days']!);
      return List.generate(
        days,
        (i) => <String, dynamic>{
          'day_key': '2026-11-${(i + 1).toString().padLeft(2, "0")}',
          'paid_khr': '12000',
          'paid': 1,
          'pending': 0,
          'closed': 0,
        },
      );
    }
    if (path.startsWith('notifications')) {
      expect(token, 'test-only');
      if (method == 'POST') {
        expect(body, {
          'ids': ['order-1'],
        });
        read = true;
        return {'acknowledged': 1};
      }
      if (read && path.contains('unread=true')) return [];
      return [
        <String, dynamic>{
          'notice_key': 'order-1',
          'kind': 'paid',
          'reference': 'BB-1',
          'unread': !read,
        },
      ];
    }
    return super.request(path, method: method, body: body, token: token);
  }
}

void main() {
  testWidgets('dashboard totals and unread updates in the mobile order panel', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = Activity();
    final store = Store(api);
    await store.login('x@example.test', 'test');
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: Orders(store))));
    await tester.pumpAndSettle();
    Future<void> tap(Finder target) async {
      await tester.ensureVisible(target);
      await tester.tap(target);
      await tester.pumpAndSettle();
    }

    await tap(find.text('My dashboard'));
    expect(find.text('84,000 KHR'), findsOneWidget);
    await tap(find.text('30 days'));
    expect(find.text('360,000 KHR'), findsOneWidget);
    await tap(find.byTooltip('Close'));
    await tap(find.byTooltip('Notifications'));
    await tap(find.text('Unread only'));
    await tap(find.text('Mark page as read'));
    expect(find.text('No notifications here.'), findsOneWidget);
    expect(api.read, isTrue);
    expect(tester.takeException(), isNull);
  });
}
