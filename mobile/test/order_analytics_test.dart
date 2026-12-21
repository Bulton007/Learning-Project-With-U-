import 'package:bytebay/features/dashboard/order_analytics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  final rows = [
    {
      'status': 'Partially delivered',
      'total_khr': '400000',
      'created_at': '2026-12-02T00:00:00Z',
      'filtered_count': 30,
    },
    {
      'status': 'Partially returned',
      'total_khr': '300000',
      'created_at': '2026-11-30T23:59:00Z',
      'filtered_count': 30,
    },
    {
      'status': 'Delivered',
      'total_khr': '500000',
      'created_at': '2026-11-01T00:00:00Z',
      'filtered_count': 30,
    },
  ];
  test('recent order analytics count returns and values exactly once', () {
    final summary = summarizeOrders(rows);
    expect(summary.segments.map((s) => s.count), [1, 1, 0, 1]);
    expect(summary.value, BigInt.from(1200000));
    expect(summary.months.map((month) => month.month), [
      'Nov 2026',
      'Dec 2026',
    ]);
    expect(summary.months.first.amount, BigInt.from(800000));
    expect(summarizeOrders(List.filled(30, rows.first)).count, 25);
    expect(summarizeOrders([]).value, BigInt.zero);
  });
  testWidgets('phone user can expand real order graphs', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: ListView(children: [OrderAnalytics(rows)])),
      ),
    );
    expect(find.text('Latest 3 of 30 orders'), findsOneWidget);
    await tester.tap(find.text('Order analytics'));
    await tester.pumpAndSettle();
    expect(find.text('Order status'), findsOneWidget);
    expect(find.text('Order value by month'), findsOneWidget);
    expect(find.text('1,200,000 KHR'), findsOneWidget);
    expect(find.text('800,000 KHR'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
