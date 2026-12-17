export interface Product {
  slug: string;
  name: string;
  price: number;
  category: string;
  blurb: string;
  description: string;
  inStock: boolean;
  featured: number;
  swatch: string;
}

/** Deterministic local fixtures. The demo store never calls an external API. */
export const PRODUCTS: Product[] = [
  {
    slug: 'pocket-notebook-trio',
    name: 'Pocket Notebook Trio',
    price: 18,
    category: 'Paper',
    blurb: 'Three stitched notebooks with dot-grid pages.',
    description:
      'Pocket-sized notebooks with 64 dot-grid pages each, stitched binding and sturdy covers. One for notes, one for sketches, one for the ideas that arrive too early.',
    inStock: true,
    featured: 1,
    swatch: '#c9bfae',
  },
  {
    slug: 'signal-keyboard',
    name: 'Signal Mechanical Keyboard',
    price: 149,
    category: 'Desk',
    blurb: 'A 75% mechanical keyboard with tactile switches.',
    description:
      'A compact 75% layout with hot-swappable tactile switches, double-shot keycaps and a machined aluminium case. Quiet enough for shared rooms, deliberate enough for long sessions.',
    inStock: true,
    featured: 2,
    swatch: '#3c4a46',
  },
  {
    slug: 'quiet-desk-mat',
    name: 'Quiet Desk Mat',
    price: 39,
    category: 'Desk',
    blurb: 'A cork-backed felt mat for calmer desks.',
    description: 'Wool felt surface with a natural cork backing. Softens keystrokes and keeps the desk visually quiet.',
    inStock: true,
    featured: 3,
    swatch: '#7f8a80',
  },
  {
    slug: 'arc-task-lamp',
    name: 'Arc Task Lamp',
    price: 86,
    category: 'Desk',
    blurb: 'A warm LED task lamp with a weighted base.',
    description: 'A compact arc lamp with a warm 3000K LED and stepless dimming. The weighted base stays put on any desk.',
    inStock: true,
    featured: 4,
    swatch: '#d5b98c',
  },
  {
    slug: 'field-weekender-pack',
    name: 'Field Weekender Pack',
    price: 124,
    category: 'Bags',
    blurb: 'A 28-litre waxed canvas pack.',
    description: 'Waxed canvas, brass hardware, a padded 16-inch laptop sleeve and enough room for two days away.',
    inStock: true,
    featured: 5,
    swatch: '#6b5b45',
  },
  {
    slug: 'grid-cable-kit',
    name: 'Grid Cable Kit',
    price: 24,
    category: 'Accessories',
    blurb: 'Four braided cables and a magnetic organiser.',
    description: 'Two USB-C and two USB-A braided cables in a magnetic organiser that keeps them where you left them.',
    inStock: true,
    featured: 6,
    swatch: '#48505c',
  },
  {
    slug: 'focus-timer',
    name: 'Focus Timer',
    price: 32,
    category: 'Desk',
    blurb: 'A rotating analogue timer with 25-minute blocks.',
    description: 'Turn the dial, start the block, and leave the phone in another room. No app, no account, no notifications.',
    inStock: true,
    featured: 7,
    swatch: '#b66a4f',
  },
  {
    slug: 'studio-headphones',
    name: 'Studio Reference Headphones',
    price: 210,
    category: 'Audio',
    blurb: 'Closed-back headphones with replaceable pads.',
    description: 'Closed-back monitoring headphones with a balanced response and replaceable ear pads. Currently between production runs.',
    inStock: false,
    featured: 8,
    swatch: '#2c2f36',
  },
];

export function getProduct(slug: string): Product | undefined {
  return PRODUCTS.find((product) => product.slug === slug);
}

export function formatPrice(value: number): string {
  return `$${value.toFixed(2)}`;
}

export function formatMoney(value: number): string {
  return `$${value.toFixed(2)}`;
}
