export async function submit(path, body) {
  const response = await fetch('/api/v1/' + path, {
    method: 'POST', mode: 'same-origin', cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    headers: { 'X-ByteBay-Client': 'web', 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  if (!response.ok) throw Object.assign(new Error('Request failed'), { status: response.status })
  return response.json()
}

export function destination(data) {
  return {
    recipient: data.recipient.trim(),
    phone: data.phone.replace(/[ ()-]/g, ''),
    address: data.address.trim(),
    city: data.city.trim(),
  }
}

export function deliveryError({ recipient, phone, address, city }) {
  if (!recipient || !address || !city) return 'Enter a recipient, street address and city or province.'
  if (!/^\+?[0-9]{8,15}$/.test(phone)) return 'Enter a phone number with 8 to 15 digits.'
  return ''
}

// The prototype deliberately encodes plain text only, without merchant or order data.
export const previewText = amount => 'ByteBay demo only. No payment. ' + amount + ' KHR'
