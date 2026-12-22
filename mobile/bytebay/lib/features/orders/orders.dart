import 'package:material_ui/material_ui.dart';

import '../payments/payments.dart';
import 'dashboard.dart';
import 'delivery_window.dart';
import 'item_returns.dart';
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
          Row(
            children: [
              Expanded(
                child: Text(
                  'Your orders',
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
              ),
              IconButton(
                tooltip: 'Notifications',
                icon: const Icon(Icons.notifications_outlined),
                onPressed: () async {
                  await panel(context, _Notifications(widget.store));
                  if (mounted) setState(() => revision++);
                },
              ),
            ],
          ),
          space,
          FilledButton.tonalIcon(
            icon: const Icon(Icons.insights),
            label: const Text('My dashboard'),
            onPressed: () => panel(context, Dashboard(widget.store)),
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
  int deliveryRevision = 0;
  void reloadDelivery() {
    if (mounted)
      setState(() {
        deliveryRevision++;
        confirm = false;
        error = '';
      });
  }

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
        if (widget.order['status'] != null) Text(widget.order['status']),
        for (final line in widget.order['items'] ?? [])
          Text("${line['quantity']} × ${line['description']}"),
        amount('Total', widget.order['total_khr']),
        Query(
          widget.store,
          '$path/delivery',
          (rows) {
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
                  BakongPayment(
                    widget.store,
                    widget.order['order_id'],
                    onSettled: d['payment_status'] == 'pending'
                        ? reloadDelivery
                        : null,
                  )
                else
                  Text("Cash on delivery · ${d['payment_status']}"),
                for (final s in d['shipments'] ?? [])
                  ShipmentCard(
                    widget.store,
                    path,
                    s,
                    reloadDelivery,
                    busy: busy,
                  ),
                if ((d['shipments'] as List? ?? []).any(
                  (s) => ['Collected', 'Delivered (QR)'].contains(s['stage']),
                ))
                  ItemReturns(widget.store, path),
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
          },
          private: true,
          key: ValueKey(deliveryRevision),
        ),
      ],
    ),
  );
}

class _Notifications extends StatefulWidget {
  final Store store;
  const _Notifications(this.store);
  @override
  State<_Notifications> createState() => _NotificationsState();
}

class _NotificationsState extends State<_Notifications> {
  bool unread = false, saving = false;
  int offset = 0, revision = 0;
  static const labels = {
    'scheduled': 'Delivery time confirmed',
    'placed': 'Order placed',
    'paid': 'Payment received',
    'review': 'Payment needs review',
    'failed': 'Payment failed',
    'voided': 'Order cancelled',
    'refunded': 'Payment refunded',
    'item_received': 'Return received',
    'item_inspected': 'Inspection complete',
    'item_declined': 'Return declined',
    'item_refunded': 'Item refund recorded',
    'accept': 'Order accepted',
    'pack': 'Items packed',
    'dispatch': 'Shipment on the way',
    'deliver': 'Delivery confirmed',
    'return': 'Return received',
  };
  Future<void> mark(List<RowData> rows) async {
    setState(() => saving = true);
    try {
      await widget.store.authenticated(
        'notifications/read',
        method: 'POST',
        body: {'ids': rows.map((r) => r['notice_key']).toList()},
      );
      if (mounted)
        setState(() {
          revision++;
          if (unread) offset = 0;
        });
    } on ApiError catch (error) {
      if (mounted) notice(context, error.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      heading(context, 'Notifications'),
      SwitchListTile(
        contentPadding: EdgeInsets.zero,
        title: const Text('Unread only'),
        value: unread,
        onChanged: saving
            ? null
            : (v) => setState(() {
                unread = v;
                offset = 0;
              }),
      ),
      Query(
        widget.store,
        'notifications?offset=$offset&unread=$unread',
        (rows) {
          final fresh = rows.where((r) => r['unread'] == true).toList();
          return Column(
            children: [
              if (rows.isEmpty) const Text('No notifications here.'),
              if (fresh.isNotEmpty)
                TextButton(
                  onPressed: saving ? null : () => mark(fresh),
                  child: const Text('Mark page as read'),
                ),
              for (final r in rows)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(
                    labels[r['kind']] ?? 'Order update',
                    style: TextStyle(
                      fontWeight: r['unread'] == true
                          ? FontWeight.bold
                          : FontWeight.normal,
                    ),
                  ),
                  subtitle: Text(
                    [
                      r['reference'],
                      r['seller'],
                    ].whereType<String>().join(' · '),
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: saving
                      ? null
                      : () async {
                          if (r['unread'] == true) await mark([r]);
                          if (context.mounted)
                            await panel(context, OrderDetails(widget.store, r));
                        },
                ),
              if (offset > 0)
                TextButton(
                  onPressed: () => setState(() => offset -= 15),
                  child: const Text('Previous'),
                ),
              if (rows.isNotEmpty &&
                  offset + 15 < units(rows.first['filtered_count']))
                TextButton(
                  onPressed: () => setState(() => offset += 15),
                  child: const Text('Next'),
                ),
            ],
          );
        },
        private: true,
        key: ValueKey(revision),
      ),
    ],
  );
}
