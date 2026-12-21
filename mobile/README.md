# ByteBay for Android and iOS

The Flutter client uses the [Spring Boot contract](../api/README.md). Browse
and search without signing in. Open a product to see stock, specs, wishlist
and cart controls. The Orders tab shows shipment status, tracking and
cancellation for eligible orders. Checkout accepts cash on delivery and
[direct Bakong KHQR](../docker/BAKONG.md) when configured. Select KHQR at
review to generate the code. Use a second device or import a screenshot in
a supported banking app. Return to the app for verification or reopen the
payment in **Orders → Transaction history**.

## Android emulator on Windows

Use Flutter 3.50.3 stable, the Android SDK and a running Android Studio emulator.
Use `flutter doctor` to check the Android toolchain. Start the gateway on the
host at port 8090. With the microservices launcher from PR #13 and Docker
Desktop running, execute these commands in PowerShell from the repository root.

```powershell
npm ci
npm run dev:up
cd mobile
flutter pub get
flutter devices
flutter run
```

If the API is already running, start at `cd mobile`. If several devices are
listed, use `flutter run -d` followed by the emulator ID. The Android emulator
uses the host loopback alias `10.0.2.2`. On macOS an iOS Simulator uses
`127.0.0.1` and requires Xcode. A new store can be empty until a seller lists
products and receives stock in admin. Pull down to refresh.

## Physical devices and deployment

For a physical phone set the HTTPS origin of a reachable ByteBay gateway,
without a path. Replace the example below with your development server.

```sh
flutter run --dart-define=API_ORIGIN=https://shop.example.com
```

Release mode requires an HTTPS origin. Android only allows the local HTTP
exceptions in debug. The client adds `/api/v1/` and sends a bearer token on
private operations. Tokens stay in memory and a new process needs sign-in.
The client never sends an account ID, prices or totals to checkout. If an
order response is lost, retry from the same dialog with the original quote
or check Orders before starting another checkout. The release signing keys
and production endpoints are intentionally outside this project.

## Tests

```sh
flutter analyze
flutter test
flutter build apk --debug
```

The [mobile workflow](../.github/workflows/mobile.yml) runs these checks on
Linux. The debug APK is intended for an emulator with access to the local
gateway. Widget tests use controlled responses and never place real orders.
The web design studio is separate from these native shopping screens.
