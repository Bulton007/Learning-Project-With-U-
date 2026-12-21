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
  hub: 'USB hub Gembird.jpg',
  cpu: 'Cpu 1.jpg',
  motherboard: 'Computer motherboard.jpg',
  storage: 'NVMe SSd.jpg',
  psu: 'Power supply.JPG',
  desk: 'Computer Desk at Narita Airport 1 (3545071396).jpg',
  chair: 'Chair, top view.png',
  component: 'Computer motherboard.jpg',
  accessory: 'Dualies.jpg',
  furniture: 'Computer Desk at Narita Airport 1 (3545071396).jpg',
}

// No customer or listing identifiers are transmitted to Commons.
export const categoryKinds = ['component', 'accessory', 'furniture']

export function imageKind(item) {
  const label = [item.name, item.sku].filter(Boolean).join(' ').toLowerCase()
  if (item.category === 'laptop') return 'laptop'
  if (item.category === 'desktop') return 'desktop'
  if (item.category === 'accessory') {
    if (/\b(keyboards?|orbit[ -]?(75|noir|mini))\b/.test(label)) return 'keyboard'
    if (/\b(mouse|mice)\b/.test(label) && !/\b(pad|mat)\b/.test(label)) return 'mouse'
    if (/\b(headsets?|headphones?)\b/.test(label)) return 'headset'
    if (/\b(monitor|display)\b/.test(label)) return 'monitor'
    if (/\b(hub|dock|docking station)\b/.test(label)) return 'hub'
    return 'accessory'
  }
  if (item.category === 'component') {
    if (/\b(gpu|graphics card|rtx|gtx|radeon)\b/.test(label)) return 'gpu'
    if (/\b(ram|ddr[345]|memory kit)\b/.test(label)) return 'ram'
    if (/\b(case|chassis)\b/.test(label)) return 'desktop'
    if (/\b(motherboard|mainboard|b[56]50|z[67]90)\b/.test(label)) return 'motherboard'
    if (/\b(ssd|nvme|solid[ -]state)\b/.test(label)) return 'storage'
    if (/\b(psu|power supply)\b/.test(label)) return 'psu'
    if (/\b(cpu|processor|ryzen|core i[3579]|core ultra)\b/.test(label)) return 'cpu'
    return 'component'
  }
  if (item.category === 'furniture') {
    if (/\b(chair|seat)\b/.test(label)) return 'chair'
    if (/\b(desk|table)\b/.test(label)) return 'desk'
    return 'furniture'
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
    iiprop: 'url|size', iiurlwidth: '500', format: 'json', formatversion: '2', origin: '*',
  })
}

// A known file redirect is also usable in an <img> without a metadata CORS request.
export function commonsFilePath(kind) {
  const file = mediaFiles[kind]
  return file ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' +
    encodeURIComponent(file.replaceAll(' ', '_')) + '?width=500' : null
}

export function commonsImage(data, kind) {
  const info = data?.query?.pages?.[0]?.imageinfo?.[0]
  // Small files may not have a thumbnail. Only use a bounded original.
  const small = Number(info?.width) > 0 && Number(info?.width) <= 500
    && Number(info?.size) > 0 && Number(info?.size) <= 1000000
  const url = httpsImage(info?.thumburl || (small ? info?.url : null))
  if (!url) return null
  const parsed = new URL(url)
  // Some Imageinfo responses use Special:FilePath or Special:Redirect/file.
  // Rebuild only from our fixed file map, not from an arbitrary redirect URL.
  if (parsed.hostname === 'commons.wikimedia.org' &&
      /^\/wiki\/Special:(FilePath|Redirect\/file)\//i.test(parsed.pathname)) return commonsFilePath(kind)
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
        return commonsImage(await response.json(), kind)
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
