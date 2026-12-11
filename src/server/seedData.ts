import { ColorwayId } from '../data/catalog.ts';

export interface SeedVariant {
  sku: string;
  colorway: ColorwayId;
  colorwayName: string;
  swatchHex: string;
  stock: number;
}

export interface SeedProduct {
  id: string;
  slug: string;
  name: string;
  collectionTag: 'Everyday Audio' | 'Premium Sound' | 'Noise Cancelling' | 'Wireless Freedom';
  oneLiner: string;
  basePriceCents: number;
  salePriceCents: number | null;
  price: number;
  wasPrice: number | null;
  placeholderRating: string;
  batteryHours: string;
  ancSpec: string;
  weightGrams: string;
  driverSpec: string;
  quickSpecs: [string, string, string];
  recommended: boolean;
  defaultColorway: ColorwayId;
  variantStyle: 'over-ear' | 'studio' | 'slim' | 'open-back';
  variants: SeedVariant[];
}

export interface SyntheticCustomerSeed {
  key: string;
  name: string;
  email: string;
  city: string;
  segment: string;
}

const COLORWAY_META: Array<{ id: ColorwayId; name: string; swatchHex: string }> = [
  { id: 'midnight', name: 'Midnight', swatchHex: '#1D2024' },
  { id: 'stone', name: 'Stone', swatchHex: '#D6D0C4' },
  { id: 'sage', name: 'Sage', swatchHex: '#7A8B7E' },
  { id: 'sky', name: 'Sky', swatchHex: '#7C97AE' },
];

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    id: 'orbia-one',
    slug: 'orbia-one',
    name: 'ORBIA One',
    collectionTag: 'Noise Cancelling',
    oneLiner: 'Adaptive studio isolation and 40-hour wireless endurance.',
    basePriceCents: 39900,
    salePriceCents: 34900,
    price: 349,
    wasPrice: 399,
    placeholderRating: '4.9 / 5 · Sample rating',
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
    defaultColorway: 'midnight',
    variantStyle: 'over-ear',
    variants: COLORWAY_META.map((c, idx) => ({
      sku: `ORB-ONE-${c.id.toUpperCase()}`,
      colorway: c.id,
      colorwayName: c.name,
      swatchHex: c.swatchHex,
      stock: [16, 12, 10, 4][idx] ?? 10,
    })),
  },
  {
    id: 'orbia-studio',
    slug: 'orbia-studio',
    name: 'ORBIA Studio',
    collectionTag: 'Premium Sound',
    oneLiner: 'Lossless 24-bit USB-C audio tuned for mastering precision.',
    basePriceCents: 42900,
    salePriceCents: null,
    price: 429,
    wasPrice: null,
    placeholderRating: '4.9 / 5 · Sample rating',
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
    defaultColorway: 'stone',
    variantStyle: 'studio',
    variants: COLORWAY_META.map((c, idx) => ({
      sku: `ORB-STU-${c.id.toUpperCase()}`,
      colorway: c.id,
      colorwayName: c.name,
      swatchHex: c.swatchHex,
      stock: [9, 14, 7, 3][idx] ?? 8,
    })),
  },
  {
    id: 'orbia-air',
    slug: 'orbia-air',
    name: 'ORBIA Air',
    collectionTag: 'Wireless Freedom',
    oneLiner: 'Featherweight 218 g frame built for flights and daily commutes.',
    basePriceCents: 27900,
    salePriceCents: 24900,
    price: 249,
    wasPrice: 279,
    placeholderRating: '4.8 / 5 · Sample rating',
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
    defaultColorway: 'sage',
    variantStyle: 'slim',
    variants: COLORWAY_META.map((c, idx) => ({
      sku: `ORB-AIR-${c.id.toUpperCase()}`,
      colorway: c.id,
      colorwayName: c.name,
      swatchHex: c.swatchHex,
      stock: [18, 15, 20, 14][idx] ?? 15,
    })),
  },
  {
    id: 'orbia-open',
    slug: 'orbia-open',
    name: 'ORBIA Open',
    collectionTag: 'Everyday Audio',
    oneLiner: 'Breathable acoustic-lattice cups with wide near-field soundstage.',
    basePriceCents: 38900,
    salePriceCents: null,
    price: 389,
    wasPrice: null,
    placeholderRating: '4.8 / 5 · Sample rating',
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
    defaultColorway: 'sky',
    variantStyle: 'open-back',
    variants: COLORWAY_META.map((c, idx) => ({
      sku: `ORB-OPN-${c.id.toUpperCase()}`,
      colorway: c.id,
      colorwayName: c.name,
      swatchHex: c.swatchHex,
      stock: [11, 10, 9, 13][idx] ?? 10,
    })),
  },
];

export const SYNTHETIC_CUSTOMERS: SyntheticCustomerSeed[] = [
  { key: 'c01', name: 'Nora Lindqvist', email: 'nora.lindqvist@demo.orbia.example', city: 'Stockholm, SE', segment: 'Repeat Studio' },
  { key: 'c02', name: 'Marcus Vance', email: 'marcus.vance@demo.orbia.example', city: 'Seattle, US', segment: 'First-time Buyer' },
  { key: 'c03', name: 'Hana Takahashi', email: 'hana.takahashi@demo.orbia.example', city: 'Tokyo, JP', segment: 'VIP Collector' },
  { key: 'c04', name: 'Devon Brooks', email: 'devon.brooks@demo.orbia.example', city: 'Toronto, CA', segment: 'Commuter' },
  { key: 'c05', name: 'Claire Moreau', email: 'claire.moreau@demo.orbia.example', city: 'Lyon, FR', segment: 'Sound Designer' },
  { key: 'c06', name: 'Tariq Al-Mansoor', email: 'tariq.mansoor@demo.orbia.example', city: 'Chicago, US', segment: 'Repeat Studio' },
  { key: 'c07', name: 'Elena Rostova', email: 'elena.rostova@demo.orbia.example', city: 'Berlin, DE', segment: 'Mastering Engineer' },
  { key: 'c08', name: 'Samir Patel', email: 'samir.patel@demo.orbia.example', city: 'Austin, US', segment: 'Commuter' },
  { key: 'c09', name: 'Freja Holm', email: 'freja.holm@demo.orbia.example', city: 'Copenhagen, DK', segment: 'Gift Buyer' },
  { key: 'c10', name: 'Lucas Meyer', email: 'lucas.meyer@demo.orbia.example', city: 'Zurich, CH', segment: 'VIP Collector' },
  { key: 'c11', name: 'Maya Chen', email: 'maya.chen@demo.orbia.example', city: 'San Francisco, US', segment: 'Repeat Studio' },
  { key: 'c12', name: 'Owen Gallagher', email: 'owen.gallagher@demo.orbia.example', city: 'Dublin, IE', segment: 'First-time Buyer' },
  { key: 'c13', name: 'Sofia Rossi', email: 'sofia.rossi@demo.orbia.example', city: 'Milan, IT', segment: 'Sound Designer' },
  { key: 'c14', name: 'Kenji Sato', email: 'kenji.sato@demo.orbia.example', city: 'Osaka, JP', segment: 'Mastering Engineer' },
  { key: 'c15', name: 'Amara Okafor', email: 'amara.okafor@demo.orbia.example', city: 'London, UK', segment: 'Repeat Studio' },
  { key: 'c16', name: 'Henrik Solberg', email: 'henrik.solberg@demo.orbia.example', city: 'Oslo, NO', segment: 'Commuter' },
  { key: 'c17', name: 'Isabella Cruz', email: 'isabella.cruz@demo.orbia.example', city: 'Madrid, ES', segment: 'First-time Buyer' },
  { key: 'c18', name: 'Liam Murphy', email: 'liam.murphy@demo.orbia.example', city: 'Melbourne, AU', segment: 'Commuter' },
  { key: 'c19', name: 'Chloe Bernard', email: 'chloe.bernard@demo.orbia.example', city: 'Montreal, CA', segment: 'Gift Buyer' },
  { key: 'c20', name: 'Jonas Weber', email: 'jonas.weber@demo.orbia.example', city: 'Munich, DE', segment: 'Mastering Engineer' },
  { key: 'c21', name: 'Priya Nair', email: 'priya.nair@demo.orbia.example', city: 'Singapore, SG', segment: 'VIP Collector' },
  { key: 'c22', name: 'Mateo Silva', email: 'mateo.silva@demo.orbia.example', city: 'Lisbon, PT', segment: 'Sound Designer' },
  { key: 'c23', name: 'Zoe Kim', email: 'zoe.kim@demo.orbia.example', city: 'Seoul, KR', segment: 'Repeat Studio' },
  { key: 'c24', name: 'Noah Bennett', email: 'noah.bennett@demo.orbia.example', city: 'Portland, US', segment: 'Commuter' },
  { key: 'c25', name: 'Anika Van Dijk', email: 'anika.vandijk@demo.orbia.example', city: 'Amsterdam, NL', segment: 'First-time Buyer' },
];
