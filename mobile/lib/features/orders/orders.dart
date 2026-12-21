import 'package:material_ui/material_ui.dart';

import '../payments/payments.dart';
import '../dashboard/order_analytics.dart';
import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

class Orders extends StatefulWidget {
  final Store store;
  const Orders(this.store, {super.key});
  @override
  State<Orders> createState() => _OrdersState();
}

class _OrdersState extends State<Orders> {
  static const pageSize = 25;
  int offset = 0, revision = 0;
  @override
  Widget build(BuildContext context) => Query(
    widget.store,
    'orders?offset=$offset&limit=$pageSize',
    (rows) => RefreshIndicator(
      onRefresh: () async => setState(() => revision++),
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Your orders',
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          space,
          OutlinedButton.icon(
            icon: const Icon(Icons.receipt_long),
            label: const Text('Transaction history'),
            onPressed: () async {
              await panel(context, Payments(widget.store));
              if (mounted) setState(() => revision++);
            },
          ),
          if (offset == 0 && rows.isNotEmpty) OrderAnalytics(rows),
          if (rows.isEmpty) const Text('No orders to show.'),
          for (final row in rows)
            Card(
              child: ListTile(
                title: Text(row['reference']),
                subtitle: Text("${row['status']} · ${khr(row['total_khr'])}"),
                trailing: const Icon(Icons.chevron_right),
                onTap: () async {
                  await panel(context, OrderDetails(widget.store, row));
                  if (mounted) setState(() => revision++);
                },
              ),
            ),
          if (offset > 0 ||
              (rows.isNotEmpty &&
                  units(rows.first['filtered_count']) > pageSize))
            Center(child: Text('Page ${offset ~/ pageSize + 1}')),
          if (offset > 0)
            TextButton(
              onPressed: () => setState(() => offset -= pageSize),
              child: const Text('Previous'),
            ),
          if (rows.isNotEmpty &&
              offset + pageSize < units(rows.first['filtered_count']))
            TextButton(
              onPressed: () => setState(() => offset += pageSize),
              child: const Text('Next'),
            ),
        ],
      ),
    ),
    private: true,
    key: ValueKey((revision, offset)),
  );
}

class OrderDetails extends StatefulWidget {
  final Store store;
  final RowData order;
  const OrderDetails(this.store, this.order, {super.key});
  @override
  State<OrderDetails> createState() => _OrderDetailsState();
}

class _OrderDetailsState extends State<OrderDetails> {
  bool busy = false, confirm = false;
  String error = '';
  String get path => "orders/${Uri.encodeComponent(widget.order['order_id'])}";
  Future<void> cancel() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final updated = await widget.store.authenticated(
        '$path/cancel',
        method: 'POST',
        body: {},
      );
      if (updated is! List ||
          updated.isEmpty ||
          updated.first['payment_status'] != 'voided')
        throw const ApiError(0);
      if (mounted) Navigator.pop(context);
    } on ApiError catch (e) {
      if (mounted)
        setState(() {
          busy = false;
          error = e.status == 409
              ? 'Cancellation is no longer available.'
              : 'Cancellation unconfirmed. Check order status.';
        });
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        heading(context, widget.order['reference'], busy: busy),
        Text(widget.order['status']),
        for (final line in widget.order['items'] ?? [])
          Text("${line['quantity']} × ${line['description']}"),
        amount('Total', widget.order['total_khr']),
        Query(widget.store, '$path/delivery', (rows) {
          if (rows.isEmpty) return const SizedBox.shrink();
          final d = rows.first;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Divider(),
              Text(
                "${d['recipient']} · ${d['phone']}\n${d['address']}, ${d['city']}",
              ),
              space,
              if (d['method'] == 'khqr')
                BakongPayment(widget.store, widget.order['order_id'])
              else
                Text("Cash on delivery · ${d['payment_status']}"),
              for (final s in d['shipments'] ?? [])
                Text("${s['seller']} · ${s['stage']} ${s['tracking'] ?? ''}"),
              if (error.isNotEmpty)
                Text(error)
              else if (busy)
                loading
              else if (d['can_cancel'] == true) ...[
                if (confirm)
                  const Text(
                    'Cancel the whole order and release the reserved items?',
                  ),
                OutlinedButton(
                  onPressed: confirm
                      ? cancel
                      : () => setState(() => confirm = true),
                  child: Text(
                    confirm ? 'Confirm cancellation' : 'Cancel order',
                  ),
                ),
              ],
            ],
          );
        }, private: true),
      ],
    ),
  );
}
