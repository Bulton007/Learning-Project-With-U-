import assert from 'node:assert/strict'

// Use the real customer's same-origin session to prepare a fresh COD order.
export async function processOrder(admin, web, query) {
  const reference = await web.evaluate(async () => {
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
      address: 'Street 103', phone: '012345678', city: 'Phnom Penh', method: 'cash_on_delivery' })
    return receipt.reference
  })
  await query(`INSERT commerce.seller_roles(seller_id,account_id,role_name)
    SELECT s.id,a.id,'manager' FROM commerce.sellers s CROSS JOIN commerce.accounts a
    WHERE a.email='admin-test@example.test' AND s.name='Circuit Hub'`)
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
  await advance('Accept order', 'Accepted')
  await advance('Mark packed', 'Packed')
  await advance('Ship order', 'Shipped', 'Tracking reference', 'TRK-123')
  await advance('Confirm delivery', 'Delivered')
  await advance('Record collection', 'Collected', 'Cash receipt reference', 'RC-123')
  await web.reload()
  await web.getByRole('button', { name: 'View order' }).click()
  await web.getByText('Cash on delivery · paid').waitFor()
  await web.getByText(/Tracking TRK-123/).waitFor()
  await web.keyboard.press('Escape')
}
