import 'package:flutter/foundation.dart';

import '../core/network/api.dart';
import '../core/network/preview.dart';

class Store extends ChangeNotifier {
  final Transport api;
  Store(this.api);
  String? _token;
  String? _verification;
  bool get needsVerification => _verification != null;
  RowData? profile;
  List<RowData> cart = [], saved = [];
  bool busy = false, listsReady = false;
  bool get preview => api is PreviewCatalog;
  bool get signedIn => _token != null;
  int revision = 0;
  int _generation = 0;
  bool isSaved(RowData item) =>
      saved.any((row) => row['sku_id'] == item['sku_id']);
  int quantity(RowData item) => cart
      .where((row) => row['sku_id'] == item['sku_id'])
      .fold(0, (_, line) => units(line['quantity']));
  int get count => cart.fold(0, (sum, line) => sum + units(line['quantity']));

  void _forget() {
    _generation++;
    _token = null;
    _verification = null;
    profile = null;
    cart = [];
    saved = [];
    listsReady = false;
    notifyListeners();
  }

  Future<void> logout() async {
    final previous = _token;
    _forget();
    if (previous != null)
      await api.request('auth/logout', method: 'POST', token: previous);
  }

  Future<dynamic> authenticated(
    String path, {
    String method = 'GET',
    RowData? body,
  }) async {
    final token = _token;
    if (token == null) throw const ApiError(401);
    try {
      final response = await api.request(
        path,
        method: method,
        body: body,
        token: token,
      );
      if (_token != token) throw const ApiError(401);
      return response;
    } on ApiError catch (e) {
      if (e.status == 401 && _token == token) _forget();
      rethrow;
    }
  }

  Future<void> login(String email, String password, {String? name}) async {
    _verification = null;
    final credentials = {'email': email.trim(), 'password': password};
    if (name != null)
      await api.request(
        'auth/register',
        method: 'POST',
        body: {...credentials, 'displayName': name.trim()},
      );
    final result = await api.request(
      'auth/login',
      method: 'POST',
      body: credentials,
    );
    final token = result['accessToken'] as String;
    final person = await api.request('auth/me', token: token) as RowData;
    if (person['emailVerified'] == false) {
      _verification = token;
      return;
    }
    await _activate(token, person);
  }

  void cancelVerification() {
    final token = _verification;
    _verification = null;
    if (token != null) {
      api
          .request('auth/logout', method: 'POST', token: token)
          .catchError((_) => null);
    }
  }

  Future<void> verifyEmail([String? code]) async {
    final token = _verification;
    if (token == null) throw const ApiError(401);
    await api.request(
      code == null ? 'auth/email/send' : 'auth/email/verify',
      method: 'POST',
      token: token,
      body: code == null ? {} : {'code': code},
    );
    if (code == null) return;
    final person = await api.request('auth/me', token: token) as RowData;
    if (token != _verification || person['emailVerified'] != true)
      throw const ApiError(401);
    _verification = null;
    await _activate(token, person);
  }

  Future<void> _activate(String token, RowData person) async {
    _token = token;
    profile = person;
    notifyListeners();
    await refresh();
  }

  Future<void> refresh() async {
    if (!signedIn || busy) return;
    final current = ++_generation;
    try {
      final responses = await Future.wait([
        authenticated('cart'),
        authenticated('wishlist'),
      ]);
      if (current != _generation) return;
      cart = (responses[0] as List).cast<RowData>();
      saved = (responses[1] as List).cast<RowData>();
      listsReady = true;
    } on ApiError {
      if (current == _generation) listsReady = false;
      rethrow;
    } finally {
      if (current == _generation) {
        revision++;
        notifyListeners();
      }
    }
  }

  // Compare against the last confirmed quantity. Never submit prices or user IDs.
  Future<void> change(RowData item, {int? quantity}) async {
    if (busy || !listsReady) return;
    final previous = this.quantity(item);
    final wishlist = quantity == null;
    final remove = wishlist ? isSaved(item) : quantity == 0;
    final path =
        '${wishlist ? 'wishlist' : 'cart'}/${skuPath(item)}${!wishlist && remove ? '?previous=$previous' : ''}';
    busy = true;
    _generation++;
    notifyListeners();
    try {
      final rows = (await authenticated(
        path,
        method: remove ? 'DELETE' : 'PUT',
        body: wishlist || remove
            ? null
            : {'quantity': quantity, 'previous': previous},
      ) as List).cast<RowData>();
      if (wishlist) {
        saved = rows;
      } else {
        cart = rows;
      }
    } on ApiError {
      listsReady = false;
      rethrow;
    } finally {
      busy = false;
      notifyListeners();
    }
  }

  void completeOrder() {
    _generation++;
    cart = [];
    revision++;
    notifyListeners();
  }
}
