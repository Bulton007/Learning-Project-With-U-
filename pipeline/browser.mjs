import { phoneCode, readCode } from '../backend/services/commerce/tests/account-security.js'
import { processOrder } from './seller-orders.mjs'
import { guestShop } from './storefront.mjs'
import { productImages, demoInventory } from './product-images-browser.mjs'
import { manageInventory } from './operations.mjs'
import { dashboardCharts } from './dashboard-charts-browser.mjs'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

// Called only from the disposable SQL Server test, with both API processes running.
export async function browserAccounts(t, query) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
  t.after(() => browser.close())
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  context.setDefaultTimeout(10000)

  async function open(app, port) {
    const root = fileURLToPath(new URL('../' + app, import.meta.url))
    const server = await preview({ root, preview: { host: '127.0.0.1', port, strictPort: true } })
    t.after(() => server.close())
    const page = await context.newPage()
    if (app === 'web') await page.setViewportSize({ width: 375, height: 740 })
    await page.goto('http://127.0.0.1:' + port + '/dashboard')
    await page.waitForURL('**/login')
    return page
  }

  async function registerAndSignIn(page, email) {
    const password = randomBytes(24).toString('hex')
    await page.getByRole('link', { name: 'Create account' }).click()
    await page.getByLabel('Full name').fill('Test User')
    await page.getByLabel('Email address').fill(email)
    const field = page.getByLabel('Password', { exact: true })
    await field.fill(password)
    await page.getByLabel('Confirm password').fill('mismatch')
    const submit = page.getByRole('button', { name: 'Create account' })
    await submit.click()
    await page.getByText('Passwords don’t match.').waitFor()
    await page.getByLabel('Confirm password').fill(password)
    await submit.click()
    await page.waitForURL('**/login')
    assert.equal(await page.getByLabel('Email address').inputValue(), email)
    await field.fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await page.waitForURL('**/dashboard')
    await page.getByRole('button', { name: 'Send email code' }).click()
    await page.getByLabel('Email code', { exact: true }).fill(await readCode(email))
    await page.getByRole('button', { name: 'Verify email' }).click()
    await page.getByRole('button', { name: 'Verify email' }).waitFor({ state: 'hidden' })
    assert.equal(await page.evaluate(() => document.cookie), '')
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  }

  const web = await open('web', 4173)
  await productImages(browser)
  await demoInventory(browser)
  const shop = await context.newPage()
  await guestShop(shop)
  await registerAndSignIn(web, 'web-test@example.test')
  await web.reload()
  await web.getByRole('heading', { name: 'My dashboard' }).waitFor()
  await web.getByText('No orders yet.').waitFor()
  await web.getByRole('region', { name: 'Order status' }).getByText('No order history yet.').waitFor()
  await web.getByText('You haven’t saved any products yet.').waitFor()
  await query(`DECLARE @id uniqueidentifier = (SELECT id FROM commerce.accounts WHERE email='web-test@example.test');
    UPDATE commerce.orders SET customer_id=@id WHERE reference='BB-7291';
    INSERT commerce.saved_items(account_id,sku_id) SELECT @id,id FROM commerce.skus WHERE code='NB-14';`)
  await web.getByRole('button', { name: 'Refresh dashboard' }).click()
  await web.getByText('Circuit Hub · NB-14').waitFor()
  await web.getByRole('region', { name: 'Order value by month' }).locator('.analytics-detail').getByText('9,608,000 KHR').waitFor()
  await web.getByRole('button', { name: 'View order' }).click()
  const details = web.getByRole('dialog')
  await details.getByText('9,608,000 KHR', { exact: true }).waitFor()
  await details.getByText('2 returned · 1 cancelled').waitFor()
  await web.keyboard.press('Escape')
  await web.getByLabel('Filter orders').selectOption('Active')
  await web.getByText('No orders in this view.').waitFor()
  await web.getByLabel('Filter orders').selectOption('Returns')
  await web.getByRole('button', { name: /BB-7291/ }).waitFor()
  // A cookie alone cannot authenticate a form submission without our client header.
  assert.equal(await web.evaluate(async () =>
    (await fetch('/api/v1/auth/logout', { method: 'POST' })).status), 401)

  const admin = await open('admin', 4174)
  await registerAndSignIn(admin, 'admin-test@example.test')
  await admin.getByText('Staff access required').waitFor()
  assert.equal(await admin.getByText('Inventory dashboard').count(), 0)
  await query(`INSERT commerce.seller_roles(seller_id, account_id, role_name)
    SELECT s.id,a.id,'inventory' FROM commerce.sellers s CROSS JOIN commerce.accounts a
    WHERE a.email='admin-test@example.test' AND s.name IN ('Circuit Hub','Byte Works');
    INSERT commerce.purchase_orders(seller_id,warehouse_id,supplier_id,reference,expected_on)
      SELECT seller_id, warehouse_id, supplier_id, 'PO-TEST', expected_on FROM commerce.purchase_orders WHERE reference='PO-8101';
    INSERT commerce.purchase_lines(warehouse_id,purchase_id,position_id,ordered,unit_cost_khr)
      SELECT po.warehouse_id,po.id,d.position_id,12,2500000
      FROM commerce.purchase_orders po JOIN commerce.inventory_dashboard d ON d.warehouse_id=po.warehouse_id
      WHERE po.reference='PO-TEST' AND d.sku='NB-14';`)
  await admin.getByRole('button', { name: 'Check access again' }).click()
  await admin.getByRole('button', { name: 'Set up authenticator' }).click()
  await admin.getByText('Enter a setup key instead').click()
  const seed = await admin.locator('.account-secret').innerText()
  await admin.getByLabel('Authenticator code', { exact: true }).fill(phoneCode(seed))
  await admin.getByRole('button', { name: 'Confirm authenticator code' }).click()
  await admin.getByRole('button', { name: 'I saved my key' }).click()
  await admin.getByRole('heading', { name: 'Inventory dashboard' }).waitFor()
  const seller = admin.getByLabel('Seller', { exact: true })
  await seller.selectOption({ label: 'Byte Works' })
  await admin.getByText('No stock positions yet.').waitFor()
  await admin.getByRole('region', { name: 'Stock health' }).getByText('No stock positions in this selection.').waitFor()
  await seller.selectOption({ label: 'Circuit Hub' })
  await admin.getByLabel('Warehouse', { exact: true }).selectOption({ label: 'Phnom Penh · BKK1' })
  await admin.getByRole('region', { name: 'Warehouse supply' }).getByText('Phnom Penh · BKK1', { exact: true }).waitFor()
  await admin.getByRole('button', { name: /Incoming units.*12/ }).click()
  await admin.getByRole('button', { name: /NovaBook 14/ }).click()
  await admin.getByRole('dialog').getByText('PO-TEST').waitFor()
  await admin.getByRole('button', { name: 'Close' }).click()
  await admin.getByLabel('Stock status').selectOption('Out of stock')
  await admin.getByText('Arc Mouse').waitFor()
  assert.equal(await admin.getByText('NovaBook 14').count(), 0)
  await admin.getByLabel('Search product or SKU').fill('NB-14')
  await admin.getByText('No products match these filters.').waitFor()
  await admin.getByRole('button', { name: 'Clear filters' }).click()
  await admin.getByText('NovaBook 14').waitFor()
  await manageInventory(admin, query, shop)
  await processOrder(admin, web, query)
  await query(`DELETE FROM commerce.seller_roles WHERE account_id = (
    SELECT id FROM commerce.accounts WHERE email='admin-test@example.test')`)
  await admin.reload()
  await admin.getByText('Staff access required').waitFor()
  await admin.getByRole('button', { name: 'Sign out' }).click()
  await admin.waitForURL('**/login')
  await web.reload()
  await web.getByRole('heading', { name: 'My dashboard' }).waitFor()
  await web.getByRole('button', { name: 'Sign out' }).click()
  await web.waitForURL('**/login')
  await web.reload()
  await web.waitForURL('**/login')
  await dashboardCharts(browser)
}
