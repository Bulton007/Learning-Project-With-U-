import 'dart:ui' show ImageFilter;

import 'package:material_ui/material_ui.dart';

import '../core/network/api.dart';
import 'store.dart';

void notice(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

Future<void> perform(
  BuildContext context,
  Future<void> Function() action,
) async {
  try {
    await action();
  } on ApiError catch (error) {
    if (context.mounted) notice(context, error.toString());
  }
}

Future<T?> panel<T>(BuildContext context, Widget child) => showGeneralDialog<T>(
  context: context,
  barrierDismissible: false,
  barrierLabel: 'Dialog',
  transitionDuration: MediaQuery.disableAnimationsOf(context)
      ? Duration.zero
      : const Duration(milliseconds: 230),
  pageBuilder: (context, _, _) => SafeArea(
    child: Dialog(
      backgroundColor: Theme.of(context).colorScheme.surface
          .withValues(alpha: .94),
      insetPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 20),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(22),
          child: child,
        ),
      ),
    ),
  ),
  transitionBuilder: (context, animation, _, child) {
    final t = Curves.easeOutCubic.transform(animation.value);
    return BackdropFilter(
      filter: ImageFilter.blur(sigmaX: 12 * t, sigmaY: 12 * t),
      child: Opacity(
        opacity: t,
        child: Transform.scale(scale: .94 + .06 * t, child: child),
      ),
    );
  },
);
Widget heading(BuildContext context, String text, {bool busy = false}) => Row(
  children: [
    Expanded(
      child: Text(
        text,
        style: Theme.of(context).textTheme.titleLarge
            ?.copyWith(fontWeight: FontWeight.bold),
      ),
    ),
    IconButton(
      tooltip: 'Close',
      onPressed: busy ? null : () => Navigator.pop(context),
      icon: const Icon(Icons.close),
    ),
  ],
);
Widget amount(String label, dynamic value) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 6),
  child: Row(
    children: [
      Expanded(child: Text(label)),
      Text(khr(value), style: const TextStyle(fontWeight: FontWeight.w800)),
    ],
  ),
);
const space = SizedBox(height: 14);
const loading = Center(
  child: Padding(
    padding: EdgeInsets.all(28),
    child: CircularProgressIndicator.adaptive(),
  ),
);

class Query extends StatefulWidget {
  final Store store;
  final String path;
  final bool private;
  final Widget Function(List<RowData>) render;
  const Query(
    this.store,
    this.path,
    this.render, {
    super.key,
    this.private = false,
  });
  @override
  State<Query> createState() => _QueryState();
}

class _QueryState extends State<Query> {
  late Future<dynamic> data = fetch();
  Future<dynamic> fetch() => widget.private
      ? widget.store.authenticated(widget.path)
      : widget.store.api.request(widget.path);
  @override
  void didUpdateWidget(Query oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.path != widget.path) data = fetch();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder(
    future: data,
    builder: (context, snap) {
      if (snap.connectionState != ConnectionState.done) return loading;
      if (snap.hasError || snap.data is! List)
        return Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                snap.error is ApiError
                    ? snap.error.toString()
                    : 'Unexpected response.',
              ),
              TextButton(
                onPressed: () => setState(() => data = fetch()),
                child: const Text('Retry'),
              ),
            ],
          ),
        );
      return widget.render((snap.data as List).cast<RowData>());
    },
  );
}

class ProductImage extends StatelessWidget {
  final RowData item;
  const ProductImage(this.item, {super.key});
  @override
  Widget build(BuildContext context) {
    final icon = switch (item['category']) {
      'desktop' => Icons.desktop_windows_rounded,
      'laptop' => Icons.laptop_mac_rounded,
      'component' => Icons.memory_rounded,
      'furniture' => Icons.chair_outlined,
      _ => Icons.headphones_rounded,
    };
    final tone = Theme.of(context).colorScheme;
    final placeholder = Center(
      child: Icon(icon, size: 46, color: tone.onSecondaryContainer),
    );
    final url = Uri.tryParse(item['image_url'] ?? '');
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        gradient: LinearGradient(
          colors: [tone.secondaryContainer, tone.surfaceContainerHighest],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
      ),
      child: url?.scheme == 'https' && url!.host.isNotEmpty
          ? Image.network(
              url.toString(),
              fit: BoxFit.contain,
              errorBuilder: (_, _, _) => placeholder,
            )
          : placeholder,
    );
  }
}
