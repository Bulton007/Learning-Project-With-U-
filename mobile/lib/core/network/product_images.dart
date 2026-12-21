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
  'hub': 'USB hub Gembird.jpg',
  'cpu': 'Cpu 1.jpg',
  'motherboard': 'Computer motherboard.jpg',
  'storage': 'NVMe SSd.jpg',
  'psu': 'Power supply.JPG',
  'desk': 'Computer Desk at Narita Airport 1 (3545071396).jpg',
  'chair': 'Chair, top view.png',
  'component': 'Computer motherboard.jpg',
  'accessory': 'Dualies.jpg',
  'furniture': 'Computer Desk at Narita Airport 1 (3545071396).jpg',
};

const fallbackFiles = <String, String>{
  'keyboard': 'orbit-lilac.webp',
  'laptop': 'lap.webp',
  'desktop': 'tower.webp',
  'gpu': 'gpu.webp',
  'ram': 'ram.webp',
  'mouse': 'mouse.webp',
  'headset': 'headset.webp',
  'component': 'gpu.webp',
  'accessory': 'headset.webp',
  'furniture': 'room.webp',
};

const categoryKinds = {'component', 'accessory', 'furniture'};

String? imageKind(RowData item) {
  final label = '${item['name'] ?? ''} ${item['sku'] ?? ''}'.toLowerCase();
  bool has(String pattern) => RegExp(pattern).hasMatch(label);
  switch (item['category']) {
    case 'laptop':
      return 'laptop';
    case 'desktop':
      return 'desktop';
    case 'accessory':
      if (has(r'\b(keyboards?|orbit[ -]?(75|noir|mini))\b')) return 'keyboard';
      if (has(r'\b(mouse|mice)\b') && !has(r'\b(pad|mat)\b')) return 'mouse';
      if (has(r'\b(headsets?|headphones?)\b')) return 'headset';
      if (has(r'\b(monitor|display)\b')) return 'monitor';
      if (has(r'\b(hub|dock|docking station)\b')) return 'hub';
      return 'accessory';
    case 'component':
      if (has(r'\b(gpu|graphics card|rtx|gtx|radeon)\b')) return 'gpu';
      if (has(r'\b(ram|ddr[345]|memory kit)\b')) return 'ram';
      if (has(r'\b(case|chassis)\b')) return 'desktop';
      if (has(r'\b(motherboard|mainboard|b[56]50|z[67]90)\b'))
        return 'motherboard';
      if (has(r'\b(ssd|nvme|solid[ -]state)\b')) return 'storage';
      if (has(r'\b(psu|power supply)\b')) return 'psu';
      if (has(r'\b(cpu|processor|ryzen|core i[3579]|core ultra)\b'))
        return 'cpu';
      return 'component';
    case 'furniture':
      if (has(r'\b(chair|seat)\b')) return 'chair';
      if (has(r'\b(desk|table)\b')) return 'desk';
      return 'furniture';
  }
  return null;
}

String? fallbackFile(RowData item) {
  final kind = imageKind(item);
  if (kind != 'keyboard')
    return fallbackFiles[kind] ?? fallbackFiles[item['category']];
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
    'iiprop': 'url|size',
    'iiurlwidth': '500',
    'format': 'json',
    'formatversion': '2',
    'origin': '*',
  });
}

Uri? commonsFilePath(String? kind) {
  final file = mediaFiles[kind];
  if (file == null) return null;
  return Uri.https(
    'commons.wikimedia.org',
    '/wiki/Special:FilePath/${file.replaceAll(' ', '_')}',
    {'width': '500'},
  );
}

Uri? commonsImage(dynamic data, [String? kind]) {
  try {
    final info = data['query']['pages'][0]['imageinfo'][0];
    final width = info['width'], size = info['size'];
    final small =
        width is num &&
        width > 0 &&
        width <= 500 &&
        size is num &&
        size > 0 &&
        size <= 1000000;
    final url = httpsImage(info['thumburl'] ?? (small ? info['url'] : null));
    if (url != null &&
        url.host == 'commons.wikimedia.org' &&
        RegExp(
          r'^/wiki/Special:(FilePath|Redirect/file)/',
          caseSensitive: false,
        ).hasMatch(url.path)) {
      return commonsFilePath(kind);
    }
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
        return commonsImage(await request(url), kind);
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
