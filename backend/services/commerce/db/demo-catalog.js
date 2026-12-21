// Sample listings from the supplied ByteBay concept, plus a few catalog
// examples to exercise pagination, every category, and reference image types.
// No image_url is fabricated: clients request the matching labeled reference.
export const DEMO_SELLER_ID = 'bbda7000-0000-4000-8000-000000000001'
export const DEMO_SELLER = 'ByteBay Demo (local test)'
export const demoProducts = [
  ['DEMO-PC-03', 'Studio PC', 'desktop', 4280000, 12, 24, { Memory: '32 GB', Storage: '1 TB SSD' }],
  ['DEMO-PC-04', 'Studio PC Ice', 'desktop', 5900000, 4, 24, { Memory: '64 GB', Storage: '2 TB SSD' }],
  ['DEMO-NB-14', 'NovaBook 14', 'laptop', 3200000, 0, 24, { Memory: '16 GB', Storage: '1 TB SSD' }],
  ['DEMO-NB-16', 'NovaBook 16', 'laptop', 4500000, 6, 24, { Memory: '32 GB', Storage: '1 TB SSD' }],
  ['DEMO-KB-75', 'Orbit 75 Lilac frost', 'accessory', 420000, 11, 24, { Layout: '75%', Connection: 'Wireless / USB-C' }],
  ['DEMO-KB-76', 'Orbit Noir', 'accessory', 385000, 8, 24, { Layout: '75%', Connection: 'USB-C' }],
  ['DEMO-MS-02', 'Arc Mouse', 'accessory', 48000, 12, 12, { Connection: 'Wireless' }],
  ['DEMO-HS-15', 'Aero Wireless Headset', 'accessory', 460000, 7, 12, { Connection: 'Wireless' }],
  ['DEMO-RM-21', 'Core DDR5 Kit', 'component', 360000, 5, 36, { Capacity: '2 × 16 GB DDR5' }],
  ['DEMO-GC-07', 'Aero RTX 5070', 'component', 2830000, 4, 36, { Memory: '12 GB GDDR7' }],
  ['DEMO-CPU-01', 'Ryzen 5 7600 Processor', 'component', 760000, 7, 24, { Socket: 'AM5' }],
  ['DEMO-MB-01', 'Axis B650 Motherboard', 'component', 645000, 5, 24, { Socket: 'AM5', Memory: 'DDR5' }],
  ['DEMO-SSD-01', 'Swift 1 TB NVMe SSD', 'component', 280000, 14, 36, { Capacity: '1 TB' }],
  ['DEMO-PSU-01', 'Volt 750 W Power Supply', 'component', 395000, 6, 36, { Power: '750 W' }],
  ['DEMO-MON-01', 'Horizon 27 Monitor', 'accessory', 950000, 9, 24, { Display: '27 in / 1440p' }],
  ['DEMO-HUB-01', 'Link USB-C Hub', 'accessory', 128000, 15, 12, { Connection: 'USB-C' }],
  ['DEMO-DESK-01', 'Studio Gaming Desk', 'furniture', 720000, 6, 12, { Width: '140 cm' }],
  ['DEMO-CHAIR-01', 'Arc Gaming Chair', 'furniture', 615000, 5, 12, { Type: 'Adjustable' }],
].map(([code, name, category, priceKhr, units, warrantyMonths, specs]) =>
  ({ code, name, category, priceKhr, units, warrantyMonths, specs }))
