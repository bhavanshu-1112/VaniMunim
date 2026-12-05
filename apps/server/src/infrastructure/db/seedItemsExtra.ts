import type { Unit } from '@vanimunim/shared';

export interface SeedItem {
  id: string;
  sku: string;
  displayName: string;
  unit: Unit;
  unitPricePaise: number;
  reorderLevel: string;
  initialQty: string;
  aliases: Array<{ alias: string; script: 'latin' | 'devanagari' | 'tamil'; lang: string }>;
}

export const SEED_ITEMS_EXTRA: SeedItem[] = [
  {
    id: 'item-poha',
    sku: 'POHA-01',
    displayName: 'Thick Poha',
    unit: 'kg',
    unitPricePaise: 5800,
    reorderLevel: '5.000',
    initialQty: '15.000',
    aliases: [
      { alias: 'poha', script: 'latin', lang: 'hinglish' },
      { alias: 'aval', script: 'latin', lang: 'tanglish' },
    ],
  },
  {
    id: 'item-suji',
    sku: 'SUJI-01',
    displayName: 'Sooji / Rava',
    unit: 'kg',
    unitPricePaise: 5400,
    reorderLevel: '5.000',
    initialQty: '14.000',
    aliases: [
      { alias: 'suji', script: 'latin', lang: 'hinglish' },
      { alias: 'rava', script: 'latin', lang: 'tanglish' },
    ],
  },
  {
    id: 'item-mustard-oil',
    sku: 'OIL-MUST-01',
    displayName: 'Sarso Tel',
    unit: 'litre',
    unitPricePaise: 16500,
    reorderLevel: '6.000',
    initialQty: '20.000',
    aliases: [
      { alias: 'sarso tel', script: 'latin', lang: 'hinglish' },
      { alias: 'mustard oil', script: 'latin', lang: 'en' },
    ],
  },
  {
    id: 'item-haldi',
    sku: 'SPICE-HALDI-01',
    displayName: 'Haldi Powder',
    unit: 'packet',
    unitPricePaise: 4500,
    reorderLevel: '8.000',
    initialQty: '24.000',
    aliases: [
      { alias: 'haldi', script: 'latin', lang: 'hinglish' },
      { alias: 'turmeric', script: 'latin', lang: 'en' },
      { alias: 'manjal', script: 'latin', lang: 'tanglish' },
    ],
  },
  {
    id: 'item-mirchi',
    sku: 'SPICE-MIRCH-01',
    displayName: 'Lal Mirch Powder',
    unit: 'packet',
    unitPricePaise: 5500,
    reorderLevel: '8.000',
    initialQty: '24.000',
    aliases: [
      { alias: 'mirchi', script: 'latin', lang: 'hinglish' },
      { alias: 'chilli powder', script: 'latin', lang: 'en' },
    ],
  },
  {
    id: 'item-jeera',
    sku: 'SPICE-JEERA-01',
    displayName: 'Jeera (Cumin)',
    unit: 'packet',
    unitPricePaise: 6500,
    reorderLevel: '6.000',
    initialQty: '18.000',
    aliases: [
      { alias: 'jeera', script: 'latin', lang: 'hinglish' },
      { alias: 'cumin', script: 'latin', lang: 'en' },
    ],
  },
  {
    id: 'item-biscuit',
    sku: 'SNACK-BISC-01',
    displayName: 'Parle-G Biscuit',
    unit: 'packet',
    unitPricePaise: 1000,
    reorderLevel: '20.000',
    initialQty: '80.000',
    aliases: [
      { alias: 'biscuit', script: 'latin', lang: 'en' },
      { alias: 'parle g', script: 'latin', lang: 'hinglish' },
    ],
  },
  {
    id: 'item-noodles',
    sku: 'SNACK-NOOD-01',
    displayName: 'Masala Noodles',
    unit: 'packet',
    unitPricePaise: 1400,
    reorderLevel: '15.000',
    initialQty: '60.000',
    aliases: [
      { alias: 'noodles', script: 'latin', lang: 'en' },
      { alias: 'maggi', script: 'latin', lang: 'hinglish' },
    ],
  },
  {
    id: 'item-soap',
    sku: 'CARE-SOAP-01',
    displayName: 'Bath Soap',
    unit: 'piece',
    unitPricePaise: 3600,
    reorderLevel: '12.000',
    initialQty: '48.000',
    aliases: [
      { alias: 'soap', script: 'latin', lang: 'en' },
      { alias: 'sabun', script: 'latin', lang: 'hinglish' },
    ],
  },
  {
    id: 'item-detergent',
    sku: 'CARE-DET-01',
    displayName: 'Washing Powder',
    unit: 'kg',
    unitPricePaise: 11000,
    reorderLevel: '6.000',
    initialQty: '25.000',
    aliases: [
      { alias: 'surf', script: 'latin', lang: 'hinglish' },
      { alias: 'detergent', script: 'latin', lang: 'en' },
    ],
  },
  {
    id: 'item-kaju',
    sku: 'DRY-KAJU-01',
    displayName: 'Kaju (Cashew)',
    unit: 'kg',
    unitPricePaise: 90000,
    reorderLevel: '2.000',
    initialQty: '0.500',
    aliases: [
      { alias: 'kaju', script: 'latin', lang: 'hinglish' },
      { alias: 'cashew', script: 'latin', lang: 'en' },
    ],
  },
  {
    id: 'item-bread',
    sku: 'BAK-BREAD-01',
    displayName: 'Milk Bread',
    unit: 'packet',
    unitPricePaise: 4500,
    reorderLevel: '5.000',
    initialQty: '12.000',
    aliases: [
      { alias: 'bread', script: 'latin', lang: 'en' },
      { alias: 'pav', script: 'latin', lang: 'hinglish' },
    ],
  },
];
