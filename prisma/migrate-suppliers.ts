import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';

function resolveDbPath(url: string): string {
  return url.startsWith('file:') ? url.slice('file:'.length) : url;
}

const dbPath = resolveDbPath(process.env.DATABASE_URL ?? 'file:./dev.db');
const adapter = new PrismaBetterSqlite3({ url: dbPath });
const prisma = new PrismaClient({ adapter });

const key = (restaurantId: string, name: string) => `${restaurantId}\u0000${name}`;

// A coluna legada `supplier` (@map("supplier") de `legacySupplier`) é lida via SQL
// porque o client tipado não a expõe mais após a remoção do campo no schema.
type LegacyIngredientRow = { id: string; restaurantId: string; supplier: string | null };

async function main() {
  const ingredients = await prisma.$queryRaw<LegacyIngredientRow[]>`
    SELECT id, restaurantId, supplier FROM Ingredient WHERE supplier IS NOT NULL
  `;

  // Distinct (restaurantId, trim(name)) pairs.
  const pairs = new Map<string, { restaurantId: string; name: string }>();
  for (const ing of ingredients) {
    const name = (ing.supplier ?? '').trim();
    if (!name) continue;
    const k = key(ing.restaurantId, name);
    if (!pairs.has(k)) pairs.set(k, { restaurantId: ing.restaurantId, name });
  }

  const existing = new Set(
    (await prisma.supplier.findMany({ select: { restaurantId: true, name: true } })).map(
      (s) => key(s.restaurantId, s.name),
    ),
  );

  let created = 0;
  let updated = 0;
  const supplierIds = new Map<string, string>();

  for (const { restaurantId, name } of pairs.values()) {
    const k = key(restaurantId, name);
    const supplier = await prisma.supplier.upsert({
      where: { restaurantId_name: { restaurantId, name } },
      update: {},
      create: { restaurantId, name, contactName: name, country: 'Brasil' },
      select: { id: true },
    });
    if (existing.has(k)) updated += 1;
    else created += 1;
    supplierIds.set(k, supplier.id);
  }

  let linked = 0;
  for (const ing of ingredients) {
    const name = (ing.supplier ?? '').trim();
    if (!name) continue;
    const supplierId = supplierIds.get(key(ing.restaurantId, name));
    if (!supplierId) continue;
    await prisma.ingredient.update({
      where: { id: ing.id },
      data: { supplierId },
    });
    await prisma.ingredientPriceHistory.updateMany({
      where: { ingredientId: ing.id },
      data: { supplierId },
    });
    linked += 1;
  }

  console.log(`Fornecedores criados: ${created}`);
  console.log(`Fornecedores atualizados: ${updated}`);
  console.log(`Ingredientes vinculados: ${linked}`);
}

main()
  .catch((e) => {
    console.error('Migration failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
