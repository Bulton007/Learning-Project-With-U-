import 'package:material_ui/material_ui.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

const _labels = {
  'requested': 'Awaiting seller review',
  'received': 'Received for inspection',
  'inspected': 'Inspected · refund pending',
  'refunded': 'Refund recorded',
  'declined': 'Declined',
};

class ItemReturns extends StatefulWidget {
  final Store store;
  final String path;
  const ItemReturns(this.store, this.path, {super.key});
  @override
  State<ItemReturns> createState() => _ItemReturnsState();
}

class _ItemReturnsState extends State<ItemReturns> {
  int revision = 0;
  @override
  Widget build(BuildContext context) {
    final path = '${widget.path}/returns';
    return Query(
      widget.store,
      path,
      (rows) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (rows.isNotEmpty)
            Text(
              'Item returns',
              style: Theme.of(context).textTheme.titleMedium,
            ),
          for (final line in rows)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      line['description'],
                      style: Theme.of(context).textTheme.titleSmall,
                    ),
                    Text("${line['seller']} · ${line['sku']}"),
                    for (final claim in line['claims']) ...[
                      const Divider(),
                      Text(_labels[claim['state']] ?? claim['state']),
                      Text(
                        "${claim['quantity']} unit(s) · ${khr(claim['amount_khr'])}",
                      ),
                      Text(claim['reason']),
                      if (claim['decision'] != null)
                        Text("Seller reply · ${claim['decision']}"),
                    ],
                    if (units(line['eligible']) > 0)
                      OutlinedButton(
                        onPressed: () async {
                          await panel(
                            context,
                            _Request(widget.store, path, line),
                          );
                          if (mounted) setState(() => revision++);
                        },
                        child: const Text('Return item'),
                      ),
                  ],
                ),
              ),
            ),
        ],
      ),
      private: true,
      key: ValueKey(revision),
    );
  }
}

class _Request extends StatefulWidget {
  final Store store;
  final String path;
  final RowData line;
  const _Request(this.store, this.path, this.line);
  @override
  State<_Request> createState() => _RequestState();
}

class _RequestState extends State<_Request> {
  bool busy = false;
  String reason = '', error = '';
  int count = 1;
  bool get valid => count > 0 && count <= units(widget.line['eligible']);
  Future<void> send() async {
    if (busy || !valid || reason.isEmpty || error.isNotEmpty) return;
    setState(() => busy = true);
    try {
      final result = await widget.store.authenticated(
        widget.path,
        method: 'POST',
        body: {
          'lineId': widget.line['line_id'],
          'quantity': count,
          'reason': reason,
          'revision': widget.line['revision'],
        },
      );
      if (result is! RowData || result['applied'] != 1) throw const ApiError(0);
      if (mounted) Navigator.pop(context);
    } on ApiError catch (e) {
      if (mounted)
        setState(() {
          busy = false;
          error = e.status == 409 ? 'Quantity changed. Close to refresh.' : 'Could not confirm. Close and check return history before retrying.';
        });
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !busy,
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        heading(context, 'Return item', busy: busy),
        Text(widget.line['description']),
        space,
        TextFormField(
          initialValue: '1',
          enabled: !busy,
          keyboardType: TextInputType.number,
          decoration: InputDecoration(
            labelText: "Quantity · ${widget.line['eligible']} eligible",
            errorText: valid ? null : 'Check the quantity',
          ),
          onChanged: (s) => setState(() => count = int.tryParse(s) ?? 0),
        ),
        space,
        TextField(
          enabled: !busy,
          maxLength: 200,
          maxLines: 2,
          decoration: const InputDecoration(labelText: 'Reason for return'),
          onChanged: (s) => setState(() => reason = s.trim()),
        ),
        if (valid)
          Text(
            "Estimated refund · ${khr(BigInt.parse(widget.line['unit_price_khr'].toString()) * BigInt.from(count))}",
          ),
        const Text(
          'Delivery is excluded. Wait for the seller’s instructions before sending anything back.',
        ),
        space,
        if (error.isNotEmpty)
          Text(error)
        else if (busy)
          loading
        else
          FilledButton(
            onPressed: valid && reason.isNotEmpty ? send : null,
            child: const Text('Submit return'),
          ),
      ],
    ),
  );
}
