import 'dart:io';

import 'package:flutter/foundation.dart' show kDebugMode;
import 'package:material_ui/material_ui.dart';

import 'app/store.dart';
import 'app/setup.dart';
import 'app/ui.dart';
import 'core/network/api.dart';
import 'features/account/login.dart';
import 'features/catalog/catalog.dart';
import 'features/cart/shopping.dart';
import 'features/orders/orders.dart';
import 'features/setup_designer/layout.dart';
import 'features/studio/studio.dart';

void main() {
  const configured = String.fromEnvironment('API_ORIGIN');
  const setup = bool.fromEnvironment('SHOW_SETUP');
  if (configured.isEmpty && (!kDebugMode || setup)) {
    runApp(const Launch());
    return;
  }
  final origin = gateway(
    configured,
    debug: kDebugMode,
    android: Platform.isAndroid,
  );
  runApp(ByteBay(Store(Gateway(origin))));
}

class Launch extends StatefulWidget {
  const Launch({super.key});
  @override
  State<Launch> createState() => _LaunchState();
}

class _LaunchState extends State<Launch> {
  Store? store;
  void reset() {
    final client = store?.api;
    if (client is Gateway) client.close();
    setState(() => store = null);
  }

  @override
  Widget build(BuildContext context) {
    if (store != null) return ByteBay(store!, onSetup: reset);
    return MaterialApp(
      title: 'ByteBay',
      debugShowCheckedModeBanner: false,
      theme: theme(Brightness.light),
      darkTheme: theme(Brightness.dark),
      home: StoreSetup((api) => setState(() => store = Store(api))),
    );
  }
}

ThemeData theme(Brightness mode) {
  final colors = ColorScheme.fromSeed(
    seedColor: const Color(0xff804adb),
    brightness: mode,
  );
  return ThemeData(
    colorScheme: colors,
    scaffoldBackgroundColor: mode == Brightness.dark
        ? const Color(0xff100f19)
        : const Color(0xfff8f7ff),
    inputDecorationTheme: InputDecorationThemeData(
      filled: true,
      border: OutlineInputBorder(
        borderSide: BorderSide.none,
        borderRadius: BorderRadius.circular(18),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(60, 48),
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
    ),
  );
}

class ByteBay extends StatefulWidget {
  final Store store;
  final VoidCallback? onSetup;
  const ByteBay(this.store, {this.onSetup, super.key});
  @override
  State<ByteBay> createState() => _ByteBayState();
}

class _ByteBayState extends State<ByteBay> {
  ThemeMode mode = ThemeMode.system;
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'ByteBay',
    debugShowCheckedModeBanner: false,
    theme: theme(Brightness.light),
    darkTheme: theme(Brightness.dark),
    themeMode: mode,
    home: Home(
      widget.store,
      (dark) => setState(() => mode = dark ? ThemeMode.light : ThemeMode.dark),
      onSetup: widget.onSetup,
    ),
  );
}

class Home extends StatefulWidget {
  final Store store;
  final ValueChanged<bool> toggle;
  final VoidCallback? onSetup;
  const Home(this.store, this.toggle, {this.onSetup, super.key});
  @override
  State<Home> createState() => _HomeState();
}

class _HomeState extends State<Home> with WidgetsBindingObserver {
  int selected = 0;
  Layout draft = Layout();
  void openStudio() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => Studio(store, draft, (restored) => draft = restored),
      ),
    );
  }

  Store get store => widget.store;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted && store.signedIn)
      perform(context, store.refresh);
  }

  void account() {
    if (!store.signedIn) {
      panel(context, Login(store));
      return;
    }
    panel(
      context,
      Builder(
        builder: (ctx) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            heading(ctx, 'Account'),
            Text(store.profile?['displayName'] ?? ''),
            Text(store.profile?['email'] ?? ''),
            space,
            FilledButton(
              onPressed: () async {
                Navigator.pop(ctx);
                setState(() => selected = 0);
                try {
                  await store.logout();
                } on ApiError {
                  if (mounted)
                    notice(
                      context,
                      'Signed out on this device. Server sign-out was not confirmed.',
                    );
                }
              },
              child: const Text('Sign out'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final dark = Theme.of(context).brightness == Brightness.dark;
      final index = store.signedIn ? selected : 0;
      return Scaffold(
        appBar: AppBar(
          title: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(
                Icons.bolt_rounded,
                color: Theme.of(context).colorScheme.primary,
                size: 30,
              ),
              const Text(
                'ByteBay',
                style: TextStyle(
                  fontWeight: FontWeight.w900,
                  letterSpacing: -1.2,
                ),
              ),
            ],
          ),
          centerTitle: false,
          actions: [
            IconButton(
              tooltip: 'Open 3D Studio',
              icon: const Icon(Icons.view_in_ar_outlined),
              onPressed: openStudio,
            ),
            IconButton(
              onPressed: () => widget.toggle(dark),
              tooltip: 'Change theme',
              icon: Icon(
                dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
              ),
            ),
            if (!store.preview)
              IconButton(
                onPressed: account,
                tooltip: store.signedIn ? 'Account' : 'Sign in',
                icon: const Icon(Icons.person_outline_rounded),
              ),
          ],
        ),
        body: SafeArea(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 880),
              child: Column(
                children: [
                  if (widget.onSetup != null && !store.signedIn)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              store.preview
                                  ? 'Offline preview'
                                  : (store.api as Gateway).base.origin,
                              style: const TextStyle(
                                fontWeight: FontWeight.bold,
                              ),
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          TextButton(
                            onPressed: widget.onSetup,
                            child: const Text('Store setup'),
                          ),
                        ],
                      ),
                    ),
                  Expanded(
                    child: IndexedStack(
                      index: index,
                      children: [
                        Catalog(store, openStudio),
                        if (store.signedIn) ...[
                          Shopping(store, bag: false),
                          Shopping(store, bag: true),
                          if (index == 3)
                            Orders(store)
                          else
                            const SizedBox.shrink(),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
        bottomNavigationBar: store.preview
            ? null
            : NavigationBar(
                selectedIndex: index,
                onDestinationSelected: (i) async {
                  if (i != 0 && !store.signedIn) {
                    await panel(context, Login(store));
                    if (!mounted || !store.signedIn) return;
                  }
                  if (!mounted) return;
                  setState(() => selected = i);
                  if (i == 1 || i == 2) await perform(context, store.refresh);
                },
                destinations: [
                  const NavigationDestination(
                    icon: Icon(Icons.storefront_outlined),
                    label: 'Shop',
                  ),
                  const NavigationDestination(
                    icon: Icon(Icons.favorite_outline),
                    label: 'Saved',
                  ),
                  NavigationDestination(
                    icon: Badge(
                      isLabelVisible: store.count > 0,
                      label: Text('${store.count}'),
                      child: const Icon(Icons.shopping_bag_outlined),
                    ),
                    label: 'Cart',
                  ),
                  const NavigationDestination(
                    icon: Icon(Icons.receipt_long_outlined),
                    label: 'Orders',
                  ),
                ],
              ),
      );
    },
  );
}
