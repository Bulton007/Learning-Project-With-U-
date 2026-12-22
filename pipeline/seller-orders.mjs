import assert from 'node:assert/strict'

// Use the real customer's same-origin session to prepare a fresh COD order.
export async function processOrder(admin, web, query) {
  const place = methodName => web.evaluate(async methodName => {
    async function request(path, method = 'GET', data) {
      const result = await fetch('/api/v1/' + path, {
        method, headers: { 'X-ByteBay-Client': 'web', 'Content-Type': 'application/json' },
        body: data && JSON.stringify(data),
      })
      if (!result.ok) throw new Error(path + ' HTTP ' + result.status)
      return result.json()
    }
    const [sku] = await request('catalog?search=NB-14')
    await request('cart/' + sku.sku_id, 'PUT', { previous: 0, quantity: 1 })
    const review = await request('checkout/quote', 'POST', {})
    const receipt = await request('checkout', 'POST', { quoteId: review.quote_id, recipient: 'Customer',
      address: 'Street 103', phone: '012345678', city: 'Phnom Penh', method: methodName })
    return receipt
  }, methodName)
  const { reference } = await place('cash_on_delivery')
  await query(`INSERT commerce.seller_roles(seller_id,account_id,role_name)
    SELECT s.id,a.id,'manager' FROM commerce.sellers s CROSS JOIN commerce.accounts a
    WHERE a.email='admin-test@example.test' AND s.name='Circuit Hub'`)
  await web.reload()
  await web.getByRole('button', { name: 'View order' }).click()
  const delivery = web.getByRole('dialog')
  await delivery.getByRole('button', { name: 'Request delivery time' }).click()
  await delivery.getByRole('button', { name: /Evening/i }).click()
  await delivery.getByRole('button', { name: 'Send time request' }).click()
  await delivery.getByText(/Requested · .*17:00/).waitFor()
  await web.keyboard.press('Escape')
  await admin.reload()
  await admin.getByLabel('Seller', { exact: true }).selectOption({ label: 'Circuit Hub' })
  await admin.getByRole('button', { name: 'Orders', exact: true }).click()
  await admin.getByLabel('Search orders').fill(reference)
  const row = admin.getByRole('button', { name: new RegExp(reference) })
  const dialog = admin.getByRole('dialog')
  async function advance(label, stage, field, value) {
    await row.click()
    await dialog.getByText('3,508,000 KHR', { exact: true }).waitFor()
    if (field) await dialog.getByLabel(field).fill(value)
    if (label === 'Record collection') await dialog.getByLabel('Cash amount (KHR)').fill('3508000')
    await dialog.getByRole('checkbox').check()
    assert.equal(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth && document.body.scrollWidth <= innerWidth), true)
    await dialog.getByRole('button', { name: label, exact: true }).click()
    await row.getByText(stage, { exact: true }).waitFor()
  }
  await admin.getByLabel('Delivery schedule', { exact: true }).selectOption('requests')
  await row.click()
  await dialog.getByRole('button', { name: 'Review time request' }).click()
  await dialog.getByRole('button', { name: 'Confirm delivery time' }).click()
  await admin.getByText(/Delivery time confirmed/).waitFor()
  await admin.getByLabel('Delivery schedule', { exact: true }).selectOption('all')
  await row.getByText(/Confirmed · .*17:00/).waitFor()
  await advance('Accept order', 'Accepted')
  await advance('Mark packed', 'Packed')
  await advance('Ship order', 'Shipped', 'Tracking reference', 'TRK-123')
  await advance('Confirm delivery', 'Delivered')
  await advance('Record collection', 'Collected', 'Cash receipt reference', 'RC-123')
  await web.reload()
  await web.getByRole('button', { name: 'View order' }).click()
  await web.getByText('Cash on delivery · paid').waitFor()
  await web.getByText(/Tracking TRK-123/).waitFor()
  await delivery.getByText(/Confirmed · .*17:00/).waitFor()
  await delivery.getByRole('button', { name: 'Return item' }).click()
  await delivery.getByLabel('Reason for return').fill('Screen flickers')
  await delivery.getByRole('button', { name: 'Submit return' }).click()
  await delivery.getByText('Awaiting seller review').waitFor()
  await web.keyboard.press('Escape')
  await admin.getByRole('button', { name: 'Item returns' }).click()
  for (const [label, stage] of [['Receive into hold', 'Inspect stock'], ['Keep on hold', 'Refund due']]) {
    await row.click()
    await dialog.getByText('Screen flickers', { exact: false }).waitFor()
    await dialog.getByRole('button', { name: label }).click()
    await dialog.getByLabel('Internal note').fill('TEST')
    await dialog.getByRole('checkbox').check()
    await dialog.getByRole('button', { name: label }).click()
    await row.getByText(stage, { exact: true }).waitFor()
  }

  const qr = await place('khqr')
  await web.reload()
  await web.getByLabel('Search payments').fill(qr.reference)
  await web.getByRole('button', { name: new RegExp(qr.reference + '.*Bakong KHQR') }).click()
  const payment = web.getByRole('dialog')
  const image = payment.getByRole('img', { name: /Scan this KHQR/ })
  await image.waitFor()
  assert.equal(await image.evaluate(async img => { await img.decode(); return img.naturalWidth }), 512)
  assert.equal(await payment.evaluate(d => d.scrollWidth <= d.clientWidth), true)
  await web.keyboard.press('Escape')
  await admin.getByRole('button', { name: 'Payments', exact: true }).click()
  await admin.getByLabel('Search payments').fill(qr.reference)
  await admin.getByRole('button', { name: new RegExp(qr.reference) }).click()
  assert.equal(await dialog.getByRole('img').count(), 0)
  // The fixture returns only 18,000 KHR for this 3,508,000 KHR order.
  await query(`UPDATE commerce.qr_sessions SET next_check=SYSUTCDATETIME() WHERE order_id='${qr.order_id}'`)
  await dialog.getByRole('button', { name: 'Verify payment' }).click()
  await dialog.getByText(/Needs review/).waitFor()
  await admin.keyboard.press('Escape')
}
