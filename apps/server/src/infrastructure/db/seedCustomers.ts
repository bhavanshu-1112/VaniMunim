import { createHash } from 'node:crypto';

export interface SeedCustomer {
  id: string;
  displayName: string;
  preferredLang: string;
  creditLimitPaise: number;
  balancePaise: number;
  phone: string;
  aliases: Array<{ alias: string; script: 'latin' | 'devanagari' | 'tamil'; lang: string }>;
}

export function hashSensitive(input: string, salt = 'vanimunim-v1'): string {
  return createHash('sha256').update(`${salt}:${input}`).digest('hex');
}

export const SEED_MERCHANT = {
  id: 'merchant-1',
  name: 'Shree Ganesh Kirana Store',
  defaultLang: 'hinglish',
};

export const SEED_USERS = [
  {
    id: 'user-shopkeeper',
    merchantId: 'merchant-1',
    name: 'Ramesh (Counter)',
    role: 'shopkeeper' as const,
    defaultPinEnv: 'SHOPKEEPER_PIN',
    fallbackPin: '1234',
  },
  {
    id: 'user-owner',
    merchantId: 'merchant-1',
    name: 'Suresh Seth (Owner)',
    role: 'owner' as const,
    defaultPinEnv: 'OWNER_PIN',
    fallbackPin: '9999',
  },
];

export const SEED_CUSTOMERS: SeedCustomer[] = [
  {
    id: 'cust-sharma',
    displayName: 'Ramesh Sharma',
    preferredLang: 'hinglish',
    creditLimitPaise: 500_000,
    balancePaise: 120_000,
    phone: '9811001001',
    aliases: [
      { alias: 'Ramesh Sharma', script: 'latin', lang: 'en' },
      { alias: 'Sharma ji', script: 'latin', lang: 'hinglish' },
      { alias: 'शर्मा जी', script: 'devanagari', lang: 'hi' },
    ],
  },
  {
    id: 'cust-sharmila',
    displayName: 'Sharmila Devi',
    preferredLang: 'hi',
    creditLimitPaise: 300_000,
    balancePaise: 45_000,
    phone: '9811001002',
    aliases: [
      { alias: 'Sharmila Devi', script: 'latin', lang: 'en' },
      { alias: 'Sharmila', script: 'latin', lang: 'hinglish' },
      { alias: 'शर्मिला', script: 'devanagari', lang: 'hi' },
    ],
  },
  {
    id: 'cust-verma',
    displayName: 'Anil Verma',
    preferredLang: 'hinglish',
    creditLimitPaise: 400_000,
    balancePaise: 150_000,
    phone: '9811001003',
    aliases: [
      { alias: 'Anil Verma', script: 'latin', lang: 'en' },
      { alias: 'Verma ji', script: 'latin', lang: 'hinglish' },
      { alias: 'वर्मा जी', script: 'devanagari', lang: 'hi' },
    ],
  },
  {
    id: 'cust-varma-stores',
    displayName: 'Varma Stores',
    preferredLang: 'en',
    creditLimitPaise: 1_000_000,
    balancePaise: 200_000,
    phone: '9811001004',
    aliases: [
      { alias: 'Varma Stores', script: 'latin', lang: 'en' },
      { alias: 'Varma Store', script: 'latin', lang: 'en' },
    ],
  },
  {
    id: 'cust-murugan',
    displayName: 'Murugan Annan',
    preferredLang: 'tanglish',
    creditLimitPaise: 300_000,
    balancePaise: 60_000,
    phone: '9840002001',
    aliases: [
      { alias: 'Murugan Annan', script: 'latin', lang: 'tanglish' },
      { alias: 'Murugan', script: 'latin', lang: 'tanglish' },
      { alias: 'முருகன் அண்ணன்', script: 'tamil', lang: 'ta' },
    ],
  },
  {
    id: 'cust-kailash',
    displayName: 'Kailash Gupta',
    preferredLang: 'hinglish',
    creditLimitPaise: 500_000,
    balancePaise: 480_000,
    phone: '9811001006',
    aliases: [
      { alias: 'Kailash Gupta', script: 'latin', lang: 'en' },
      { alias: 'Kailash', script: 'latin', lang: 'hinglish' },
      { alias: 'कैलाश', script: 'devanagari', lang: 'hi' },
    ],
  },
  {
    id: 'cust-patel',
    displayName: 'Mahesh Patel',
    preferredLang: 'hinglish',
    creditLimitPaise: 350_000,
    balancePaise: 75_000,
    phone: '9811001007',
    aliases: [
      { alias: 'Mahesh Patel', script: 'latin', lang: 'en' },
      { alias: 'Patel bhai', script: 'latin', lang: 'hinglish' },
    ],
  },
  {
    id: 'cust-lakshmi',
    displayName: 'Lakshmi Amma',
    preferredLang: 'ta',
    creditLimitPaise: 250_000,
    balancePaise: 30_000,
    phone: '9840002002',
    aliases: [
      { alias: 'Lakshmi Amma', script: 'latin', lang: 'tanglish' },
      { alias: 'லட்சுமி அம்மா', script: 'tamil', lang: 'ta' },
    ],
  },
  {
    id: 'cust-khan',
    displayName: 'Salim Khan',
    preferredLang: 'hinglish',
    creditLimitPaise: 300_000,
    balancePaise: 20_000,
    phone: '9811001009',
    aliases: [
      { alias: 'Salim Khan', script: 'latin', lang: 'en' },
      { alias: 'Salim bhai', script: 'latin', lang: 'hinglish' },
    ],
  },
  {
    id: 'cust-singh',
    displayName: 'Harpreet Singh',
    preferredLang: 'hinglish',
    creditLimitPaise: 400_000,
    balancePaise: 90_000,
    phone: '9811001010',
    aliases: [
      { alias: 'Harpreet Singh', script: 'latin', lang: 'en' },
      { alias: 'Harpreet', script: 'latin', lang: 'hinglish' },
    ],
  },
  {
    id: 'cust-iyer',
    displayName: 'Sundar Iyer',
    preferredLang: 'tanglish',
    creditLimitPaise: 300_000,
    balancePaise: 15_000,
    phone: '9840002003',
    aliases: [
      { alias: 'Sundar Iyer', script: 'latin', lang: 'en' },
      { alias: 'Sundar', script: 'latin', lang: 'tanglish' },
    ],
  },
  {
    id: 'cust-mishra',
    displayName: 'Pankaj Mishra',
    preferredLang: 'hi',
    creditLimitPaise: 250_000,
    balancePaise: 40_000,
    phone: '9811001012',
    aliases: [
      { alias: 'Pankaj Mishra', script: 'latin', lang: 'en' },
      { alias: 'Mishra ji', script: 'latin', lang: 'hinglish' },
    ],
  },
  {
    id: 'cust-joshi',
    displayName: 'Deepak Joshi',
    preferredLang: 'en',
    creditLimitPaise: 300_000,
    balancePaise: 0,
    phone: '9811001013',
    aliases: [{ alias: 'Deepak Joshi', script: 'latin', lang: 'en' }],
  },
  {
    id: 'cust-rajan',
    displayName: 'Karthik Rajan',
    preferredLang: 'tanglish',
    creditLimitPaise: 300_000,
    balancePaise: 55_000,
    phone: '9840002004',
    aliases: [
      { alias: 'Karthik Rajan', script: 'latin', lang: 'en' },
      { alias: 'Karthik', script: 'latin', lang: 'tanglish' },
    ],
  },
  {
    id: 'cust-yadav',
    displayName: 'Raju Yadav',
    preferredLang: 'hinglish',
    creditLimitPaise: 200_000,
    balancePaise: 10_000,
    phone: '9811001015',
    aliases: [
      { alias: 'Raju Yadav', script: 'latin', lang: 'en' },
      { alias: 'Raju', script: 'latin', lang: 'hinglish' },
    ],
  },
];
