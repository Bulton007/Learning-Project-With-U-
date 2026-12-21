import 'package:material_ui/material_ui.dart';

import '../payments/payments.dart';
import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

class Checkout extends StatefulWidget {
  final Store store;
  const Checkout(this.store, {super.key});
  @override
  State<Checkout> createState() => _CheckoutState();
}

class _CheckoutState extends State<Checkout> {
  final values = <String, String>{};
  RowData? quote, receipt, submitted;
  bool busy = false, stale = false;
  String problem = '';
  bool qr = false;
  static const labels = {
    'recipient': 'Recipient',
    'phone': 'Phone',
    'address': 'Street address',
    'city': 'City or province',
  };
  Future<void> review() async {
    final phone = (values['phone'] ?? '').replaceAll(RegExp(r'[ ()-]'), '');
    if (labels.keys.any((key) => (values[key] ?? '').trim().isEmpty) ||
        !RegExp(r'^\+?[0-9]{8,15}$').hasMatch(phone)) {
      setState(
        () => problem = 'Complete the address and enter 8–15 phone digits.',
      );
      return;
    }
    values['phone'] = phone;
    await send(false);
  }

  Future<void> send(bool place) async {
    if (busy) return;
    setState(() {
      busy = true;
      problem = '';
    });
    try {
      if (place) {
        // A retry after a timeout must reuse the exact quote and delivery fields.
        submitted ??= {
          ...values,
          'method': qr ? 'khqr' : 'cash_on_delivery',
          'quoteId': quote!['quote_id'],
        };
        final result = await widget.store.authenticated(
          'checkout',
          method: 'POST',
          body: submitted,
        );
        if (result is! RowData ||
            result['order_id'] == null ||
            result['reference'] == null)
          throw const ApiError(0);
        receipt = result;
        widget.store.completeOrder();
      } else {
        final result = await widget.store.authenticated(
          'checkout/quote',
          method: 'POST',
          body: {},
        );
        if (result is! RowData ||
            result['quote_id'] == null ||
            result['items'] is! List ||
            result['items'].isEmpty)
          throw const ApiError(0);
        quote = result;
        qr = false;
      }
    } on ApiError catch (e) {
      stale = e.status == 409 || e.status == 401;
      problem = place && !stale
          ? 'Order unconfirmed. Check your orders or retry the same request.'
          : e.toString();
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = quote;
    return PopScope(
      canPop: !busy,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          heading(
            context,
            receipt != null
                ? 'Order placed'
                : q == null
                ? 'Delivery details'
                : 'Review order',
            busy: busy,
          ),
          if (busy) ...[
            const Padding(
              padding: EdgeInsets.all(22),
              child: Center(child: Icon(Icons.shopping_bag_outlined, size: 46)),
            ),
            Center(
              child: SizedBox(
                width: 170,
                child: LinearProgressIndicator(
                  borderRadius: BorderRadius.circular(8),
                  color: const Color(0xff9972ff),
                  value: MediaQuery.disableAnimationsOf(context) ? 0.5 : null,
                ),
              ),
            ),
            space,
            Center(
              child: Text(
                q == null
                    ? 'Checking prices and stock…'
                    : 'Placing your order…',
              ),
            ),
          ] else if (receipt != null) ...[
            if (receipt!['method'] == 'khqr')
              BakongPayment(widget.store, receipt!['order_id'])
            else ...[
              const Icon(Icons.check_circle_outline, size: 62),
              space,
              Text(
                receipt!['reference'],
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              amount(
                receipt!['payment_status'] == 'voided'
                    ? 'Voided'
                    : 'Cash on delivery',
                receipt!['total_khr'],
              ),
            ],
            FilledButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Done'),
            ),
          ] else ...[
            if (problem.isNotEmpty) ...[
              Text(
                problem,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
              space,
            ],
            if (stale)
              FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Back to cart'),
              )
            else if (q == null) ...[
              for (final entry in labels.entries) ...[
                TextFormField(
                  initialValue: values[entry.key],
                  decoration: InputDecoration(
                    labelText: entry.value,
                    counterText: '',
                  ),
                  maxLength: entry.key == 'address' ? 350 : 100,
                  keyboardType: entry.key == 'phone'
                      ? TextInputType.phone
                      : TextInputType.text,
                  onChanged: (v) => values[entry.key] = v.trim(),
                ),
                space,
              ],
              FilledButton(
                onPressed: review,
                child: const Text('Review order'),
              ),
            ] else ...[
              Text(
                "${values['recipient']} · ${values['phone']}\n${values['address']}, ${values['city']}",
              ),
              if (submitted == null)
                TextButton(
                  onPressed: () => setState(() => quote = null),
                  child: const Text('Edit delivery details'),
                ),
              const Divider(),
              for (final line in q['items'])
                amount(
                  "${line['quantity']} × ${line['name']}",
                  line['line_khr'],
                ),
              const Divider(),
              amount('Subtotal', q['subtotal_khr']),
              amount('Delivery', q['delivery_khr']),
              amount('Total', q['total_khr']),
              if (q['khqr'] != null && submitted == null)
                Wrap(
                  spacing: 6,
                  children: [
                    ChoiceChip(
                      label: const Text('Cash on delivery'),
                      selected: !qr,
                      onSelected: (_) => setState(() => qr = false),
                    ),
                    ChoiceChip(
                      label: Text(
                        q['khqr'] == 'sit'
                            ? 'Bakong KHQR · Test only'
                            : 'Bakong KHQR',
                      ),
                      selected: qr,
                      onSelected: (_) => setState(() => qr = true),
                    ),
                  ],
                )
              else
                Text(qr ? 'Bakong KHQR' : 'Pay in cash on delivery.'),
              space,
              FilledButton(
                onPressed: () => send(true),
                child: Text(
                  submitted != null
                      ? 'Retry same order'
                      : qr
                      ? 'Place order and show QR'
                      : 'Place order',
                ),
              ),
            ],
          ],
        ],
      ),
    );
  }
}
