// Network-isolated image coverage for the existing commerce browser suite.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { demoProducts } from '../backend/services/commerce/db/demo-catalog.js'

const media = name => readFileSync(new URL('../shared/catalog/media/' + name + '.webp', import.meta.url))
const rows = [
  ['laptop', 'NovaBook 14', 'NB-14'],
  ['component', 'Aurora GPU', 'GPU-99'],
  ['accessory', 'Orbit 75', 'KEY-01'],
  ['accessory', 'Arc Mouse', 'MS-02', 'https://images.example.test/missing.webp'],
  ['accessory', 'Aero Headset', 'HS-01', 'https://images.example.test/seller.webp'],
  ['accessory', 'USB-C Hub', 'HUB-01'],
  ['component', 'Ryzen 7 7700', 'CPU-01', 'https://images.example.test/slow.webp'],
  ['accessory', 'Mouse pad', 'PAD-01'],
  ['furniture', 'Gaming desk', 'DESK-01'],
].map(([category, name, sku, image_url], i) => ({
  category, name, sku, image_url, sku_id: String(i), seller: 'Circuit Hub',
  seller_id: 'test-seller', available: '5', price_khr: '420000', total: 9, active: true,
}))

export async function productImages(browser, origin = 'http://127.0.0.1:4173') {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const requests = [], errors = []
  let releaseSeller, releaseRemote
  const sellerLoaded = new Promise(resolve => { releaseSeller = resolve })
  const remoteLoaded = new Promise(resolve => { releaseRemote = resolve })
  page.on('pageerror', error => errors.push(error.message))
  try {
    await page.route('**/api/v1/**', route => {
      const path = new URL(route.request().url()).pathname
      if (path.includes('/auth/')) return route.fulfill({ status: 401, json: {} })
      const detail = path.match(/catalog\/(\d+)$/)
      return route.fulfill({ json: detail ? rows.filter(row => row.sku_id === detail[1]) : path.endsWith('/options') ? [] : rows })
    })
    await page.route('https://commons.wikimedia.org/w/api.php?**', route => {
      const title = new URL(route.request().url()).searchParams.get('titles')
      requests.push(title)
      const file = { 'File:Laptop image.jpg': 'lap', 'File:ComputerMouseCloseup.jpg': 'mouse' }[title]
      const headers = { 'Access-Control-Allow-Origin': '*' }
      return file ? route.fulfill({ headers, json: { query: { pages: [{ imageinfo: [
        { thumburl: 'https://thumb.wikimedia.org/' + file + '.webp' },
      ] }] } } }) : route.fulfill({ status: 503, headers })
    })
    await page.route('https://commons.wikimedia.org/wiki/Special:FilePath/**', route => {
      const url = new URL(route.request().url())
      assert.equal(url.searchParams.get('width'), '500')
      if (url.pathname.includes('USB_hub_Gembird')) return route.fulfill({contentType: 'image/webp', body: media('headset')})
      return route.abort()
    })
    await page.route('https://thumb.wikimedia.org/**', async route => {
      const file = new URL(route.request().url()).pathname.slice(1, -5)
      if (file === 'lap') await remoteLoaded
      return route.fulfill({ contentType: 'image/webp', body: media(file) })
    })
    await page.route('https://images.example.test/**', async route => {
      if (route.request().url().endsWith('/missing.webp')) return route.abort()
      if (route.request().url().endsWith('/slow.webp')) await sellerLoaded
      return route.fulfill({ body: media('headset'), contentType: 'image/webp' })
    })
    await page.goto(origin + '/shop')
    const card = label => page.getByRole('button', { name: label, exact: true })
    await card('View NovaBook 14 · NB-14').waitFor()
    const visible = locator => locator.locator('img[data-visible="true"]')
    const src = async locator => {
      const image = visible(locator)
      await image.waitFor()
      assert.ok(await image.evaluate(img => img.complete && img.naturalWidth > 0))
      return image.getAttribute('src')
    }
    const laptop = card('View NovaBook 14 · NB-14')
    const cpu = card('View Ryzen 7 7700 · CPU-01')
    await cpu.scrollIntoViewIfNeeded()
    assert.match(await src(cpu), /gpu-/)
    assert.equal(await cpu.getByText('Category preview', { exact: true }).count(), 1)
    await laptop.scrollIntoViewIfNeeded()
    assert.match(await src(laptop), /lap-/) // remote thumbnail is still pending
    releaseRemote()
    await laptop.locator('img[data-visible="true"][src="https://thumb.wikimedia.org/lap.webp"]').waitFor()
    assert.equal(await src(laptop), 'https://thumb.wikimedia.org/lap.webp')
    const mouse = card('View Arc Mouse · MS-02')
    await mouse.scrollIntoViewIfNeeded()
    await mouse.locator('img[data-visible="true"][src="https://thumb.wikimedia.org/mouse.webp"]').waitFor()
    assert.match(await src(card('View Orbit 75 · KEY-01')), /orbit-lilac/)
    assert.match(await src(card('View Aurora GPU · GPU-99')), /gpu-/)
    const headset = card('View Aero Headset · HS-01')
    await headset.scrollIntoViewIfNeeded()
    await headset.locator('img[data-visible="true"][src="https://images.example.test/seller.webp"]').waitFor()
    assert.equal(await src(headset), 'https://images.example.test/seller.webp')
    const hub = card('View USB-C Hub · HUB-01')
    await hub.scrollIntoViewIfNeeded()
    await hub.locator('img[data-visible="true"][src*="Special:FilePath/USB_hub_Gembird"]').waitFor()
    assert.match(await src(hub), /Special:FilePath\/USB_hub_Gembird\.jpg\?width=500/)
    const pad = card('View Mouse pad · PAD-01')
    await pad.scrollIntoViewIfNeeded()
    assert.match(await src(pad), /headset-/)
    assert.equal(await pad.getByText('Category preview', { exact: true }).count(), 1)
    const desk = card('View Gaming desk · DESK-01')
    await desk.scrollIntoViewIfNeeded()
    assert.match(await src(desk), /room-/)
    assert.equal(await desk.getByText('Category preview', { exact: true }).count(), 1)
    releaseSeller()
    await cpu.locator('img[data-visible="true"][src="https://images.example.test/slow.webp"]').waitFor()
    assert.equal(await src(cpu), 'https://images.example.test/slow.webp')
    assert.equal(await cpu.getByText('Category preview', { exact: true }).count(), 0)
    assert.equal(requests.includes('File:Xbox One Chat Headset.jpg'), false)
    const board = page.getByRole('img', { name: /3D Orbit 75 keyboard/ })
    await board.scrollIntoViewIfNeeded()
    await page.waitForFunction(() => {
      const c = document.querySelector('canvas.keyboard-canvas')
      return c && c.width > 300 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v, i) => i % 4 === 3 && v > 0)
    })
    const frame = () => board.evaluate(c => c.toDataURL())
    const changed = old => page.waitForFunction(before => document.querySelector('canvas.keyboard-canvas').toDataURL() !== before, old)
    let before = await frame()
    await card('Carbon lime').click()
    await changed(before)
    assert.equal(await card('Carbon lime').getAttribute('aria-pressed'), 'true')
    before = await frame()
    await card('Peach cream').click()
    await changed(before)
    before = await frame()
    await page.getByRole('button', { name: 'Lift keys', exact: true }).click()
    await changed(before)
    assert.equal(await card('Assemble').getAttribute('aria-pressed'), 'true')
    before = await frame()
    await board.focus()
    await page.keyboard.press('ArrowRight')
    await changed(before)
    before = await frame()
    const bounds = await board.boundingBox()
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    await page.mouse.down()
    await page.mouse.move(bounds.x + bounds.width * .7, bounds.y + bounds.height * .4, { steps: 5 })
    await page.mouse.up()
    await changed(before)
    await card('Assemble').click()
    await page.getByRole('button', { name: 'Reset keyboard view' }).click()
    assert.equal(await card('Lift keys').getAttribute('aria-pressed'), 'false')
    await card('View NovaBook 14 · NB-14').click()
    await page.getByRole('dialog').getByText('Reference image', { exact: true }).waitFor()
    assert.equal(requests.filter(title => title === 'File:Laptop image.jpg').length, 1)
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.evaluate(() => window.scrollTo(0, 0))
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
  } finally {
    releaseSeller()
    releaseRemote()
    await context.close()
  }
}

// Exercise the demo fixture using the same catalog envelope and paging as the API.
// SQL-side persistence is verified independently by the commerce integration test.
export async function demoInventory(browser, origin = 'http://127.0.0.1:4173') {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  let seeded = false
  try {
    await page.route('**/api/v1/**', route => {
      const url = new URL(route.request().url())
      if (url.pathname.includes('/auth/')) return route.fulfill({ status: 401, json: {} })
      if (url.pathname.endsWith('/options')) return route.fulfill({ json: [] })
      const category = url.searchParams.get('category')
      const items = seeded ? demoProducts.filter(p => !category || p.category === category) : []
      const offset = Number(url.searchParams.get('offset') || 0), limit = Number(url.searchParams.get('limit') || 12)
      return route.fulfill({ json: items.slice(offset, offset + limit).map(p => ({
        ...p, sku_id: p.code, sku: p.code, available: p.units, price_khr: p.priceKhr,
        seller: 'ByteBay Demo (local test)', seller_id: 'demo', total: items.length, active: true,
      })) })
    })
    await page.route('https://commons.wikimedia.org/**', route => route.abort())
    await page.goto(origin + '/shop')
    await page.getByText('No active products in the store yet.').waitFor()
    await page.getByRole('button', { name: 'Desktops', exact: true }).click()
    await page.getByText('No active listings in Desktops yet.').waitFor()
    seeded = true
    await page.reload()
    await page.getByRole('heading', { name: 'All products (18)' }).waitFor()
    assert.equal(await page.locator('.product-grid > *').count(), 12)
    await page.getByRole('button', { name: 'Desktops', exact: true }).click()
    await page.getByRole('heading', { name: 'Desktops (2)' }).waitFor()
    assert.equal(await page.locator('.product-grid > *').count(), 2)
    await page.locator('.product-grid img[data-visible="true"]').first().waitFor()
    await page.getByRole('button', { name: 'All products', exact: true }).click()
    await page.getByRole('heading', { name: 'All products (18)' }).waitFor()
    await page.getByRole('button', { name: /next/i }).click()
    await page.waitForFunction(() => document.querySelector('.product-grid').children.length === 6)
  } finally {
    await context.close()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
  try {
    await productImages(browser)
    await demoInventory(browser)
    console.log('Product image, keyboard and demo catalog browser checks passed.')
  } finally {
    await browser.close()
  }
}
