import 'package:bytebay/app/store.dart';
import 'package:bytebay/core/network/api.dart';
import 'package:bytebay/features/account/login.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'app_test.dart' as fixtures;

class Security extends fixtures.Fixtures {
  bool verified = false;
  bool changed = false;
  @override
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    if (path == 'auth/forgot' || path == 'auth/reset') {
      expect(token, isNull);
      expect(body!['email'], 'test@example.test');
      if (path == 'auth/reset') {
        expect(body['code'], '01234567');
        expect(body['password'], 'new test password');
        changed = true;
      }
      return null;
    }
    if (path.startsWith('auth/email/')) {
      expect(token, 'test-only');
      if (path.endsWith('verify')) {
        if (body!['code'] != '12345678') throw const ApiError(400);
        verified = true;
      }
      return null;
    }
    final result = await super.request(
      path,
      method: method,
      body: body,
      token: token,
    );
    if (path == 'auth/me')
      return <String, dynamic>{...result as RowData, 'emailVerified': verified};
    return result;
  }
}

void main() {
  testWidgets('recovery and verification keep cart private until email proof', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(350, 720);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final api = Security();
    final store = Store(api);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(body: SingleChildScrollView(child: Login(store))),
      ),
    );
    Future<void> tap(String label) async {
      final button = find.widgetWithText(FilledButton, label);
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
    }

    await tester.enterText(
      find.byKey(const ValueKey('email')),
      'test@example.test',
    );
    await tester.tap(find.text('Forgot password?'));
    await tester.pumpAndSettle();
    await tap('Send reset code');
    final fields = find.descendant(
      of: find.byType(Dialog),
      matching: find.byType(TextField),
    );
    await tester.enterText(fields.at(0), '01234567');
    await tester.enterText(fields.at(1), 'new test password');
    await tester.enterText(fields.at(2), 'new test password');
    await tap('Reset password');
    expect(api.changed, isTrue);
    await tester.enterText(find.byType(TextField).last, 'new test password');
    await tap('Continue');
    expect(store.signedIn, isFalse);
    expect(api.calls.any((c) => c.$1 == 'cart'), isFalse);
    await tap('Send email code');
    await tester.enterText(find.byType(TextField), '00000000');
    await tap('Confirm email');
    expect(store.signedIn, isFalse);
    await tester.enterText(find.byType(TextField), '12345678');
    await tap('Confirm email');
    expect(store.signedIn, isTrue);
    expect(api.calls.any((c) => c.$1 == 'cart'), isTrue);
  });
}
