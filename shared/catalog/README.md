# Product reference images

The web and Flutter image components use the same order of preference:

1. Seller-provided HTTPS image URL.
2. A Wikimedia Commons Imageinfo API thumbnail for a recognized hardware type.
3. On web, the known Commons file redirect when the metadata request or returned thumbnail fails.
4. Bundled type or category reference artwork from ByteBay Studio, and a category icon while the first preview loads.

The web keeps a decoded fallback visible while other sources load; the seller photo takes priority only after it has loaded. A five-second seller-image timeout allows the reference lookup to proceed without blocking the listing. The reference art stays visible even if both external image requests are unavailable.

Keyboard listings use the original Orbit 75 render rather than an external
keyboard photo; the storefront banner exposes all three original colors.
Common hardware types have individual references; additional products use
explicitly labeled **Category preview** artwork, rather than presenting an
unrelated reference as the seller's product. References and category previews
do not identify an exact seller model, variant, brand or price. The catalog data and 3D Studio remain unchanged.

The metadata request uses a fixed file title and no authentication, cookies,
product identifiers, search terms or seller/customer data. Both clients reuse
lookups by hardware type for the session and retry a failed lookup after two
minutes. Successful thumbnails are restricted to Wikimedia's HTTPS image hosts or a
known Commons file redirect reconstructed from the curated file map.
The clients request the [supported 500 px thumbnail width](https://www.mediawiki.org/wiki/Common_thumbnail_sizes).
The ordinary image request goes to the image host. Bundled artwork is available
offline; no API key or additional backend deployment is required.

## Commons reference files

These files are available under the [CC0 dedication](https://creativecommons.org/publicdomain/zero/1.0/).
The source pages document the images and their provenance.

| Type | Source |
| --- | --- |
| Laptop | [Laptop image.jpg](https://commons.wikimedia.org/wiki/File:Laptop_image.jpg) |
| Desktop tower / chassis | [Rosewill Gaming Case.png](https://commons.wikimedia.org/wiki/File:Rosewill_Gaming_Case.png) |
| Graphics card | [Intel Arc Battlemage B580 Limited Edition.jpg](https://commons.wikimedia.org/wiki/File:Intel_Arc_Battlemage_B580_Limited_Edition.jpg) |
| RAM | [SDRAM memory module.jpg](https://commons.wikimedia.org/wiki/File:SDRAM_memory_module.jpg) |
| Mouse | [ComputerMouseCloseup.jpg](https://commons.wikimedia.org/wiki/File:ComputerMouseCloseup.jpg) |
| Headset | [Xbox One Chat Headset.jpg](https://commons.wikimedia.org/wiki/File:Xbox_One_Chat_Headset.jpg) |
| Monitor | [Monitor of mac.jpg](https://commons.wikimedia.org/wiki/File:Monitor_of_mac.jpg) |
| USB hub | [USB hub Gembird.jpg](https://commons.wikimedia.org/wiki/File:USB_hub_Gembird.jpg) |
| CPU | [Cpu 1.jpg](https://commons.wikimedia.org/wiki/File:Cpu_1.jpg) |
| Motherboard / component category | [Computer motherboard.jpg](https://commons.wikimedia.org/wiki/File:Computer_motherboard.jpg) |
| SSD | [NVMe SSd.jpg](https://commons.wikimedia.org/wiki/File:NVMe_SSd.jpg) |
| Power supply | [Power supply.JPG](https://commons.wikimedia.org/wiki/File:Power_supply.JPG) |
| Desk / furniture category | [Computer Desk at Narita Airport 1 (3545071396).jpg](https://commons.wikimedia.org/wiki/File:Computer_Desk_at_Narita_Airport_1_(3545071396).jpg) |
| Chair | [Chair, top view.png](https://commons.wikimedia.org/wiki/File:Chair,_top_view.png) |
| Accessory category | [Dualies.jpg](https://commons.wikimedia.org/wiki/File:Dualies.jpg) |

[Imageinfo API documentation](https://www.mediawiki.org/wiki/API:Imageinfo).

The files in `media/` are extracted from the user-supplied
`ByteBay_Studio.html` (Orbit images rendered from its canvas). The room preview is rendered from
ByteBay’s existing procedural Setup designer. Flutter bundles
identical files in `mobile/bytebay/assets/catalog/`; the parity test checks them.
