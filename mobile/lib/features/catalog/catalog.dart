import 'package:material_ui/material_ui.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';
import '../account/login.dart';

const categories = {
  '': 'All',
  'desktop': 'Desktops',
  'laptop': 'Laptops',
  'component': 'Parts',
  'accessory': 'Accessories',
  'furniture': 'Furniture',
};
const sorting = {
  'newest': 'Newest',
  'price_asc': 'Lowest price',
  'price_desc': 'Highest price',
  'name': 'Name',
};

class Catalog extends StatefulWidget {
  final Store store;
  const Catalog(this.store, {super.key});
  @override
  State<Catalog> createState() => _CatalogState();
}

class _CatalogState extends State<Catalog> {
  String search = '', category = '', sort = 'newest';
  bool inStock = false;
  int offset = 0, version = 0;
  void filter(VoidCallback apply) => setState(() {
    apply();
    offset = 0;
  });
  @override
  Widget build(BuildContext context) {
    final path = Uri(
      path: 'catalog',
      queryParameters: {
        'limit': '12',
        'offset': '$offset',
        'sort': sort,
        if (category != '') 'category': category,
        if (inStock) 'inStock': 'true',
        if (search != '') 'search': search,
      },
    ).toString();
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
          child: TextField(
            onSubmitted: (v) => filter(() => search = v.trim()),
            textInputAction: TextInputAction.search,
            onChanged: (v) {
              if (v.isEmpty) filter(() => search = '');
            },
            decoration: InputDecoration(
              hintText: 'Search hardware, brands or SKUs',
              prefixIcon: const Icon(Icons.search),
              suffixIcon: PopupMenuButton<String>(
                tooltip: 'Sort products',
                initialValue: sort,
                onSelected: (v) => filter(() => sort = v),
                icon: const Icon(Icons.sort_rounded),
                itemBuilder: (_) => [
                  for (final option in sorting.entries)
                    PopupMenuItem(value: option.key, child: Text(option.value)),
                ],
              ),
            ),
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            spacing: 8,
            children: [
              FilterChip(
                label: const Text('In stock'),
                selected: inStock,
                onSelected: (v) => filter(() => inStock = v),
              ),
              for (final c in categories.entries)
                ChoiceChip(
                  label: Text(c.value),
                  selected: c.key == category,
                  showCheckmark: false,
                  onSelected: (_) => filter(() => category = c.key),
                ),
            ],
          ),
        ),
        Expanded(
          child: Query(widget.store, path, (rows) {
            final total = rows.isEmpty ? 0 : units(rows.first['total']);
            return RefreshIndicator(
              onRefresh: () async => setState(() => version++),
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 30),
                children: [
                  if (offset == 0 && category == '' && search == '')
                    Container(
                      padding: const EdgeInsets.all(20),
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(26),
                        gradient: const LinearGradient(
                          colors: [
                            Color(0xff211b44),
                            Color(0xff5837ab),
                            Color(0xff857eea),
                          ],
                        ),
                      ),
                      child: Row(
                        children: [
                          const Expanded(
                            child: Text(
                              'Build your\nperfect setup.',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 26,
                                height: 1.06,
                                letterSpacing: -1,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          ClipRRect(
                            borderRadius: BorderRadius.circular(50),
                            child: ColoredBox(
                              color: Colors.white12,
                              child: IconButton(
                                iconSize: 30,
                                padding: const EdgeInsets.all(12),
                                tooltip: 'Shop components',
                                onPressed: () =>
                                    filter(() => category = 'component'),
                                icon: const Icon(
                                  Icons.memory_rounded,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  space,
                  Text(
                    search.isEmpty
                        ? categories[category]!
                        : 'Results for “$search”',
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  space,
                  if (rows.isEmpty)
                    Text(
                      offset == 0
                          ? 'No listings found. Try another filter or pull to refresh.'
                          : 'No further listings.',
                    ),
                  GridView.builder(
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    itemCount: rows.length,
                    gridDelegate: SliverGridDelegateWithMaxCrossAxisExtent(
                      maxCrossAxisExtent: 280,
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                      mainAxisExtent:
                          145 + MediaQuery.textScalerOf(context).scale(116),
                    ),
                    itemBuilder: (_, i) => ProductCard(widget.store, rows[i]),
                  ),
                  space,
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      if (offset > 0)
                        TextButton(
                          onPressed: () => setState(() => offset -= 12),
                          child: const Text('Previous'),
                        ),
                      if (total > 0)
                        Text('${offset + 1}–${offset + rows.length} of $total'),
                      if (offset + 12 < total)
                        TextButton(
                          onPressed: () => setState(() => offset += 12),
                          child: const Text('Next'),
                        ),
                    ],
                  ),
                ],
              ),
            );
          }, key: ValueKey('$path-$version')),
        ),
      ],
    );
  }
}

class ProductCard extends StatelessWidget {
  final Store store;
  final RowData item;
  const ProductCard(this.store, this.item, {super.key});
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final stock = units(item['available']);
    return Material(
      color: colors.surfaceContainerLow,
      clipBehavior: Clip.antiAlias,
      borderRadius: BorderRadius.circular(22),
      child: InkWell(
        onTap: () => panel(context, Product(store, item)),
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    ProductImage(item),
                    if (store.isSaved(item))
                      Align(
                        alignment: Alignment.topRight,
                        child: Icon(Icons.favorite, color: colors.primary),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 10),
              Text(
                item['brand'] ?? item['seller'],
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Theme.of(context).textTheme.labelSmall,
              ),
              Text(
                item['name'],
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
              Text(
                stock > 0 ? '$stock in stock' : 'Out of stock',
                style: TextStyle(
                  color: stock > 0 ? colors.primary : colors.error,
                  fontSize: 12,
                ),
              ),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  khr(item['price_khr']),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class Product extends StatelessWidget {
  final Store store;
  final RowData row;
  const Product(this.store, this.row, {super.key});
  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        heading(context, 'Product details'),
        Query(store, 'catalog/${skuPath(row)}', (rows) {
          if (rows.isEmpty) return const Text('This item is no longer listed.');
          final item = rows.first,
              stock = units(item['available']),
              qty = store.quantity(item);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SizedBox(height: 172, child: ProductImage(item)),
              space,
              Text(
                item['name'],
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              Text("${item['seller']} · ${item['sku']}"),
              amount(
                stock > 0 ? '$stock in stock' : 'Out of stock',
                item['price_khr'],
              ),
              for (final entry in (item['specs'] as Map? ?? {}).entries)
                Text('${entry.key} · ${entry.value}'),
              space,
              if (!store.signedIn)
                FilledButton(
                  onPressed: () => panel(context, Login(store)),
                  child: const Text('Sign in to shop'),
                )
              else if (!store.listsReady)
                FilledButton(
                  onPressed: () => perform(context, store.refresh),
                  child: const Text('Reload cart and wishlist'),
                )
              else ...[
                FilledButton.icon(
                  icon: const Icon(Icons.shopping_bag_outlined),
                  onPressed: store.busy || stock <= qty
                      ? null
                      : () => perform(context, () async {
                          await store.change(item, quantity: qty + 1);
                          if (context.mounted) {
                            Navigator.pop(context);
                            notice(context, 'Added to cart');
                          }
                        }),
                  label: Text(
                    qty == 0 ? 'Add to cart' : 'Add one more · $qty in cart',
                  ),
                ),
                TextButton.icon(
                  icon: Icon(
                    store.isSaved(item)
                        ? Icons.favorite
                        : Icons.favorite_border,
                  ),
                  onPressed: store.busy
                      ? null
                      : () => perform(context, () => store.change(item)),
                  label: Text(
                    store.isSaved(item)
                        ? 'Remove from wishlist'
                        : 'Save to wishlist',
                  ),
                ),
              ],
            ],
          );
        }, key: ValueKey(store.revision)),
      ],
    ),
  );
}
