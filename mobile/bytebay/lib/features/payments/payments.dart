import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

class BakongPayment extends StatefulWidget {
  final Store store;
  final String orderId;
  final VoidCallback? onSettled;
  const BakongPayment(this.store, this.orderId, {this.onSettled, super.key});
  @override
  State<BakongPayment> createState() => _BakongPaymentState();
}

class _BakongPaymentState extends State<BakongPayment>
    with WidgetsBindingObserver {
  RowData? payment;
  Uint8List? image;
  Timer? timer;
  bool busy = false, failed = false, active = true;
  int ticks = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!active) return;
      if (++ticks % 10 == 0 && payment?['reviewed'] != true) {
        verify();
      } else if (image != null) {
        setState(() {});
      }
    });
    verify();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    active = state == AppLifecycleState.resumed;
    if (active && timer?.isActive == true) verify();
  }

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> verify() async {
    if (busy) return;
    setState(() => busy = true);
    try {
      final id = Uri.encodeComponent(widget.orderId);
      final result = await widget.store.authenticated(
        'payments/$id/verify',
        method: 'POST',
        body: {},
      );
      if (!mounted) return;
      if (result is! RowData || result['order_id'] != widget.orderId) {
        throw const ApiError(0);
      }
      final raw = result['image'];
      image = raw is String ? base64Decode(raw) : null;
      payment = result;
      failed = false;
      if (result['status'] != 'pending') {
        timer?.cancel();
        widget.onSettled?.call();
      }
    } on Exception {
      failed = true;
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = payment;
    final status = p?['status'];
    final expiry = DateTime.tryParse("${p?['expires_at']}");
    final seconds = expiry?.difference(DateTime.now()).inSeconds ?? 0;
    final review = p?['reviewed'] == true;
    final waiting = p == null || status == 'pending';
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (p == null && busy) const Center(child: Text('Preparing your QR…')),
        if (p != null) ...[
          Text(
            p['provider'] == 'sit' ? 'Bakong KHQR · Test only' : 'Bakong KHQR',
            textAlign: TextAlign.center,
            style: TextStyle(
              color: colors.primary,
              fontWeight: FontWeight.bold,
            ),
          ),
          if (waiting && !review && seconds > 0 && image != null)
            _ScanCard(image!, ticks),
          Text(
            khr(p['amount_khr']),
            textAlign: TextAlign.center,
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          Center(child: Text(p['reference'])),
          space,
          if (status == 'paid') ...[
            Icon(Icons.verified_outlined, size: 54, color: colors.primary),
            const Center(child: Text('Payment verified')),
          ] else if (review)
            const Text('Needs review. Keep your receipt and do not pay again.')
          else if (!waiting)
            Text(
              status == 'voided'
                  ? 'Payment closed. Reserved stock released.'
                  : 'Payment $status',
            )
          else if (seconds <= 0)
            const Text(
              'Code expired. Checking for a final transfer. Do not pay again.',
            )
          else if (image != null) ...[
            Center(
              child: Text(
                "${seconds ~/ 60}:${(seconds % 60).toString().padLeft(2, '0')} left",
              ),
            ),
            const Text(
              'Scan with your banking app or import a screenshot. Check the recipient and amount before paying.',
              textAlign: TextAlign.center,
            ),
          ] else
            const Text('Preparing your QR…'),
          space,
          if (p['bank_hash'] != null)
            SelectableText("Bank reference\n${p['bank_hash']}"),
        ],
        if (failed)
          Text(
            'Check unavailable. If you paid, keep your receipt and try verification again.',
            style: TextStyle(color: colors.error),
          ),
        if (waiting)
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: const Color(0xffc8b5ff),
              foregroundColor: const Color(0xff241744),
            ),
            onPressed: busy ? null : verify,
            icon: const Icon(Icons.refresh),
            label: Text(busy ? 'Checking…' : 'Verify payment'),
          ),
      ],
    );
  }
}

class Payments extends StatefulWidget {
  final Store store;
  const Payments(this.store, {super.key});
  @override
  State<Payments> createState() => _PaymentsState();
}

class _PaymentsState extends State<Payments> {
  static const pageSize = 20;
  int offset = 0, revision = 0;
  String state = 'all';
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      heading(context, 'Transaction history'),
      DropdownButton<String>(
        value: state,
        isExpanded: true,
        items: [
          for (final name in [
            'all',
            'pending',
            'paid',
            'review',
            'refunded',
            'voided',
            'failed',
          ])
            DropdownMenuItem(
              value: name,
              child: Text(
                name == 'all'
                    ? 'All payments'
                    : name == 'review'
                    ? 'Needs review'
                    : name[0].toUpperCase() + name.substring(1),
              ),
            ),
        ],
        onChanged: (next) => setState(() {
          state = next!;
          offset = 0;
        }),
      ),
      Query(
        widget.store,
        'payments?state=$state&offset=$offset&limit=$pageSize',
        (rows) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (rows.isEmpty) const Text('No payments in this view.'),
            for (final row in rows)
              ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text(khr(row['amount_khr'])),
                subtitle: Text(
                  "${row['reference']}\n${row['method'] == 'khqr' ? 'KHQR' : 'Cash'}${row['provider'] == 'sit' ? ' · Test' : ''} · ${row['reviewed'] == true ? 'Needs review' : row['status']}\n${row['created_at'].toString().split('T').first}",
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () async {
                  await panel(
                    context,
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        heading(context, 'Payment details'),
                        if (row['method'] == 'khqr') ...[
                          BakongPayment(widget.store, row['order_id']),
                          space,
                          SelectableText(
                            "Transaction · ${row['transaction_id']}",
                          ),
                        ] else ...[
                          Text(row['reference']),
                          amount('Cash on delivery', row['amount_khr']),
                          Text(row['status']),
                        ],
                        if (units(row['refunded_khr']) > 0) ...[
                          amount('Refunded', row['refunded_khr']),
                          amount('Net amount', row['net_khr']),
                        ],
                      ],
                    ),
                  );
                  if (mounted) setState(() => revision++);
                },
              ),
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
        private: true,
        key: ValueKey(revision),
      ),
      TextButton.icon(
        onPressed: () => setState(() => revision++),
        icon: const Icon(Icons.refresh),
        label: const Text('Refresh payments'),
      ),
    ],
  );
}

class _ScanCard extends StatelessWidget {
  final Uint8List bytes;
  final int ticks;
  const _ScanCard(this.bytes, this.ticks);

  @override
  Widget build(BuildContext context) => Column(
    children: [
      space,
      DecoratedBox(
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.primaryContainer,
          borderRadius: BorderRadius.circular(30),
        ),
        child: const Padding(
          padding: EdgeInsets.symmetric(horizontal: 14, vertical: 5),
          child: Text(
            'SCAN TO PAY',
            style: TextStyle(
              letterSpacing: 2,
              fontSize: 11,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      ),
      Container(
        margin: const EdgeInsets.symmetric(vertical: 20),
        constraints: const BoxConstraints(maxWidth: 226),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(22),
          boxShadow: const [
            BoxShadow(color: Color(0x29bb96ff), spreadRadius: 6),
            BoxShadow(color: Color(0x45805eff), blurRadius: 44),
          ],
        ),
        padding: const EdgeInsets.all(6),
        child: AspectRatio(
          aspectRatio: 1,
          child: Stack(
            fit: StackFit.expand,
            children: [
              Image.memory(
                bytes,
                gaplessPlayback: true,
                filterQuality: FilterQuality.none,
                semanticLabel: 'Scan this KHQR in your banking app',
                errorBuilder: (_, _, _) => const Center(
                  child: Text(
                    'QR unavailable',
                    style: TextStyle(color: Colors.black),
                  ),
                ),
              ),
              if (!MediaQuery.disableAnimationsOf(context))
                IgnorePointer(
                  child: TweenAnimationBuilder<double>(
                    key: ValueKey(ticks ~/ 4),
                    tween: Tween(begin: 0, end: 1),
                    duration: const Duration(milliseconds: 2700),
                    curve: Curves.easeInOut,
                    builder: (_, t, child) => Align(
                      alignment: Alignment(0, 2 * t - 1),
                      child: Opacity(opacity: 4 * t * (1 - t), child: child),
                    ),
                    child: const DecoratedBox(
                      decoration: BoxDecoration(
                        color: Color(0x778454fa),
                        boxShadow: [
                          BoxShadow(
                            color: Color(0x336b56f9),
                            blurRadius: 10,
                            spreadRadius: 3,
                          ),
                        ],
                      ),
                      child: SizedBox(width: double.infinity, height: 2),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    ],
  );
}
