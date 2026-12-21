import '../../features/studio/presets.dart';
import 'api.dart';

/// Read-only, bundled examples. This transport has no network client.
class PreviewCatalog implements Transport {
  static final _rows = <RowData>[
    for (final (sku, model, category, quantity) in [
      ('KB-75', equipment[2][0], 'accessory', 11),
      ('PC-03', equipment[0][0], 'desktop', 12),
      (
        'NB-16',
        const Preset('NovaBook 16', '32 GB · 1 TB SSD', 4500000),
        'laptop',
        6,
      ),
      ('MS-02', equipment[3][0], 'accessory', 8),
      ('GC-07', components[6][0], 'component', 3),
      (
        'HS-15',
        const Preset(
          'Aero Wireless Headset',
          'Wireless · 7.1 surround',
          460000,
        ),
        'accessory',
        7,
      ),
      ('KB-76', equipment[2][1], 'accessory', 8),
      ('DESK-01', equipment[4][0], 'furniture', 4),
      (
        'NB-14',
        const Preset('NovaBook 14', '16 GB · 1 TB SSD', 3200000),
        'laptop',
        0,
      ),
      ('PC-04', equipment[0][1], 'desktop', 4),
      (
        'RM-21',
        const Preset('Core DDR5 Kit', '2 × 16 GB · DDR5', 360000),
        'component',
        5,
      ),
      ('GC-08', components[6][1], 'component', 9),
    ])
      {
        'sku_id': sku,
        'sku': sku,
        'category': category,
        'name': model.name,
        'specs': {'Configuration': model.description},
        'price_khr': model.price,
        'available': quantity,
        'seller': 'ByteBay Demo',
        'active': true,
        'offlinePreview': true,
      },
  ];

  @override
  Future<List<RowData>> request(
    String path, {
    String method = 'GET',
    RowData? body,
    String? token,
  }) async {
    final uri = Uri.parse(path);
    if (method != 'GET' ||
        body != null ||
        token != null ||
        uri.hasScheme ||
        uri.hasAuthority)
      throw const ApiError(403);
    if (uri.path.startsWith('catalog/')) {
      return [
        for (final item in _rows)
          if (item['sku_id'] == uri.pathSegments.last) {...item},
      ];
    }
    if (uri.path != 'catalog') throw const ApiError(403);
    final params = uri.queryParameters;
    final term = (params['search'] ?? '').trim().toLowerCase();
    final items = _rows
        .where(
          (row) =>
              (params['category'] == null ||
                  row['category'] == params['category']) &&
              (params['inStock'] != 'true' || units(row['available']) > 0) &&
              [
                'name',
                'seller',
                'sku',
              ].any((k) => row[k].toString().toLowerCase().contains(term)),
        )
        .toList();
    switch (params['sort']) {
      case 'name':
        items.sort(
          (a, b) => a['name'].toString().compareTo(b['name'].toString()),
        );
      case 'price_asc':
      case 'price_desc':
        final direction = params['sort'] == 'price_asc' ? 1 : -1;
        items.sort(
          (a, b) =>
              direction *
              units(a['price_khr']).compareTo(units(b['price_khr'])),
        );
    }
    return [
      for (final item
          in items
              .skip(units(params['offset']))
              .take(units(params['limit'] ?? 12)))
        {...item, 'total': items.length},
    ];
  }
}
