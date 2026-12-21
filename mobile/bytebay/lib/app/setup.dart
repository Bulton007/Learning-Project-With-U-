import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../core/network/api.dart';
import '../core/network/preview.dart';

Future<Transport> connectGateway(Uri origin) async {
  final api = Gateway(origin);
  try {
    final rows = await api.request('catalog?limit=1&offset=0&sort=newest');
    if (rows is! List ||
        (rows.isNotEmpty &&
            (rows.first is! RowData || rows.first['sku_id'] is! String))) {
      throw const ApiError(0);
    }
    return api;
  } catch (_) {
    api.close();
    rethrow;
  }
}

class StoreSetup extends StatefulWidget {
  final ValueChanged<Transport> open;
  final Future<Transport> Function(Uri) connect;
  const StoreSetup(this.open, {super.key, this.connect = connectGateway});
  @override
  State<StoreSetup> createState() => _StoreSetupState();
}

class _StoreSetupState extends State<StoreSetup> {
  static const key = 'bytebay.server.origin';
  final address = TextEditingController();
  bool busy = false;
  String? error;
  @override
  void initState() {
    super.initState();
    restore();
  }

  Future<void> restore() async {
    try {
      final previous = await SharedPreferencesAsync().getString(key);
      if (mounted && address.text.isEmpty && previous != null)
        address.text = previous;
    } on Exception {
      // Local preferences are optional. Always allow manual setup.
    }
  }

  @override
  void dispose() {
    address.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy) return;
    final input = address.text.trim();
    late final Uri origin;
    try {
      if (input.isEmpty ||
          input.contains(RegExp(r'\s')) ||
          input.contains('\\'))
        throw const FormatException();
      origin = gateway(input, debug: false, android: true);
    } catch (_) {
      setState(
        () => error = 'Use an HTTPS address with no path, password or query.',
      );
      return;
    }
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final client = await widget.connect(origin);
      try {
        await SharedPreferencesAsync().setString(key, origin.origin);
      } on Exception {
        // Continue even if this device cannot remember the address.
      }
      if (mounted) widget.open(client);
    } on Exception {
      if (mounted)
        setState(() {
          error = 'Couldn’t load this store. Check the address and connection or explore offline.';
          busy = false;
        });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(22),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    padding: const EdgeInsets.fromLTRB(22, 16, 22, 22),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(30),
                      gradient: const LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [
                          Color(0xff211738),
                          Color(0xff523394),
                          Color(0xff231747),
                        ],
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Row(
                          children: [
                            Icon(Icons.bolt_rounded, color: Color(0xffd8bdff)),
                            Text(
                              'ByteBay',
                              style: TextStyle(
                                fontWeight: FontWeight.w900,
                                color: Colors.white,
                                fontSize: 21,
                              ),
                            ),
                          ],
                        ),
                        Center(
                          child: Image.asset(
                            'assets/catalog/orbit-lilac.webp',
                            height: 132,
                            excludeFromSemantics: true,
                          ),
                        ),
                        const Text(
                          'Explore ByteBay',
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: Colors.white,
                            fontSize: 25,
                            letterSpacing: -.8,
                          ),
                        ),
                        const SizedBox(height: 6),
                        const Text(
                          'Try the 3D builder and browse sample products. No account or internet needed.',
                          style: TextStyle(color: Color(0xffeee5ff)),
                        ),
                        const SizedBox(height: 16),
                        SizedBox(
                          width: double.infinity,
                          child: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: const Color(0xffdeccff),
                              foregroundColor: const Color(0xff201536),
                            ),
                            onPressed: busy
                                ? null
                                : () => widget.open(PreviewCatalog()),
                            icon: const Icon(Icons.view_in_ar_rounded),
                            label: const Text('Explore offline'),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 26),
                  Text(
                    'Connect to a store',
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Use a trusted ByteBay server for live prices, sign-in and checkout. Your last connected address stays on this device.',
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: address,
                    enabled: !busy,
                    keyboardType: TextInputType.url,
                    autocorrect: false,
                    enableSuggestions: false,
                    textInputAction: TextInputAction.go,
                    onSubmitted: (_) => submit(),
                    decoration: InputDecoration(
                      labelText: 'HTTPS server address',
                      hintText: 'https://shop.example.com',
                      errorText: error,
                      errorMaxLines: 5,
                      prefixIcon: const Icon(Icons.lock_outline),
                    ),
                  ),
                  const SizedBox(height: 12),
                  FilledButton(
                    onPressed: busy ? null : submit,
                    child: Text(busy ? 'Connecting…' : 'Connect to store'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
