// Tokens stay in HttpOnly cookies. The server requires this non-simple header
// on cookie-authenticated requests and never uses it to decide staff access.
export async function authRequest(client, action, data) {
  const response = await fetch('/api/v1/auth/' + action, {
    method: action === 'me' ? 'GET' : 'POST',
    mode: 'same-origin',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: {
      'X-ByteBay-Client': client,
      ...(data && { 'Content-Type': 'application/json' }),
    },
    body: data && JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw Object.assign(new Error('Account request failed'), { status: response.status })
  if (['mfa/setup', 'mfa/confirm'].includes(action)) return response.json()
  if (action !== 'me') {
    if (response.status !== 204) throw new Error('Unexpected response')
    return
  }
  const profile = await response.json()
  if (!profile?.sub || !Array.isArray(profile.inventorySellers)) throw new Error('Invalid profile')
  return profile
}

export function messageFor(error) {
  switch (error.status) {
    case 400: return 'Check the email, name and password, then try again.'
    case 401: return 'The email or password is incorrect.'
    case 429: return 'Too many attempts. Wait one minute and try again.'
    default: return 'We couldn’t reach ByteBay. Check your connection and try again.'
  }
}
