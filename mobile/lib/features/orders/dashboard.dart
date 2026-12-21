import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

class Dashboard extends StatefulWidget {
  final Store store;
  const Dashboard(this.store, {super.key});
  @override
  State<Dashboard> createState() => _DashboardState();
}

class _DashboardState extends State<Dashboard> {
  int days = 7;
  int? selected;
  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      heading(context, 'My dashboard'),
      space,
      Row(
        children: [
          for (final d in [7, 30])
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 3),
                child: ChoiceChip(
                  label: Text('$d days'),
                  selected: d == days,
                  showCheckmark: false,
                  onSelected: (_) => setState(() {
                    days = d;
                    selected = null;
                  }),
                ),
              ),
            ),
        ],
      ),
      space,
      Query(widget.store, 'insights?days=$days', (rows) {
        if (rows.isEmpty) return const Text('No activity yet.');
        final index = selected ?? rows.length - 1;
        final values = rows
            .map((r) => BigInt.parse(r['paid_khr'].toString()))
            .toList();
        final peak = values.fold(BigInt.one, (a, b) => a > b ? a : b);
        final total = values.fold(BigInt.zero, (a, b) => a + b);
        final counts = [
          for (final key in ['paid', 'pending', 'closed'])
            rows.fold<int>(0, (a, b) => a + units(b[key])),
        ];
        final n = counts.reduce((a, b) => a + b);
        final theme = Theme.of(context);
        final colors = [
          theme.colorScheme.primary,
          const Color(0xff29bcac),
          const Color(0xfff68a63),
        ];
        String date(int i) =>
            MaterialLocalizations.of(context)
                .formatShortMonthDay(DateTime.parse(rows[i]['day_key']));
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text('Paid spending'),
            Text(
              khr(total),
              style: theme.textTheme.headlineSmall?.copyWith(
                fontWeight: FontWeight.bold,
              ),
            ),
            space,
            SizedBox(
              height: 118,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  for (int i = 0; i < rows.length; i++)
                    Expanded(
                      child: Semantics(
                        button: true,
                        selected: i == index,
                        label: '${date(i)} · ${khr(values[i])}',
                        child: InkWell(
                          onTap: () => setState(() => selected = i),
                          child: Container(
                            alignment: Alignment.bottomCenter,
                            color: i == index
                                ? colors[0].withValues(alpha: .13)
                                : null,
                            child: Container(
                              constraints: const BoxConstraints(maxWidth: 22),
                              margin: const EdgeInsets.symmetric(horizontal: 1),
                              height:
                                  2 +
                                  112 * values[i].toDouble() / peak.toDouble(),
                              decoration: BoxDecoration(
                                borderRadius: BorderRadius.circular(6),
                                gradient: LinearGradient(
                                  begin: Alignment.topCenter,
                                  end: Alignment.bottomCenter,
                                  colors: [
                                    colors.first,
                                    colors.first.withValues(alpha: .4),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [Text(date(0)), Text(date(rows.length - 1))],
            ),
            space,
            Text(
              '${date(index)} · ${khr(values[index])}',
              style: theme.textTheme.titleSmall,
            ),
            if (rows.length > 7)
              Slider(
                value: index.toDouble(),
                max: (rows.length - 1).toDouble(),
                divisions: rows.length - 1,
                semanticFormatterCallback: (v) => date(v.round()),
                onChanged: (v) => setState(() => selected = v.round()),
              ),
            const Text(
              'By order date in Cambodia · Test payments excluded',
              style: TextStyle(fontSize: 12),
            ),
            const Divider(height: 32),
            Text('Payment status', style: theme.textTheme.titleMedium),
            space,
            Wrap(
              spacing: 18,
              runSpacing: 14,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                CustomPaint(
                  painter: _PaymentRing(counts, colors, theme.dividerColor),
                  child: SizedBox.square(
                    dimension: 104,
                    child: Center(
                      child: Text('$n\norders', textAlign: TextAlign.center),
                    ),
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final (i, name) in [
                      'Paid',
                      'Pending',
                      'Closed or refunded',
                    ].indexed)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 3),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(Icons.circle, size: 11, color: colors[i]),
                            const SizedBox(width: 6),
                            Flexible(child: Text('$name · ${counts[i]}')),
                          ],
                        ),
                      ),
                  ],
                ),
              ],
            ),
          ],
        );
      }, private: true),
    ],
  );
}

class _PaymentRing extends CustomPainter {
  final List<int> values;
  final List<Color> colors;
  final Color empty;
  const _PaymentRing(this.values, this.colors, this.empty);
  @override
  void paint(Canvas canvas, Size size) {
    final area = (Offset.zero & size).deflate(6);
    final paint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 11
      ..color = empty;
    canvas.drawOval(area, paint);
    final total = values.reduce((a, b) => a + b);
    if (total == 0) return;
    double start = -math.pi / 2;
    for (final (i, n) in values.indexed) {
      final angle = n / total * 2 * math.pi;
      canvas.drawArc(area, start, angle, false, paint..color = colors[i]);
      start += angle;
    }
  }

  @override
  bool shouldRepaint(_PaymentRing old) =>
      old.values != values || old.colors != colors || old.empty != empty;
}
