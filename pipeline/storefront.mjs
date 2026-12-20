import assert from 'node:assert/strict'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const fits = page => page.evaluate(() => document.body.scrollWidth <= innerWidth &&
  [...document.querySelectorAll('dialog[open]')].every(d => d.scrollWidth <= d.clientWidth))

export async function guestShop(page) {
  await page.goto('http://127.0.0.1:4173/')
  await button(page, 'View NovaBook 14 · NB-14').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('3 in stock').waitFor()
  assert.ok(await fits(page))
  await button(dialog, 'Add to cart').click()
  await page.waitForURL('**/login')
}

export async function shopForGPU(page) {
  await page.setViewportSize({ width: 375, height: 780 })
  await page.goto('http://127.0.0.1:4173/shop')
  const dialog = page.getByRole('dialog')
  await button(page, 'Search').click()
  await page.getByLabel('Search products').fill('GPU-99')
  await dialog.getByText('Aurora GPU').waitFor()
  await button(dialog, 'Search all products').click()
  await button(page, 'Filters').click()
  await dialog.getByLabel('Seller').selectOption({ label: 'Byte Works' })
  await dialog.getByLabel('Max price (KHR)').fill('760000')
  await dialog.getByLabel('In stock only').check()
  await button(dialog, 'Apply filters').click()
  await button(page, 'View Aurora GPU · GPU-99').click()
  await dialog.getByText('16 GB').waitFor()
  await dialog.getByText('2 in stock').waitFor()
  assert.ok(await fits(page))
  await button(dialog, 'Save Aurora GPU').click()
  await button(dialog, 'Unsave Aurora GPU').waitFor()
  await button(dialog, 'Add to cart').click()
  await dialog.getByText('Subtotal').waitFor()
  await button(dialog, 'Increase Aurora GPU').click()
  await dialog.getByText('1,520,000 KHR', { exact: true }).first().waitFor()
  assert.ok(await button(dialog, 'Increase Aurora GPU').isDisabled())
  assert.ok(await fits(page))
  await page.reload()
  await button(page, 'Wishlist').click()
  await dialog.getByText('Aurora GPU').waitFor()
  await button(dialog, 'Remove Aurora GPU').click()
  await dialog.getByText('Aurora GPU').waitFor({ state: 'hidden' })
  await page.keyboard.press('Escape')
  await button(page, 'Shopping cart').click()
  await dialog.getByText('1,520,000 KHR', { exact: true }).first().waitFor()
}

export async function inactiveListing(page) {
  await page.reload()
  await button(page, 'View NovaBook 14 · NB-14').waitFor()
  assert.equal(await button(page, 'View Aurora GPU · GPU-99').count(), 0)
  await button(page, 'Shopping cart').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByText('Listing inactive').waitFor()
  await dialog.getByText('0 KHR', { exact: true }).waitFor()
  await button(dialog, 'Remove Aurora GPU').click()
  await dialog.getByText('Your cart is empty.').waitFor()
  await page.close()
}
