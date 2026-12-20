import 'dart:async';
import 'dart:convert';
import 'dart:io';

typedef RowData = Map<String, dynamic>;

class ApiError implements Exception {
  final int status;
  const ApiError(this.status);

  @override
  String toString() => switch (status) {
    400 => 'Check the details and try again.',
    401 => 'Sign in again to continue.',
    403 => 'This account cannot access that.',
    409 =>
      'Price, stock or order details changed. Refresh before trying again.',
    429 => 'Too many attempts. Try again in a minute.',
    _ => 'Can’t reach ByteBay. Check your connection and the API.',
  };
}

Uri gateway(String configured, {required bool debug, required bool android}) {
  final defaultHost = android ? '10.0.2.2' : '127.0.0.1';
  final uri = Uri.parse(
    configured.isEmpty && debug ? 'http://$defaultHost:8090' : configured,
  );
  final local =
      debug &&
      uri.scheme == 'http' &&
      const ['127.0.0.1', '10.0.2.2', 'localhost'].contains(uri.host);
  if ((uri.scheme != 'https' && !local) ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty ||
      uri.hasQuery ||
      uri.hasFragment ||
      (uri.path.isNotEmpty && uri.path != '/')) {
    throw ArgumentError(
      'Set API_ORIGIN to an HTTPS origin. Local HTTP is for debug emulators only.',
    );
  }
  return uri.resolve('/api/v1/');
}

abstract interface class Transport {
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  });
}

class Gateway implements Transport {
  final Uri base;
  final HttpClient _client = HttpClient()
    ..connectionTimeout = const Duration(seconds: 6);
  Gateway(this.base);

  @override
  Future<dynamic> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    final url = base.resolve(path);
    if (url.origin != base.origin || !url.path.startsWith(base.path)) {
      throw ArgumentError('Unexpected API destination');
    }
    HttpClientRequest? pending;
    Future<dynamic> send() async {
      final req = await _client.openUrl(method, url);
      pending = req;
      req.followRedirects = false;
      req.headers.set(HttpHeaders.acceptHeader, 'application/json');
      if (token != null)
        req.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      if (body != null) {
        req.headers.contentType = ContentType.json;
        req.add(utf8.encode(jsonEncode(body)));
      }
      final res = await req.close();
      if (res.statusCode < 200 || res.statusCode >= 300) {
        await res.drain<void>();
        throw ApiError(res.statusCode);
      }
      if (res.statusCode == 204) {
        await res.drain<void>();
        return null;
      }
      return jsonDecode(await utf8.decoder.bind(res).join());
    }

    try {
      return await send().timeout(const Duration(seconds: 18));
    } on ApiError {
      rethrow;
    } on Exception {
      pending?.abort();
      throw const ApiError(0);
    }
  }

  void close() => _client.close(force: true);
}

String skuPath(RowData item) => Uri.encodeComponent(item['sku_id'] as String);
int units(dynamic value) => int.tryParse('$value') ?? 0;
String khr(dynamic value) {
  final number = '$value'.replaceAllMapped(
    RegExp(r'(\d)(?=(\d{3})+$)'),
    (m) => '${m[1]},',
  );
  return '$number KHR';
}
