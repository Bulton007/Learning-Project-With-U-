# Direct Bakong KHQR

Cash on delivery works without a merchant account. To offer Bakong KHQR, configure the **orders** service with merchant credentials from your bank and an access token for the matching Bakong environment. ByteBay uses one receiving merchant for a whole cart. Seller shares are accounting views. There are no automated payouts, refunds or foreign exchange.

## Windows development

Use a separate test installation, test merchant and test database. Run `npm ci` from the repository root before setting any secrets. In PowerShell set the following values in the current session. Replace the example merchant fields with the registered SIT values. Never paste the token into chat, source code or a client app.

```powershell
$env:BAKONG_MODE = 'sit'
$env:BAKONG_ACCOUNT = 'your_merchant@devb'
$env:BAKONG_MERCHANT_ID = 'your-merchant-id'
$env:BAKONG_BANK = 'Your Bank'
$env:BAKONG_NAME = 'ByteBay'
$env:BAKONG_CITY = 'PHNOM PENH'
$secret = Read-Host 'Bakong SIT token' -AsSecureString
$env:BAKONG_TOKEN = [Net.NetworkCredential]::new('', $secret).Password
try {
  npm run dev:up
} finally {
  Remove-Item Env:BAKONG_TOKEN -ErrorAction SilentlyContinue
  Remove-Variable secret
}
```

Docker Desktop must be running. The launcher applies the SQL migration and recreates the services. Use `npm run dev:web` and `npm run dev:admin` in fresh terminals. The [Flutter emulator](../mobile/README.md) uses the same gateway. Restrict Docker access because container environment variables are visible to operators. Keep the same merchant and mode for outstanding transactions. Rotate expired tokens by recreating the orders service with the replacement token.

## Test a payment

1. Add an in-stock product to a signed-in cart. At review select **Bakong KHQR · Test only**. The method appears for totals from 100 through 9,999,999,999,999 KHR when configured.
2. Check the amount, bill number and merchant with your SIT banking tools. Complete a test transfer. Returning to Flutter triggers another check. The web and mobile clients can reopen pending codes from **Transaction history**.
3. In admin, choose the seller and open **Payments** as a manager. Search by order reference or bill number. Check the status and seller share. **Verify payment** requests a server check. It cannot override a bank result. Fulfillment starts after confirmation. Never collect cash again for prepaid orders.
4. Test an unpaid checkout. A code expires 15 minutes after placing the order. An unused reservation can be released after expiry. For an issued code the server waits two additional minutes for settlement and requires a recognized negative bank response before releasing stock. Do not pay a second time if a payment is uncertain.

The orders service signs in to the [Bakong transaction lookup](https://bakong.nbc.gov.kh/download/KHQR/integration/QR%20Payment%20Integration.pdf) with a bearer token. The [KHQR SDK](https://bakong.nbc.gov.kh/en/download/KHQR/integration/KHQR%20SDK%20Document.pdf) supplies the dynamic merchant QR and lookup ID. The database binds them to one order and checks bank reference uniqueness. The service compares the reported destination, integer amount and KHR currency. It stores no payer account. The payment worker runs every 15 seconds even when the screen is closed. A short lease coalesces simultaneous checks.

**Needs review** means fulfillment remains blocked. Check the transfer in the merchant statement and contact your bank for uncertain or mismatched credits. Correct credentials or connectivity and recheck. Only a matching bank result can settle the order. Unresolved exceptions require operator reconciliation. There is no automatic refund or manual paid override.

## Going live

The default mode is `off`. Use `production` only with a separate production database, registered production merchant, secure runtime secret injection, TLS and verified banking limits. Sandbox transactions must never be used to ship real goods. Confirm successful, declined, pending and duplicate payment behavior with your bank first. CI uses a disposable SQL Server and simulated bank responses. Its test fixture is excluded from the service image.
