# ByteBay for Android and iOS

The Flutter client uses the [Spring Boot contract](../api/README.md). Browse
and search without signing in. Open a product to see stock, specs, wishlist
and cart controls. The Orders tab shows shipment status, tracking and
cancellation for eligible orders. Expand **Order analytics** on the first page
to see a status donut and monthly original order values for the most recent
25 orders. Values include original delivery fees and do not subtract returns or
cancellations. Checkout accepts cash on delivery and
[direct Bakong KHQR](../docker/BAKONG.md) when configured. Select KHQR at
review to generate the code. Use a second device or import a screenshot in
a supported banking app. Return to the app for verification or reopen the
payment in **Orders → Transaction history**.

Product images prioritize seller-provided HTTPS URLs. Missing or broken images
use the same labeled [Commons reference previews and offline fallbacks](../shared/catalog/README.md)
as the web shop. The Orbit 75 keyboard is rendered on-device: drag to rotate, lift or assemble
the keycaps, reset the angle, and choose among three color themes. The animation
respects the device's reduced-motion setting. For local test inventory, run
the [optional demo seed](../docker/README.md#optional-demo-store) on the development machine.

## 3D Studio

Open **3D Studio** on the shop banner or use the cube icon in the top bar.
The editor works offline and does not require an account. Drag the PC to
orbit, pinch to zoom and double-tap to reset the view. Select a part and
scroll to its three options. **Explode** separates the assembly. Pause the
effects or use the device's reduced motion setting for a static preview.

The eight-slot builder checks the modeled socket, memory family, board size,
graphics card clearance, cooler limits and PSU capacity. **Apply compatible
parts** prefers keeping the last choice. Verify real components against the
manufacturer's specifications before ordering.

**Setup designer** includes the custom PC by default. Select a prebuilt
tower to replace the PC estimate. Choose **Top** to move the desk and
equipment from above. Drag the desk to move the equipment with it.
Use **PC left** or **PC right** to return to a preset arrangement. Hidden
items are excluded from the total.

Save replaces a single design on this device. Load restores the selections,
positions, rotations and lighting. Anyone using the same installation can
load it. No credentials, customer information or prices are saved with it.

The total uses illustrative preset prices in KHR. **Check store** searches
the first 48 in-stock results per model, sorted by price. Tap an exact
name and category match to review the seller's product. Only real listings
can enter the cart. Checkout obtains a fresh server quote.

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
The renderer uses Flutter canvas geometry. Android and iOS share the Dart code.
