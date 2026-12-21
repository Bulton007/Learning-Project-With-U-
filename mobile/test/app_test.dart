import 'dart:async';

import 'package:bytebay/app/store.dart';
import 'package:bytebay/core/network/api.dart';
import 'package:bytebay/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

const product = <String, dynamic>{
  'sku_id': 'id',
  'sku': 'GPU-01',
  'name': 'Nova GPU',
  'brand': 'Nova',
  'seller': 'Byte Works',
  'available': '4',
  'category': 'component',
  'price_khr': '325000',
  'active': true,
  'total': 1,
  'specs': {'Memory': '12 GB'},
};

class Fixtures implements Transport {
  final calls = <(String, String, RowData?)>[];
  int qty = 0;
  bool expire = false, failOnce = false, conflict = false;
  Completer<List<RowData>>? pending;
  List<RowData> get lines => qty == 0
      ? []
      : [
          {...product, 'quantity': qty, 'line_khr': '${qty * 325000}'},
        ];
  @override
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    calls.add((path, method, body));
    if (path.startsWith('catalog')) {
      expect(token, isNull);
      return [product];
    }
    if (path == 'auth/register') return null;
    if (path == 'auth/login') return {'accessToken': 'test-only'};
    expect(token, 'test-only');
    if (expire) throw const ApiError(401);
    if (path == 'auth/me')
      return {'displayName': 'Test', 'email': 'test@example.test'};
    if (path == 'auth/logout') return null;
    if (path == 'cart') return pending?.future ?? lines;
    if (path == 'wishlist') return <RowData>[];
    if (path == 'wishlist/id') return method == 'PUT' ? [product] : <RowData>[];
    if (path.startsWith('cart/id')) {
      if (conflict) throw const ApiError(409);
      qty = body?['quantity'] ?? 0;
      return lines;
    }
    if (path == 'checkout/quote')
      return {
        'quote_id': 'quote',
        'items': lines,
        'subtotal_khr': '325000',
        'total_khr': '333000',
        'delivery_khr': '8000',
      };
    if (path == 'checkout') {
      if (failOnce) {
        failOnce = false;
        throw const ApiError(0);
      }
      qty = 0;
      return {
        'order_id': 'order',
        'reference': 'BB-77',
        'total_khr': '333000',
        'payment_status': 'pending',
      };
    }
    if (path.startsWith('orders?'))
      return [
        <String, dynamic>{
          'order_id': 'order',
          'reference': 'BB-77',
          'total_khr': '333000',
          'status': 'Confirmed',
        },
      ];
    if (path == 'orders/order/delivery')
      return [
        <String, dynamic>{
          'recipient': 'Sam',
          'phone': '012345678',
          'address': 'Street 1',
          'city': 'Phnom Penh',
          'payment_status': 'pending',
          'can_cancel': true,
        },
      ];
    if (path == 'orders/order/cancel')
      return [
        {'payment_status': 'voided'},
      ];
    throw StateError(path);
  }
}

void main() {
  test('HTTP allowed only for local debug, KHR is lossless', () {
    expect(gateway('', debug: true, android: true).host, '10.0.2.2');
    expect(gateway('', debug: true, android: false).host, '127.0.0.1');
    expect(
      () => gateway('http://store.test', debug: true, android: true),
      throwsArgumentError,
    );
    expect(
      () => gateway('http://127.0.0.1', debug: false, android: true),
      throwsArgumentError,
    );
    expect(
      gateway('https://store.test', debug: false, android: false).path,
      '/api/v1/',
    );
    expect(khr('2308000'), '2,308,000 KHR');
  });
  test('register, save, compare quantities, handle conflicts and expire the session', () async {
    final api = Fixtures(), store = Store(api);
    await store.login('a@b.test', 'some long test password', name: 'Test');
    expect(api.calls.first.$1, 'auth/register');
    await store.change(product);
    expect(store.isSaved(product), isTrue);
    await store.change(product, quantity: 2);
    expect(api.calls.last.$3, {'quantity': 2, 'previous': 0});
    await store.change(product, quantity: 0);
    expect(api.calls.last.$1, 'cart/id?previous=2');
    api.conflict = true;
    await expectLater(
      store.change(product, quantity: 1),
      throwsA(isA<ApiError>()),
    );
    expect(store.listsReady, isFalse);
    api.expire = true;
    await expectLater(store.refresh(), throwsA(isA<ApiError>()));
    expect(store.signedIn, isFalse);
    expect(store.saved, isEmpty);
  });
  test('older list responses cannot replace a newer edit', () async {
    final api = Fixtures(), store = Store(api);
    await store.login('a@b.test', 'test password');
    api.pending = Completer();
    final old = store.refresh();
    await store.change(product, quantity: 3);
    api.pending!.complete([]);
    await old;
    expect(store.count, 3);
    await store.logout();
    expect(store.count, 0);
  });
  testWidgets(
    'phone shopper checks stock, signs in, orders, retries and cancels',
    (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final api = Fixtures()..failOnce = true;
      await tester.pumpWidget(ByteBay(Store(api)));
      await tester.pumpAndSettle();
      Future<void> tap(String label) async {
        final target = find.text(label).last;
        await tester.ensureVisible(target);
        await tester.tap(target);
        await tester.pumpAndSettle();
      }

      await tester.tap(find.byTooltip('Change theme'));
      await tester.pumpAndSettle();
      await tap('In stock');
      expect(api.calls.last.$1, contains('inStock=true'));
      await tap('Nova GPU');
      expect(find.text('Memory · 12 GB'), findsOneWidget);
      await tap('Sign in to shop');
      await tester.enterText(
        find.byKey(const ValueKey('email')),
        'test@example.test',
      );
      await tester.enterText(
        find.byKey(const ValueKey('password')),
        'example password',
      );
      await tap('Continue');
      await tap('Save to wishlist');
      await tap('Add to cart');
      await tap('Cart');
      await tap('Checkout');
      final form = find.byType(TextFormField);
      for (final (i, value) in [
        'Sam',
        '012345678',
        'Street 1',
        'Phnom Penh',
      ].indexed) {
        await tester.enterText(form.at(i), value);
      }
      await tap('Review order');
      expect(find.text('333,000 KHR'), findsOneWidget);
      await tap('Place order');
      await tap('Retry same order');
      final orders = api.calls.where((c) => c.$1 == 'checkout').toList();
      expect(orders.length, 2);
      expect(orders.first.$3, orders.last.$3);
      expect(
        orders.first.$3!.keys,
        unorderedEquals([
          'quoteId',
          'recipient',
          'phone',
          'city',
          'address',
          'method',
        ]),
      );
      await tap('Done');
      await tap('Orders');
      await tap('BB-77');
      await tap('Cancel order');
      await tap('Confirm cancellation');
      expect(
        api.calls.any((c) => c.$1 == 'orders/order/cancel' && c.$2 == 'POST'),
        isTrue,
      );
    },
  );
}
