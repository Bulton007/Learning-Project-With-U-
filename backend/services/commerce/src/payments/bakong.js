import sdk from 'bakong-khqr'
import QRCode from 'qrcode'

const origins = {
  sit: 'https://sit-api-bakong.nbc.org.kh',
  production: 'https://api-bakong.nbc.org.kh',
}

// Only the orders process supplies the credentials and the persisted lookup ID.
export function bakong(env = process.env, send = fetch) {
  const { BAKONG_MODE: mode, BAKONG_TOKEN: token, BAKONG_ACCOUNT: account,
    BAKONG_MERCHANT_ID: id, BAKONG_BANK: bank, BAKONG_NAME: name, BAKONG_CITY: city } = env
  if (!mode || mode === 'off') return null
  if (!Object.hasOwn(origins, mode) || !token?.trim() || !/^[^@\s]+@[^@\s]+$/.test(account || '') ||
      account.length > 32 || ![id, bank, name, city].every(s => s?.trim())) {
    throw new Error('Incomplete Bakong merchant configuration')
  }
  const khqr = new sdk.BakongKHQR()
  function generate(bill, amount, expires) {
    const merchant = new sdk.MerchantInfo(account, name, city, id, bank, {
      currency: sdk.khqrData.currency.khr, amount, billNumber: bill, expirationTimestamp: expires,
    })
    const { status, data } = khqr.generateMerchant(merchant)
    if (status?.code !== 0 || !data?.qr || !/^[a-f0-9]{32}$/.test(data.md5)) {
      throw new Error('Invalid Bakong merchant configuration')
    }
    return data
  }
  // Validate before allowing a cart to reserve stock.
  generate('BYTEBAY', 1000, Date.now() + 900000)
  return {
    mode, account,
    async issue(row) {
      const { qr, md5 } = generate(row.transaction_id, Number(row.amount_khr), row.expires_at.getTime())
      const png = await QRCode.toBuffer(qr, { width: 512, margin: 4, errorCorrectionLevel: 'M' })
      return { outcome: 'issued', image: png.toString('base64'), lookup: md5 }
    },
    async check(row) {
      const response = await send(origins[mode] + '/v1/check_transaction_by_md5', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ md5: row.lookup_id }),
      })
      if (!response.ok) throw new Error('Bakong unavailable')
      return evaluate(await response.json(), row)
    },
  }
}

export function evaluate(result, row) {
  const { responseCode, errorCode, responseMessage, data } = result ?? {}
  // A timeout, expired token or unfamiliar error is never proof of nonpayment.
  if (responseCode === 1 && errorCode === 1 && data === null &&
      /^(Transaction could not be found\. Please check and try again\.|Transaction failed\.)$/i.test(responseMessage)) {
    return { outcome: row.seconds_left <= -120 && !row.reviewed ? 'voided' : 'pending' }
  }
  if (responseCode !== 0 || !data) throw new Error('Unrecognized Bakong response')
  if (data.toAccountId !== row.merchant || data.currency !== 'KHR' ||
      !Number.isSafeInteger(data.amount) || String(data.amount) !== row.amount_khr ||
      typeof data.hash !== 'string' || !/^[a-f0-9]{64}$/i.test(data.hash)) return { outcome: 'review' }
  return { outcome: 'paid', hash: data.hash.toLowerCase() }
}
