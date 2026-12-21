import 'package:material_ui/material_ui.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';
import '../catalog/catalog.dart';
import '../checkout/checkout.dart';

int lowerQuantity(RowData item) {
  final stock = units(item['available']);
  final current = units(item['quantity']);
  // A one-unit decrement can still exceed stock and be rejected by SQL.
  if (item['active'] != true || stock < 1 || current <= 1) return 0;
  return current > stock ? stock : current - 1;
}

bool fulfillable(RowData item) =>
    item['active'] == true &&
    units(item['available']) >= units(item['quantity']);

class Shopping extends StatelessWidget {
  final Store store;
  final bool bag;
  const Shopping(this.store, {super.key, required this.bag});

  @override
  Widget build(BuildContext context) {
    final rows = bag ? store.cart : store.saved;
    final subtotal = rows
        .where(fulfillable)
        .fold(
          BigInt.zero,
          (sum, row) =>
              sum + (BigInt.tryParse("${row['line_khr']}") ?? BigInt.zero),
        );
    final valid = rows.every(fulfillable);
    return RefreshIndicator(
      onRefresh: () => perform(context, store.refresh),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 30),
        physics: const AlwaysScrollableScrollPhysics(),
        children: [
          Text(
            bag ? 'Shopping cart' : 'Wishlist',
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          space,
          if (!store.listsReady) ...[
            const Text(
              'Check your latest cart and wishlist before making changes.',
            ),
            FilledButton(
              onPressed: () => perform(context, store.refresh),
              child: const Text('Reload lists'),
            ),
          ] else if (rows.isEmpty)
            Text(
              bag ? 'Your cart is empty.' : 'Save a product to find it here.',
            )
          else ...[
            for (final item in rows)
              Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          SizedBox(
                            width: 62,
                            height: 66,
                            child: ProductImage(item),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: InkWell(
                              onTap: item['active'] != true
                                  ? null
                                  : () => panel(context, Product(store, item)),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    item['name'],
                                    style: const TextStyle(
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                  Text(item['seller']),
                                  Text(khr(item['price_khr'])),
                                ],
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: 'Remove ${item['name']}',
                            onPressed: store.busy
                                ? null
                                : () => perform(
                                    context,
                                    () => store.change(
                                      item,
                                      quantity: bag ? 0 : null,
                                    ),
                                  ),
                            icon: const Icon(Icons.delete_outline),
                          ),
                        ],
                      ),
                      if (bag) ...[
                        if (!fulfillable(item))
                          const Text(
                            'Stock changed. Reduce to the available quantity or remove this item.',
                          ),
                        Wrap(
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            IconButton(
                              tooltip: 'Decrease quantity',
                              icon: const Icon(Icons.remove),
                              onPressed: store.busy || lowerQuantity(item) == 0
                                  ? null
                                  : () => perform(
                                      context,
                                      () => store.change(
                                        item,
                                        quantity: lowerQuantity(item),
                                      ),
                                    ),
                            ),
                            Text("${item['quantity']}"),
                            IconButton(
                              tooltip: 'Increase quantity',
                              icon: const Icon(Icons.add),
                              onPressed:
                                  store.busy ||
                                      units(item['quantity']) >=
                                          units(item['available'])
                                  ? null
                                  : () => perform(
                                      context,
                                      () => store.change(
                                        item,
                                        quantity: units(item['quantity']) + 1,
                                      ),
                                    ),
                            ),
                            if (fulfillable(item))
                              Text(
                                khr(item['line_khr']),
                                style: const TextStyle(
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                          ],
                        ),
                      ] else
                        TextButton(
                          onPressed:
                              store.busy ||
                                  item['active'] != true ||
                                  store.quantity(item) >=
                                      units(item['available'])
                              ? null
                              : () => perform(
                                  context,
                                  () => store.change(
                                    item,
                                    quantity: store.quantity(item) + 1,
                                  ),
                                ),
                          child: const Text('Add to cart'),
                        ),
                    ],
                  ),
                ),
              ),
            if (bag) ...[
              amount(valid ? 'Subtotal' : 'Available items', subtotal),
              space,
              FilledButton(
                onPressed: !valid || store.busy
                    ? null
                    : () async {
                        await panel(context, Checkout(store));
                        if (context.mounted)
                          await perform(context, store.refresh);
                      },
                child: const Text('Checkout'),
              ),
            ],
          ],
        ],
      ),
    );
  }
}
