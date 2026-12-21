// Controlled browser checks: no production account or database required.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'

const profile = {
  sub: 'test-user', email: 'chart@example.test', displayName: 'Chart Review',
  inventorySellers: [{ id: 'test-seller', name: 'ByteBay Demo', canManage: true, canStock: true, canFulfill: true }],
}
const warehouses = [
  { warehouse_id: 'a', code: 'PP', name: 'Phnom Penh', positions: 15, available: '135', low_stock: 3, out_of_stock: 2, incoming: '50' },
  { warehouse_id: 'b', code: 'SR', name: 'Siem Reap', positions: 5, available: '65', low_stock: 1, out_of_stock: 1, incoming: '20' },
]
const orders = [
  ['BB-001', 'Preparing', '2026-12-10T00:00:00Z', '3200000', 'NovaBook 14'],
  ['BB-002', 'Delivered', '2026-11-20T00:00:00Z', '420000', 'Orbit 75'],
  ['BB-003', 'Cancelled', '2026-11-05T00:00:00Z', '48000', 'Arc Mouse'],
  ['BB-004', 'Returned', '2026-10-03T00:00:00Z', '960000', 'Horizon 27 Monitor'],
].map(([reference, status, created_at, total_khr, description]) => ({
  order_id: reference, reference, status, created_at, total_khr, filtered_count: 4, items: [{ description }],
}))

export async function dashboardCharts(browser, adminOrigin = 'http://127.0.0.1:4174', webOrigin = 'http://127.0.0.1:4173', capture) {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  let summary = warehouses
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.route('**/api/v1/**', route => {
      const url = new URL(route.request().url())
      const path = url.pathname
      let json = []
      if (path.endsWith('/auth/me')) json = profile
      else if (path.endsWith('/insights')) {
        const days = Number(url.searchParams.get('days'))
        json = Array.from({ length: days }, (_, i) => ({
          day_key: '2026-11-' + String(i + 1).padStart(2,'0'),
          paid_khr: '12000', paid: 1, pending: 0, closed: 0,
          received: url.searchParams.get('warehouse') === 'b' ? '2' : '3', dispatched: '1',
        }))
      }
      else if (path.endsWith('/stock-summary')) json = summary
      else if (path.endsWith('/orders')) json = url.searchParams.get('view') === 'Active'
        ? orders.filter(order => order.status === 'Preparing') : orders
      return route.fulfill({ json })
    })
    await page.goto(adminOrigin + '/dashboard')
    const health = page.getByRole('region', { name: 'Stock health' })
    const supply = page.getByRole('region', { name: 'Warehouse supply' })
    await health.waitFor()
    assert.equal(await health.locator('.analytics-ring-inner strong').textContent(), '20')
    assert.equal(await health.locator('.analytics-ring-inner span').textContent(), 'positions')
    assert.match(await health.getByRole('button', { name: /In stock/ }).textContent(), /13/)
    assert.match(await supply.textContent(), /135/)
    assert.match(await supply.textContent(), /50/)
    await capture?.(page, 'admin-dashboard')
    await health.getByRole('button', { name: /Low stock/ }).click()
    assert.equal(await page.getByLabel('Stock status').inputValue(), 'Low stock')
    await page.getByLabel('Warehouse', { exact: true }).selectOption('b')
    await health.getByText('5', { exact: true }).waitFor()
    assert.match(await supply.textContent(), /Siem Reap/)
    assert.doesNotMatch(await supply.textContent(), /Phnom Penh/)
    await page.getByRole('button', { name: 'Movement history' }).click()
    await page.getByText('14 received', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Stock overview' }).click()
    summary = []
    await page.getByRole('button', { name: 'Refresh dashboard' }).click()
    await health.getByText('No stock positions in this selection.').waitFor()
    await supply.getByText('No warehouses in this selection.').waitFor()

    await page.goto(webOrigin + '/dashboard')
    const status = page.getByRole('region', { name: 'Order status' })
    const value = page.getByRole('region', { name: 'Order value by month' })
    await status.waitFor()
    assert.equal(await status.locator('.analytics-ring-inner strong').textContent(), '4')
    await value.getByText('4,628,000 KHR', { exact: true }).waitFor()
    await value.getByTitle('Original order value: 468,000 KHR').waitFor()
    await capture?.(page, 'customer-dashboard')
    await page.getByLabel('Filter orders').selectOption('Active')
    await status.getByText('All 4 orders', { exact: true }).waitFor()
    assert.equal(await status.locator('.analytics-ring-inner strong').textContent(), '4')
    await page.getByRole('button', { name: /BB-002/ }).waitFor({ state: 'hidden' })
    await page.setViewportSize({ width: 375, height: 812 })
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    await status.scrollIntoViewIfNeeded()
    await capture?.(page, 'customer-dashboard-phone')
    await page.getByRole('button', { name: 'Light mode' }).click()
    assert.ok(await page.evaluate(() => !document.documentElement.classList.contains('dark')))
    await page.getByRole('button', { name: 'Spending', exact: true }).click()
    await page.getByText('84,000 KHR', { exact: true }).waitFor()
    await page.getByRole('button', { name: '30 days' }).click()
    await page.getByText('360,000 KHR', { exact: true }).waitFor()
    assert.equal(await page.locator('.ins-plot button').count(), 30)
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
  try {
    await dashboardCharts(browser, undefined, undefined, process.env.CHART_SCREENSHOTS
      ? (page, name) => page.screenshot({ path: process.env.CHART_SCREENSHOTS + '/' + name + '.png' })
      : undefined)
    console.log('Dashboard chart browser checks passed.')
  } finally {
    await browser.close()
  }
}
