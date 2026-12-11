import {
  createUnifiedTables,
  getDb,
  initializeSchemaAndSeed,
  resetAndReseedDatabase,
  SEED_TENANT_ID,
} from '../src/server/db';
import { SEED_PRODUCTS, SYNTHETIC_CUSTOMERS } from '../src/server/seedData';

async function main() {
  const mode = process.argv[2] ?? 'seed';
  const db = getDb();

  if (mode === '--reset') {
    resetAndReseedDatabase(db);
  } else if (mode === '--migrate') {
    createUnifiedTables(db);
    initializeSchemaAndSeed(db);
  } else {
    initializeSchemaAndSeed(db);
  }

  const productCount = (
    db
      .prepare(`SELECT COUNT(*) AS count FROM products WHERE tenant_id = ?`)
      .get(SEED_TENANT_ID) as { count: number }
  ).count;
  const variantCount = (
    db
      .prepare(`SELECT COUNT(*) AS count FROM variants WHERE tenant_id = ?`)
      .get(SEED_TENANT_ID) as { count: number }
  ).count;
  const customerCount = (
    db
      .prepare(`SELECT COUNT(*) AS count FROM customers WHERE tenant_id = ?`)
      .get(SEED_TENANT_ID) as { count: number }
  ).count;
  const orderCount = (
    db
      .prepare(`SELECT COUNT(*) AS count FROM orders WHERE tenant_id = ?`)
      .get(SEED_TENANT_ID) as { count: number }
  ).count;

  console.log(
    JSON.stringify({
      ok: true,
      mode,
      tenantId: SEED_TENANT_ID,
      seeded: {
        products: productCount || SEED_PRODUCTS.length,
        variants: variantCount,
        customers: customerCount || SYNTHETIC_CUSTOMERS.length,
        orders: orderCount,
      },
    })
  );
}

main().catch((err) => {
  console.error('Database task failed:', err);
  process.exit(1);
});
