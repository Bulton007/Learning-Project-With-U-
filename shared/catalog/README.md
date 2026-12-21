# Product reference images

The web and Flutter image components use the same order of preference:

1. Seller-provided HTTPS image URL.
2. A Wikimedia Commons Imageinfo API thumbnail for a recognized hardware type.
3. Bundled reference artwork from the supplied ByteBay Studio HTML prototype.
4. The existing category icon if no usable image is available.

Keyboard listings use the original Orbit 75 render rather than an external
keyboard photo; the storefront banner exposes all three original colors.
Unrecognized products use a category icon rather than an unrelated image.
Reference artwork is explicitly labeled and does not identify an exact seller
model, variant, brand or price. The catalog data and 3D Studio remain unchanged.

The metadata request uses a fixed file title and no authentication, cookies,
product identifiers, search terms or seller/customer data. Both clients reuse
lookups by hardware type for the session and retry a failed lookup after two
minutes. Successful thumbnails are restricted to Wikimedia's HTTPS image hosts.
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

[Imageinfo API documentation](https://www.mediawiki.org/wiki/API:Imageinfo).

The files in `media/` are extracted from the user-supplied
`ByteBay_Studio.html` (Orbit images rendered from its canvas). Flutter bundles
identical files in `mobile/assets/catalog/`; the parity test checks them.
