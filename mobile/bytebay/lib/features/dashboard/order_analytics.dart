import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../core/network/api.dart';

typedef OrderSegment = ({String label, int count, Color color});
typedef MonthlyValue = ({String month, BigInt amount});

const _statuses = [
  (
    'Active',
    ['Confirmed', 'Preparing', 'In transit', 'Partially delivered'],
    Color(0xff9872ed),
  ),
  ('Delivered', ['Delivered'], Color(0xff30b992)),
  ('Cancelled', ['Cancelled'], Color(0xffe77d83)),
  ('Returns', ['Returned', 'Partially returned'], Color(0xfff0b052)),
];
const _months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

BigInt _amount(dynamic value) {
  final amount = BigInt.tryParse('$value') ?? BigInt.zero;
  return amount < BigInt.zero ? BigInt.zero : amount;
}

class OrderOverview {
  final List<OrderSegment> segments;
  final List<MonthlyValue> months;
  final int count;
  final BigInt value;
  const OrderOverview(this.segments, this.months, this.count, this.value);
}

OrderOverview summarizeOrders(List<RowData> orders) {
  final latest = orders.take(25).toList();
  final segments = <OrderSegment>[
    for (final (label, statuses, color) in _statuses)
      (
        label: label,
        count: latest
            .where((order) => statuses.contains(order['status']))
            .length,
        color: color,
      ),
  ];
  final other =
      latest.length - segments.fold<int>(0, (n, part) => n + part.count);
  if (other > 0)
    segments.add((
      label: 'Other',
      count: other,
      color: const Color(0xff99a0b6),
    ));
  final values = <String, BigInt>{};
  var originalTotal = BigInt.zero;
  for (final order in latest) {
    final amount = _amount(order['total_khr']);
    originalTotal += amount;
    final date = DateTime.tryParse('${order['created_at']}')?.toUtc();
    if (date == null) continue;
    final key =
        '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}';
    values[key] = (values[key] ?? BigInt.zero) + amount;
  }
  final keys = values.keys.toList()..sort();
  return OrderOverview(
    segments,
    [
      for (final key in keys)
        (
          month:
              '${_months[int.parse(key.substring(5)) - 1]} ${key.substring(0, 4)}',
          amount: values[key]!,
        ),
    ],
    latest.length,
    originalTotal,
  );
}

class OrderAnalytics extends StatelessWidget {
  final List<RowData> rows;
  const OrderAnalytics(this.rows, {super.key});
  @override
  Widget build(BuildContext context) {
    final overview = summarizeOrders(rows);
    final total = rows.isEmpty ? 0 : units(rows.first['filtered_count']);
    final scope = total > overview.count
        ? 'Latest ${overview.count} of $total orders'
        : 'All ${overview.count} orders';
    final colors = Theme.of(context).colorScheme;
    final maximum = overview.months.fold(
      BigInt.zero,
      (max, row) => row.amount > max ? row.amount : max,
    );
    return Card(
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        key: const PageStorageKey('order-analytics'),
        leading: Icon(Icons.insights_rounded, color: colors.primary),
        title: const Text(
          'Order analytics',
          style: TextStyle(fontWeight: FontWeight.w800),
        ),
        subtitle: Text(scope),
        childrenPadding: const EdgeInsets.fromLTRB(16, 2, 16, 18),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Order status',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
          ),
          const SizedBox(height: 12),
          LayoutBuilder(
            builder: (context, bounds) {
              final ring = SizedBox(
                width: 104,
                height: 104,
                child: Stack(
                  fit: StackFit.expand,
                  children: [
                    CustomPaint(
                      painter: _OrderDonut(
                        overview.segments,
                        colors.outlineVariant,
                      ),
                    ),
                    Center(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            '${overview.count}',
                            style: const TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                          const Text('orders', style: TextStyle(fontSize: 11)),
                        ],
                      ),
                    ),
                  ],
                ),
              );
              final legend = Column(
                children: [
                  for (final segment in overview.segments)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Row(
                        children: [
                          Container(
                            width: 10,
                            height: 10,
                            decoration: BoxDecoration(
                              color: segment.color,
                              borderRadius: BorderRadius.circular(3),
                            ),
                          ),
                          const SizedBox(width: 7),
                          Expanded(
                            child: Text(
                              segment.label,
                              style: const TextStyle(fontSize: 13),
                            ),
                          ),
                          Text(
                            '${segment.count}',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                        ],
                      ),
                    ),
                ],
              );
              return bounds.maxWidth < 240
                  ? Column(children: [ring, const SizedBox(height: 10), legend])
                  : Row(
                      children: [
                        ring,
                        const SizedBox(width: 14),
                        Expanded(child: legend),
                      ],
                    );
            },
          ),
          const Divider(height: 28),
          const Text(
            'Order value by month',
            style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
          ),
          const SizedBox(height: 2),
          Text(
            'Original totals, before returns or cancellations',
            style: TextStyle(fontSize: 12, color: colors.onSurfaceVariant),
          ),
          const SizedBox(height: 8),
          Text(
            khr(overview.value),
            style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 22),
          ),
          for (final row in overview.months)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          row.month,
                          style: const TextStyle(fontSize: 12),
                        ),
                      ),
                      Flexible(
                        child: Text(
                          khr(row.amount),
                          textAlign: TextAlign.end,
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 12,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 5),
                  LinearProgressIndicator(
                    value: maximum == BigInt.zero
                        ? 0
                        : (row.amount * BigInt.from(10000) ~/ maximum)
                                  .toDouble() /
                              10000,
                    minHeight: 9,
                    borderRadius: BorderRadius.circular(6),
                    color: const Color(0xff9872ed),
                    backgroundColor: colors.surfaceContainerHighest,
                  ),
                ],
              ),
            ),
          if (overview.months.isEmpty)
            const Text('No monthly order values yet.'),
        ],
      ),
    );
  }
}

class _OrderDonut extends CustomPainter {
  final List<OrderSegment> segments;
  final Color empty;
  const _OrderDonut(this.segments, this.empty);
  @override
  void paint(Canvas canvas, Size size) {
    final center = size.center(Offset.zero);
    final width = size.shortestSide * .16;
    final radius = (size.shortestSide - width) / 2;
    final rect = Rect.fromCircle(center: center, radius: radius);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..color = empty;
    final total = segments.fold<int>(0, (n, part) => n + part.count);
    canvas.drawCircle(center, radius, paint);
    if (total == 0) return;
    var start = -math.pi / 2;
    for (final segment in segments) {
      final sweep = math.pi * 2 * segment.count / total;
      canvas.drawArc(rect, start, sweep, false, paint..color = segment.color);
      start += sweep;
    }
  }

  @override
  bool shouldRepaint(_OrderDonut oldDelegate) =>
      oldDelegate.segments != segments || oldDelegate.empty != empty;
}
