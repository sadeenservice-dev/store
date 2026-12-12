/**
 * Static storefront catalog: brand identity, colorways, products, collections
 * and FAQ copy. Recovered from the production build so the repository builds
 * from a clean clone (the bare `data/` ignore rule kept this file out of git).
 */

export type ColorwayId = 'midnight' | 'stone' | 'sage' | 'sky';

export type VariantStyle = 'over-ear' | 'studio' | 'slim' | 'open-back';

export interface Colorway {
  id: ColorwayId;
  name: string;
  swatchHex: string;
  cssClass: string;
}

export interface ProductModel {
  id: string;
  slug: string;
  name: string;
  oneLiner: string;
  price: number;
  wasPrice?: number;
  defaultColorway: ColorwayId;
  variantStyle: VariantStyle;
  collectionTag: string;
  batteryHours: string;
  ancSpec: string;
  weightGrams: string;
  driverSpec: string;
  quickSpecs: string[];
  recommended: boolean;
  placeholderRating: string;
}

export interface CollectionCardItem {
  id: string;
  title: string;
  subtitle: string;
  colorway: ColorwayId;
  variantStyle: VariantStyle;
  targetProductId: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const BRAND_NAME = 'ORBIA';

export const BRAND_MONOGRAM = 'O';

export const FREE_SHIPPING_THRESHOLD = 250;

export const COLORWAYS: Record<ColorwayId, Colorway> = {
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    swatchHex: '#1D2024',
    cssClass: 'colorway-midnight',
  },
  stone: {
    id: 'stone',
    name: 'Stone',
    swatchHex: '#D6D0C4',
    cssClass: 'colorway-stone',
  },
  sage: {
    id: 'sage',
    name: 'Sage',
    swatchHex: '#7A8B7E',
    cssClass: 'colorway-sage',
  },
  sky: {
    id: 'sky',
    name: 'Sky',
    swatchHex: '#7C97AE',
    cssClass: 'colorway-sky',
  },
};

export const COLORWAY_ORDER: ColorwayId[] = ['midnight', 'stone', 'sage', 'sky'];

export const PRODUCTS: ProductModel[] = [
  {
    id: 'orbia-one',
    slug: 'orbia-one',
    name: 'ORBIA One',
    oneLiner: 'Adaptive studio isolation and 40-hour wireless endurance.',
    price: 349,
    wasPrice: 399,
    defaultColorway: 'midnight',
    variantStyle: 'over-ear',
    collectionTag: 'Noise Cancelling',
    batteryHours: '40 hours',
    ancSpec: 'Adaptive -42 dB',
    weightGrams: '250 g',
    driverSpec: '40mm beryllium',
    quickSpecs: [
      '40-hour battery · 10-min charge gives 5 hrs',
      'Adaptive -42 dB ANC · 6-mic beamforming',
      '250 g magnesium yoke · Replaceable memory foam',
    ],
    recommended: true,
    placeholderRating: '4.9 / 5 · Sample rating',
  },
  {
    id: 'orbia-studio',
    slug: 'orbia-studio',
    name: 'ORBIA Studio',
    oneLiner: 'Lossless 24-bit USB-C audio tuned for mastering precision.',
    price: 429,
    defaultColorway: 'stone',
    variantStyle: 'studio',
    collectionTag: 'Premium Sound',
    batteryHours: '36 hours',
    ancSpec: 'Studio -44 dB',
    weightGrams: '268 g',
    driverSpec: '45mm planar-hybrid',
    quickSpecs: [
      '24-bit / 96 kHz lossless USB-C DAC built in',
      'Studio -44 dB isolation · Neutral response curve',
      '268 g CNC aluminum shell · Modular ear pads',
    ],
    recommended: false,
    placeholderRating: '4.9 / 5 · Sample rating',
  },
  {
    id: 'orbia-air',
    slug: 'orbia-air',
    name: 'ORBIA Air',
    oneLiner: 'Featherweight 218 g frame built for flights and daily commutes.',
    price: 249,
    wasPrice: 279,
    defaultColorway: 'sage',
    variantStyle: 'slim',
    collectionTag: 'Wireless Freedom',
    batteryHours: '48 hours',
    ancSpec: 'Hybrid -36 dB',
    weightGrams: '218 g',
    driverSpec: '38mm silk-dome',
    quickSpecs: [
      '48-hour battery · Longest endurance in the lineup',
      '218 g ultra-light chassis · Flat-folding hinge',
      'Multipoint Bluetooth 5.4 · Instant device handoff',
    ],
    recommended: false,
    placeholderRating: '4.8 / 5 · Sample rating',
  },
  {
    id: 'orbia-open',
    slug: 'orbia-open',
    name: 'ORBIA Open',
    oneLiner: 'Breathable acoustic-lattice cups with wide near-field soundstage.',
    price: 389,
    defaultColorway: 'sky',
    variantStyle: 'open-back',
    collectionTag: 'Everyday Audio',
    batteryHours: '32 hours',
    ancSpec: 'Open acoustic',
    weightGrams: '240 g',
    driverSpec: '50mm open-stage',
    quickSpecs: [
      '50mm open-stage transducers · Natural room air',
      '240 g breathable acoustic weave · Low ear heat',
      'Low-latency aptX Adaptive · Braided cable included',
    ],
    recommended: false,
    placeholderRating: '4.8 / 5 · Sample rating',
  },
];

const buildCollectionCard = (productId: string): CollectionCardItem => {
  const product = PRODUCTS.find((p) => p.id === productId) as ProductModel;
  return {
    id: product.collectionTag.toLowerCase().replace(/[^a-z]+/g, '-'),
    title: product.collectionTag,
    subtitle: product.oneLiner,
    colorway: product.defaultColorway,
    variantStyle: product.variantStyle,
    targetProductId: product.id,
  };
};

export const COLLECTIONS: CollectionCardItem[] = [
  buildCollectionCard('orbia-one'),
  buildCollectionCard('orbia-studio'),
  buildCollectionCard('orbia-air'),
  buildCollectionCard('orbia-open'),
];

export const FAQS: FaqItem[] = [
  {
    id: 'shipping',
    question: 'How fast is shipping, and when is it free?',
    answer:
      'Tracked 2-day delivery is free on orders over $250. ORBIA Air at $249 sits just under the threshold, which is why the cart shows how far you are from free shipping.',
  },
  {
    id: 'trial',
    question: 'Can I try a pair at home before keeping it?',
    answer:
      'Every model includes a 30-day home trial with 30-day returns, so you can listen in your own room before deciding.',
  },
  {
    id: 'warranty',
    question: 'What does the warranty cover?',
    answer:
      'Each pair carries a 2-year hardware warranty. Ear pads and cables are user-replaceable parts, not sealed components.',
  },
  {
    id: 'wired',
    question: 'Do they work wired as well as wireless?',
    answer:
      'Yes. All four models include USB-C lossless audio, and ORBIA Studio adds a built-in 24-bit / 96 kHz DAC for mastering work.',
  },
  {
    id: 'checkout',
    question: 'Is this a real store?',
    answer:
      'No. ORBIA is a concept project, not a real store: checkout runs in Stripe test mode, no card is charged, and no order ships.',
  },
];
