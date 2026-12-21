import 'package:material_ui/material_ui.dart';

import '../../app/store.dart';
import '../../app/ui.dart';
import '../../core/network/api.dart';

const slots = {
  'morning': '08:00–12:00',
  'afternoon': '12:00–17:00',
  'evening': '17:00–20:00',
};

String windowDate(BuildContext context, String day) =>
    MaterialLocalizations.of(context).formatMediumDate(DateTime.parse(day));

class ShipmentCard extends StatelessWidget {
  final Store store;
  final String path;
  final RowData shipment;
  final VoidCallback refresh;
  final bool busy;
  const ShipmentCard(
    this.store,
    this.path,
    this.shipment,
    this.refresh, {
    required this.busy,
    super.key,
  });

  @override
  Widget build(BuildContext context) {
    final s = shipment;
    final canEdit =
        s['first_day'] != null &&
        ['New', 'Accepted', 'Packed'].contains(s['stage']);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              "${s['seller']} · ${s['stage']}",
              style: Theme.of(context).textTheme.titleSmall,
            ),
            if (s['tracking'] != null)
              SelectableText("Tracking ${s['tracking']}"),
            for (final key in ['confirmed', 'requested'])
              if (s['${key}_day'] != null)
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    "${key == 'confirmed' ? 'Confirmed' : 'Requested'} · ${windowDate(context, s['${key}_day'])} · ${slots[s['${key}_slot']]}",
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.primary,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
            if (canEdit)
              OutlinedButton.icon(
                icon: const Icon(Icons.date_range_outlined),
                label: Text(
                  s['requested_day'] != null || s['confirmed_day'] != null
                      ? 'Request another time'
                      : 'Request delivery time',
                ),
                onPressed: busy
                    ? null
                    : () async {
                        final changed = await panel<bool>(
                          context,
                          _WindowRequest(store, path, s),
                        );
                        if (context.mounted && changed == true) refresh();
                      },
              ),
          ],
        ),
      ),
    );
  }
}

class _WindowRequest extends StatefulWidget {
  final Store store;
  final String path;
  final RowData shipment;
  const _WindowRequest(this.store, this.path, this.shipment);
  @override
  State<_WindowRequest> createState() => _WindowRequestState();
}

class _WindowRequestState extends State<_WindowRequest> {
  late final s = widget.shipment;
  late final first = DateTime.parse("${s['first_day']}T00:00:00Z");
  late final days = List.generate(
    30,
    (i) => first.add(Duration(days: i)).toIso8601String().substring(0, 10),
  ).where((d) => d.compareTo(s['last_day']) <= 0).toList();
  late final preferred = s['requested_day'] ?? s['confirmed_day'];
  late String day = days.contains(preferred) ? preferred : days.first;
  late String slot = s['requested_slot'] ?? s['confirmed_slot'] ?? 'morning';
  bool busy = false, stale = false;
  String error = '';

  Future<void> send() async {
    if (busy || stale) return;
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final seller = Uri.encodeComponent(s['seller_id']);
      final result = await widget.store.authenticated(
        '${widget.path}/shipments/$seller/window',
        method: 'POST',
        body: {'version': s['schedule_version'], 'day': day, 'slot': slot},
      );
      if (result is! RowData || ![0, 1].contains(result['applied']))
        throw const ApiError(0);
      if (mounted) Navigator.pop(context, true);
    } on ApiError catch (e) {
      if (mounted)
        setState(() {
          busy = false;
          stale = [400, 409].contains(e.status);
          error = stale
              ? 'The shipment or dates changed. Reload and try again.'
              : e.toString();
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
        heading(context, 'Delivery time', busy: busy),
        Text(s['seller'], style: Theme.of(context).textTheme.titleMedium),
        const Text(
          'Cambodia time · The store must confirm your request before shipping.',
        ),
        if (s['requested_day'] != null && !days.contains(preferred))
          const Text('Choose a new day. This request has expired.'),
        space,
        const Text('Delivery date'),
        DropdownButton<String>(
          value: day,
          isExpanded: true,
          items: [
            for (final d in days)
              DropdownMenuItem(value: d, child: Text(windowDate(context, d))),
          ],
          onChanged: busy ? null : (d) => setState(() => day = d!),
        ),
        space,
        for (final key in slots.keys)
          ChoiceChip(
            selected: slot == key,
            label: Text(
              '${key[0].toUpperCase()}${key.substring(1)} · ${slots[key]}',
            ),
            onSelected: busy ? null : (_) => setState(() => slot = key),
          ),
        space,
        if (error.isNotEmpty)
          Text(
            error,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        if (stale)
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Reload delivery'),
          )
        else
          FilledButton(
            onPressed: busy ? null : send,
            child: Text(busy ? 'Saving…' : 'Send time request'),
          ),
      ],
    ),
  );
}
