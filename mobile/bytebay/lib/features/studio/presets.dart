// Values mirror the storefront studio. These are estimates, never order inputs.
class Preset {
  final String name, description;
  final int price;
  final double width, depth;
  const Preset(
    this.name,
    this.description,
    this.price, [
    this.width = 0,
    this.depth = 0,
  ]);
}

const partLabels = [
  "Case",
  "Motherboard",
  "Processor",
  "CPU cooler",
  "Memory",
  "Storage",
  "Graphics card",
  "Power supply",
];
const equipmentLabels = ["PC", "Monitor", "Keyboard", "Mouse", "Desk"];
const lightNames = [
  "Aurora",
  "Ultraviolet",
  "Glacier",
  "Mint",
  "Sunset",
  "Rose",
  "Off",
];
const components = [
  [
    Preset("Nova Air", "ATX · 360 mm GPU · Onyx", 340000),
    Preset("Nova Ice", "ATX · 360 mm GPU · Snow", 392000),
    Preset("Mini Flux", "mATX · 275 mm GPU · Slate", 224000),
  ],
  [
    Preset("Axis B650", "AM5 · DDR5 · ATX", 645000),
    Preset("Pulse B760", "LGA1700 · DDR4 · mATX", 475000),
    Preset("Axis B650M", "AM5 · DDR5 · mATX", 548000),
  ],
  [
    Preset("Ryzen 5 7600", "AM5 · 6 cores · 90 W", 760000),
    Preset("Ryzen 7 7700X", "AM5 · 8 cores · 140 W", 1140000),
    Preset("Core i5-14400F", "LGA1700 · 10 cores · 145 W", 698000),
  ],
  [
    Preset("Glide 240", "240 mm liquid · 180 W", 320000),
    Preset("Halo Air", "Air · 110 W", 129000),
    Preset("Glide 280", "280 mm liquid · 220 W", 435000),
  ],
  [
    Preset("Prism 32 GB", "DDR5 · 2 × 16 GB", 360000),
    Preset("Prism 64 GB", "DDR5 · 4 × 16 GB", 720000),
    Preset("Beam 16 GB", "DDR4 · 2 × 8 GB", 168000),
  ],
  [
    Preset("Swift 1 TB", "NVMe · PCIe 4.0", 280000),
    Preset("Swift 2 TB", "NVMe · PCIe 4.0", 495000),
    Preset("Swift 4 TB", "NVMe · PCIe 4.0", 885000),
  ],
  [
    Preset("RTX 5070", "12 GB · 305 mm · 250 W", 2830000),
    Preset("RTX 5060", "8 GB · 235 mm · 145 W", 1495000),
    Preset("RTX 5080", "16 GB · 340 mm · 360 W", 4670000),
  ],
  [
    Preset("Volt 750 W", "80 Plus Gold · Modular", 395000),
    Preset("Volt 550 W", "80 Plus Bronze", 240000),
    Preset("Volt 1000 W", "80 Plus Platinum · Modular", 728000),
  ],
];
const equipment = [
  [
    Preset("Studio PC", "32 GB · 1 TB", 4280000, 24, 43),
    Preset("Studio PC Ice", "64 GB · 2 TB", 5900000, 24, 43),
    Preset("My custom PC", "PC builder", 0, 24, 43),
  ],
  [
    Preset("Vista 24″", "1080p · 144 Hz", 650000, 54, 22),
    Preset("Vista 27″", "1440p · 180 Hz", 1140000, 61, 23),
    Preset("Horizon 34″", "Ultrawide · 165 Hz", 1870000, 81, 26),
  ],
  [
    Preset("Orbit 75", "Lilac · Wireless", 420000, 34, 14),
    Preset("Orbit Noir", "Carbon · Wired", 385000, 36, 15),
    Preset("Orbit Mini", "Snow · Wireless", 295000, 29, 12),
  ],
  [
    Preset("Arc Mouse", "Graphite", 48000, 7, 12),
    Preset("Arc Pro", "Snow", 143000, 7, 12),
    Preset("Arc Air", "Coral", 189000, 7, 12),
  ],
  [
    Preset("Shift 160", "Graphite · 160 cm", 749000, 160, 78),
    Preset("Drift 180", "Oak · 180 cm", 960000, 180, 80),
    Preset("Alba 150", "Snow · 150 cm", 695000, 150, 75),
  ],
];
