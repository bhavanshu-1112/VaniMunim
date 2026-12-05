import { pathToFileURL } from 'node:url';
import { normalizeAlias } from '../../domain/index.js';
import { createDbConnection, type DbConnection } from './connection.js';
import { runMigrations } from './migrator.js';
import { SEED_CUSTOMERS, SEED_MERCHANT, SEED_USERS, hashSensitive } from './seedCustomers.js';
import { SEED_ITEMS } from './seedItems.js';

async function seedCustomers(conn: DbConnection): Promise<void> {
  for (const cust of SEED_CUSTOMERS) {
    await conn.db
      .insertInto('customers')
      .values({
        id: cust.id,
        merchant_id: SEED_MERCHANT.id,
        display_name: cust.displayName,
        preferred_lang: cust.preferredLang,
        credit_limit_paise: cust.creditLimitPaise,
        balance_paise: cust.balancePaise,
        phone_hash: hashSensitive(cust.phone),
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .execute();

    for (let i = 0; i < cust.aliases.length; i += 1) {
      const al = cust.aliases[i];
      if (!al) continue;
      await conn.db
        .insertInto('customer_aliases')
        .values({
          id: `${cust.id}-al-${i}`,
          merchant_id: SEED_MERCHANT.id,
          customer_id: cust.id,
          alias: al.alias,
          alias_norm: normalizeAlias(al.alias),
          script: al.script,
          lang: al.lang,
        })
        .onConflict((oc) => oc.column('id').doNothing())
        .execute();
    }
  }
}

async function seedItems(conn: DbConnection): Promise<void> {
  for (const item of SEED_ITEMS) {
    await conn.db
      .insertInto('items')
      .values({
        id: item.id,
        merchant_id: SEED_MERCHANT.id,
        sku: item.sku,
        display_name: item.displayName,
        unit: item.unit,
        unit_price_paise: item.unitPricePaise,
        reorder_level: item.reorderLevel,
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .execute();

    await conn.db
      .insertInto('stock_levels')
      .values({
        merchant_id: SEED_MERCHANT.id,
        item_id: item.id,
        qty: item.initialQty,
      })
      .onConflict((oc) => oc.columns(['merchant_id', 'item_id']).doNothing())
      .execute();

    for (let i = 0; i < item.aliases.length; i += 1) {
      const al = item.aliases[i];
      if (!al) continue;
      await conn.db
        .insertInto('item_aliases')
        .values({
          id: `${item.id}-al-${i}`,
          merchant_id: SEED_MERCHANT.id,
          item_id: item.id,
          alias: al.alias,
          alias_norm: normalizeAlias(al.alias),
          script: al.script,
          lang: al.lang,
        })
        .onConflict((oc) => oc.column('id').doNothing())
        .execute();
    }
  }
}

export async function seedDatabase(conn: DbConnection): Promise<void> {
  await runMigrations(conn);

  await conn.db
    .insertInto('merchants')
    .values({
      id: SEED_MERCHANT.id,
      name: SEED_MERCHANT.name,
      default_lang: SEED_MERCHANT.defaultLang,
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .execute();

  for (const user of SEED_USERS) {
    const envPin = process.env[user.defaultPinEnv];
    if (process.env.NODE_ENV === 'production' && !envPin) {
      throw new Error(`${user.defaultPinEnv} must be set when seeding in production`);
    }
    const pin = envPin ?? user.fallbackPin;
    await conn.db
      .insertInto('users')
      .values({
        id: user.id,
        merchant_id: user.merchantId,
        name: user.name,
        role: user.role,
        pin_hash: hashSensitive(pin),
      })
      .onConflict((oc) => oc.column('id').doNothing())
      .execute();
  }

  await seedCustomers(conn);
  await seedItems(conn);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void (async () => {
    const conn = await createDbConnection({
      pgliteDataDir: process.env.USE_PGLITE === 'true' ? '.pglite-data' : undefined,
    });
    try {
      await seedDatabase(conn);
      console.log(
        `Seeded ${SEED_CUSTOMERS.length} customers and ${SEED_ITEMS.length} items (${conn.isPglite ? 'PGlite' : 'PostgreSQL'}).`,
      );
    } finally {
      await conn.close();
    }
  })();
}
