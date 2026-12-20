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
    assert.equal(await page.evaluate(() => document.cookie), '')
    assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  }

  const web = await open('web', 4173)
  await registerAndSignIn(web, 'web-test@example.test')
  await web.reload()
  await web.getByRole('heading', { name: 'My dashboard' }).waitFor()
  // A cookie alone cannot authenticate a form submission without our client header.
  assert.equal(await web.evaluate(async () =>
    (await fetch('/api/v1/auth/logout', { method: 'POST' })).status), 401)

  const admin = await open('admin', 4174)
  await registerAndSignIn(admin, 'admin-test@example.test')
  await admin.getByText('Staff access required').waitFor()
  assert.equal(await admin.getByText('Inventory dashboard').count(), 0)
  await query(`INSERT commerce.seller_roles(seller_id, account_id, role_name)
    SELECT s.id,a.id,'inventory' FROM commerce.sellers s CROSS JOIN commerce.accounts a
    WHERE a.email='admin-test@example.test' AND s.name='Circuit Hub'`)
  await admin.getByRole('button', { name: 'Check access again' }).click()
  await admin.getByRole('heading', { name: 'Inventory dashboard' }).waitFor()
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
}
