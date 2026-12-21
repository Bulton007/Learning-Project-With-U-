import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'api.dart';

// Keep in sync with web/src/features/catalog/images.js. These are curated
// CC0 reference photos, not seller photos or model-specific search results.
const mediaFiles = <String, String>{
  'laptop': 'Laptop image.jpg',
  'desktop': 'Rosewill Gaming Case.png',
  'gpu': 'Intel Arc Battlemage B580 Limited Edition.jpg',
  'ram': 'SDRAM memory module.jpg',
  'mouse': 'ComputerMouseCloseup.jpg',
  'headset': 'Xbox One Chat Headset.jpg',
  'monitor': 'Monitor of mac.jpg',
};

const fallbackFiles = <String, String>{
  'keyboard': 'orbit-lilac.webp',
  'laptop': 'lap.webp',
  'desktop': 'tower.webp',
  'gpu': 'gpu.webp',
  'ram': 'ram.webp',
  'mouse': 'mouse.webp',
  'headset': 'headset.webp',
};

String? imageKind(RowData item) {
  final label = '${item['name'] ?? ''} ${item['sku'] ?? ''}'.toLowerCase();
  bool has(String pattern) => RegExp(pattern).hasMatch(label);
  switch (item['category']) {
    case 'laptop':
      return 'laptop';
    case 'desktop':
      return 'desktop';
    case 'accessory':
      if (has(r'\b(keyboard|orbit[ -]?(75|noir|mini))\b')) return 'keyboard';
      if (has(r'\bmouse\b') && !has(r'\b(pad|mat)\b')) return 'mouse';
      if (has(r'\b(headset|headphones)\b')) return 'headset';
      if (has(r'\bmonitor\b')) return 'monitor';
    case 'component':
      if (has(r'\b(gpu|graphics card|rtx|gtx|radeon)\b')) return 'gpu';
      if (has(r'\b(ram|ddr[345]|memory kit)\b')) return 'ram';
      if (has(r'\b(case|chassis)\b')) return 'desktop';
  }
  return null;
}

String? fallbackFile(RowData item) {
  final kind = imageKind(item);
  if (kind != 'keyboard') return fallbackFiles[kind];
  final label = '${item['name'] ?? ''} ${item['sku'] ?? ''}'.toLowerCase();
  if (RegExp(r'\b(carbon|noir|graphite|black)\b').hasMatch(label)) {
    return 'orbit-carbon.webp';
  }
  if (RegExp(r'\b(peach|cream)\b').hasMatch(label)) {
    return 'orbit-peach.webp';
  }
  return fallbackFiles[kind];
}

Uri? httpsImage(dynamic value) {
  if (value is! String) return null;
  final url = Uri.tryParse(value);
  return url != null &&
          url.scheme == 'https' &&
          url.host.isNotEmpty &&
          url.userInfo.isEmpty
      ? url
      : null;
}

Uri? commonsUrl(String? kind) {
  final file = mediaFiles[kind];
  if (file == null) return null;
  return Uri.https('commons.wikimedia.org', '/w/api.php', {
    'action': 'query',
    'titles': 'File:$file',
    'prop': 'imageinfo',
    'iiprop': 'url',
    'iiurlwidth': '640',
    'format': 'json',
    'formatversion': '2',
    'origin': '*',
  });
}

Uri? commonsImage(dynamic data) {
  try {
    final url = httpsImage(
      data['query']['pages'][0]['imageinfo'][0]['thumburl'],
    );
    if (url == null ||
        !const [
          'upload.wikimedia.org',
          'thumb.wikimedia.org',
        ].contains(url.host)) {
      return null;
    }
    return Uri.parse(url.toString().split(RegExp(r'[?#]')).first);
  } catch (_) {
    return null;
  }
}

Future<dynamic> requestImage(Uri url) async {
  // Separate from Gateway: never send account tokens or identifiers.
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 5);
  try {
    Future<dynamic> get() async {
      final req = await client.getUrl(url);
      req.followRedirects = false;
      req.headers.set(HttpHeaders.acceptHeader, 'application/json');
      req.headers.set(
        HttpHeaders.userAgentHeader,
        'ByteBay/0.1 catalog image preview',
      );
      final response = await req.close();
      if (response.statusCode != 200) return null;
      final data = await response.transform(utf8.decoder).join();
      return jsonDecode(data);
    }

    return await get().timeout(const Duration(seconds: 6));
  } finally {
    client.close(force: true);
  }
}

class _Cached {
  final Future<Uri?> result;
  DateTime? retryAfter;
  _Cached(this.result);
}

class ProductImages {
  final Future<dynamic> Function(Uri) request;
  final DateTime Function() now;
  final _cache = <String, _Cached>{};
  ProductImages({this.request = requestImage, this.now = DateTime.now});

  Future<Uri?> resolve(String? kind) {
    final url = commonsUrl(kind);
    if (kind == null || url == null) return Future.value(null);
    final old = _cache[kind];
    if (old != null &&
        (old.retryAfter == null || old.retryAfter!.isAfter(now()))) {
      return old.result;
    }
    Future<Uri?> load() async {
      try {
        return commonsImage(await request(url));
      } catch (_) {
        return null;
      }
    }

    late final _Cached cached;
    cached = _Cached(
      load().then((image) {
        if (image == null) {
          cached.retryAfter = now().add(const Duration(minutes: 2));
        }
        return image;
      }),
    );
    _cache[kind] = cached;
    return cached.result;
  }
}

final productImages = ProductImages();
