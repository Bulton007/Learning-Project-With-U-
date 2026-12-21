// Curated CC0 Commons files. Use only reference images for recognized hardware
// types, never pretend a category picture is the seller's exact SKU.
export const mediaFiles = {
  laptop: 'Laptop image.jpg',
  desktop: 'Rosewill Gaming Case.png',
  gpu: 'Intel Arc Battlemage B580 Limited Edition.jpg',
  ram: 'SDRAM memory module.jpg',
  mouse: 'ComputerMouseCloseup.jpg',
  headset: 'Xbox One Chat Headset.jpg',
  monitor: 'Monitor of mac.jpg',
}

// No customer or listing identifiers are transmitted to Commons.
export function imageKind(item) {
  const label = [item.name, item.sku].filter(Boolean).join(' ').toLowerCase()
  if (item.category === 'laptop') return 'laptop'
  if (item.category === 'desktop') return 'desktop'
  if (item.category === 'accessory') {
    if (/\b(keyboard|orbit[ -]?(75|noir|mini))\b/.test(label)) return 'keyboard'
    if (/\bmouse\b/.test(label) && !/\b(pad|mat)\b/.test(label)) return 'mouse'
    if (/\b(headset|headphones)\b/.test(label)) return 'headset'
    if (/\bmonitor\b/.test(label)) return 'monitor'
  }
  if (item.category === 'component') {
    if (/\b(gpu|graphics card|rtx|gtx|radeon)\b/.test(label)) return 'gpu'
    if (/\b(ram|ddr[345]|memory kit)\b/.test(label)) return 'ram'
    if (/\b(case|chassis)\b/.test(label)) return 'desktop'
  }
  return null
}

// Match the original color artwork only when the keyboard name indicates it.
export function keyboardTone(item) {
  const label = [item.name, item.sku].filter(Boolean).join(' ').toLowerCase()
  if (/\b(carbon|noir|graphite|black)\b/.test(label)) return 1
  if (/\b(peach|cream)\b/.test(label)) return 2
  return 0
}

export function httpsImage(value) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

export function commonsUrl(kind) {
  const file = mediaFiles[kind]
  if (!file) return null
  return 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', titles: 'File:' + file, prop: 'imageinfo',
    iiprop: 'url', iiurlwidth: '640', format: 'json', formatversion: '2', origin: '*',
  })
}

export function commonsImage(data) {
  const info = data?.query?.pages?.[0]?.imageinfo?.[0]
  const url = httpsImage(info?.thumburl)
  if (!url) return null
  const parsed = new URL(url)
  if (!['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(parsed.hostname)) return null
  parsed.search = ''
  parsed.hash = ''
  return parsed.href
}

// One in-flight lookup per hardware type, successful responses last for the
// session; retry transient outages after two minutes instead of per card.
export function createImageResolver(fetcher = globalThis.fetch, now = Date.now) {
  const cache = new Map()
  return kind => {
    const url = commonsUrl(kind)
    if (!url) return Promise.resolve(null)
    const cached = cache.get(kind)
    if (cached && cached.until > now()) return cached.promise
    const entry = { until: Infinity }
    entry.promise = (async () => {
      try {
        const response = await fetcher(url, {
          credentials: 'omit', referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(6000),
        })
        if (!response.ok) return null
        return commonsImage(await response.json())
      } catch {
        return null
      }
    })().then(image => {
      if (!image) entry.until = now() + 120000
      return image
    })
    cache.set(kind, entry)
    return entry.promise
  }
}

export const resolveImage = createImageResolver()
