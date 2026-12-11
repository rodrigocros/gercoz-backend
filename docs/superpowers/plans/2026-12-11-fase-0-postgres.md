# Fase 0 — Base Postgres: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrar o Gercoz de SQLite para Postgres com schema limpo, `Decimal` em massa/dinheiro, isolamento por restaurante explícito e ambiente de teste + túnel prontos para a fase da ficha técnica.

**Architecture:** Docker Compose sobe Postgres 16 local; Prisma passa a usar `provider = "postgresql"` e `@prisma/adapter-pg`; as migrações SQLite são substituídas por uma baseline. Um interceptor converte `Decimal` para número no JSON, mantendo o frontend atual intacto. A extensão de tenant com `AsyncLocalStorage`, que hoje é código morto, é removida e o filtro por `restaurantId` fica explícito nos services.

**Tech Stack:** NestJS 11, Prisma 7.8, `@prisma/adapter-pg`, Postgres 16, Next.js 14, Jest, Docker Compose, Cloudflare Tunnel.

**Spec:** `gercoz-backend/docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md`

## Global Constraints

- Postgres 16 em `localhost:5434`, banco `gercoz`, usuário/senha `gercoz`; banco de teste em `localhost:5435`, nome `gercoz_test`. (5432/5433 já estão ocupados pelo projeto `my-buh` nesta máquina.)
- Prisma 7.8 com `@prisma/adapter-pg`; `better-sqlite3` e `@prisma/adapter-better-sqlite3` saem do projeto.
- Não há migração de dados: o ambiente é de teste, a baseline nasce limpa.
- `Decimal(12,4)` para massa, volume e dinheiro; `Decimal(10,6)` para fatores (fase seguinte).
- A API devolve número no JSON, nunca string decimal; a precisão vive no banco e no cálculo.
- Toda leitura/escrita filtra `restaurantId` explicitamente; não existe extensão global de tenant.
- Seed é idempotente: rodar duas vezes não duplica restaurantes nem usuários.
- Frontend não muda de contrato nesta fase: os campos numéricos continuam chegando como `number`.
- Comandos rodam em `gercoz-backend/`, salvo indicação contrária.

## Review Focus

- **Resposta JSON com `Decimal`:** `costPrice`, `salePrice`, `unitPrice`, `discount`, `quantity` e `stock` precisam chegar ao frontend como `number`; uma string quebra `toFixed`, gráficos e somas. Teste unitário do interceptor em `decimal.interceptor.spec.ts` (Task 3).
- **Comparação de preço com `Decimal`:** `PATCH /ingredients/:id` com o mesmo preço não pode criar histórico falso. Teste com `Prisma.Decimal` em `ingredients.service.spec.ts` (Task 3).
- **Busca por nome no Postgres:** `contains` é case-sensitive; a busca de insumo e fornecedor precisa de `mode: 'insensitive'` para manter o comportamento percebido. Teste em `ingredients.service.spec.ts` e `suppliers.service.spec.ts` (Task 3).
- **Evento WebSocket com `Decimal`:** o payload de `order:created` não pode carregar string onde o PDV/KDS espera número. Teste em `orders.service.spec.ts` (Task 3).
- **Seed repetido:** rodar `npx prisma db seed` duas vezes não pode estourar `unique` de `slug`/`email`. Teste manual com contagem de linhas (Task 2).

---

### Task 1: Postgres local em Docker

**Files:**
- Create: `docker-compose.yml`
- Create: `.env.example`
- Modify: `package.json` (scripts)
- Modify: `.env` (local, não versionado)

**Interfaces:**
- Produces: serviço `db` em `localhost:5434`, banco `gercoz`, usuário `gercoz`, senha `gercoz`; scripts `db:up`, `db:down`, `db:reset`.

- [ ] **Step 1: Criar `docker-compose.yml`**

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: gercoz
      POSTGRES_PASSWORD: gercoz
      POSTGRES_DB: gercoz
    ports:
      - "5434:5432"
    volumes:
      - gercoz_pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U gercoz -d gercoz"]
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  gercoz_pgdata:
```

- [ ] **Step 2: Criar `.env.example`**

```bash
DATABASE_URL="postgresql://gercoz:gercoz@localhost:5434/gercoz?schema=public"
JWT_SECRET="change-me"
ALLOWED_ORIGINS="http://localhost:3000"
```

- [ ] **Step 3: Atualizar o `.env` local**

Trocar `DATABASE_URL` por:

```bash
DATABASE_URL="postgresql://gercoz:gercoz@localhost:5434/gercoz?schema=public"
```

- [ ] **Step 4: Adicionar scripts ao `package.json`**

```json
"db:up": "docker compose up -d --wait db",
"db:down": "docker compose down",
"db:reset": "prisma migrate reset --force"
```

- [ ] **Step 5: Subir e verificar o banco**

Run: `npm run db:up && docker compose exec db pg_isready -U gercoz -d gercoz`
Expected: `localhost:5432 - accepting connections`

- [ ] **Step 6: Commit**

```bash
git add docker-compose.yml .env.example package.json
git commit -m "chore(db): add local Postgres 16 via docker compose"
```

---

### Task 2: Prisma em Postgres e baseline limpa

**Files:**
- Modify: `prisma/schema.prisma` (provider)
- Modify: `src/common/prisma.service.ts`
- Modify: `prisma/seed.ts`
- Modify: `package.json` (dependências e script legado)
- Modify: `src/app.controller.ts` (tornar público)
- Modify: `src/common/prisma.service.spec.ts`
- Delete: `prisma/migrations/` (migrações SQLite)
- Delete: `prisma/migrate-suppliers.ts`

**Interfaces:**
- Consumes: `DATABASE_URL` do Task 1.
- Produces: `PrismaService` conectado via `PrismaPg`; baseline `init_postgres`; seed repetível. Nenhuma interface pública muda.

- [ ] **Step 1: Trocar dependências**

Run:
```bash
npm uninstall @prisma/adapter-better-sqlite3 better-sqlite3 @types/better-sqlite3
npm install --save-exact @prisma/adapter-pg@7.8.0 pg
npm install -D @types/pg
```

A versão exata do adapter acompanha `@prisma/client`/`prisma` 7.8.0; usar `^7.8.0` resolve de volta para 7.10.1 e recria o drift.

- [ ] **Step 2: Trocar o provider no schema**

Em `prisma/schema.prisma`:

```prisma
datasource db {
  provider = "postgresql"
}
```

O projeto já tem `prisma.config.ts` (Prisma 7) com `import "dotenv/config"`, `migrations.seed` e `datasource.url = process.env["DATABASE_URL"]`. Não é preciso mexer nele para trocar o provider; só não confiar no bloco `"prisma"` do `package.json`, que o Prisma 7 ignora.

- [ ] **Step 3: Reconstruir `src/common/prisma.service.ts`**

```ts
import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL ?? '',
      }),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

Remover `resolveDbPath`, `TENANT_MODELS`, `tenantStorage` e o `$extends` deste arquivo. A remoção completa do contexto fica no Task 4; aqui o arquivo já não pode depender de SQLite.

Se a versão instalada de `@prisma/adapter-pg` exigir um `pg.Pool` em vez do objeto com `connectionString`, usar `new PrismaPg(new Pool({ connectionString: process.env.DATABASE_URL }))`, importando `Pool` de `pg`.

Reescrever `src/common/prisma.service.spec.ts` para não chamar `onModuleInit` (a conexão real é coberta pelo e2e):

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  let service: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PrismaService],
    }).compile();
    service = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
```

- [ ] **Step 4: Trocar o adapter do seed e torná-lo repetível**

Em `prisma/seed.ts`, trocar o import e a construção:

```ts
import { PrismaPg } from '@prisma/adapter-pg';

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL ?? '',
});
const prisma = new PrismaClient({ adapter });
```

No início de `main()`, antes de criar qualquer registro:

```ts
await prisma.$executeRawUnsafe(`
  TRUNCATE TABLE
    "UserRestaurant", "RefreshToken", "OrderItem", "Order",
    "RecipeItem", "Product", "Category", "Purchase",
    "IngredientPriceHistory", "Ingredient", "Supplier",
    "User", "Restaurant"
  CASCADE
`);
```

O seed é **destrutivo por design** neste ambiente de teste: cada execução limpa e recria a base. Isso é o que garante o "rodar duas vezes sem duplicar". Nunca rodar contra uma base com dados reais.

- [ ] **Step 5: Remover migrações SQLite e script legado**

Run:
```bash
rm -rf prisma/migrations
rm -f prisma/migrate-suppliers.ts
```

Remover do `package.json` o script `db:migrate-suppliers`.

- [ ] **Step 6: Criar e aplicar a baseline**

Run: `npx prisma migrate dev --name init_postgres && npx prisma generate`
Expected: migração criada em `prisma/migrations/<timestamp>_init_postgres/` e aplicada sem erro. No Prisma 7, `migrate dev` não roda o generate; sem ele o seed falha com client ainda apontando para o provider antigo.

- [ ] **Step 7: Rodar o seed duas vezes**

Run:
```bash
npx prisma db seed
npx prisma db seed
docker compose exec db psql -U gercoz -d gercoz -c 'SELECT count(*) FROM "Restaurant";'
```
Expected: as duas execuções terminam com sucesso e a contagem continua `4`.

- [ ] **Step 8: Subir a API e bater no endpoint raiz**

O guard JWT é global, então o `AppController` precisa ser público para o hello (e, depois, o health) responder sem token. Em `src/app.controller.ts`:

```ts
import { Public } from './auth/decorators/public.decorator';

@Public()
@Controller()
export class AppController { /* ... */ }
```

Run: `npm run start:dev` (em um terminal) e `curl -s localhost:3001` (em outro)
Expected: `Hello World!`.

- [ ] **Step 9: Commit**

```bash
git add prisma/schema.prisma prisma/seed.ts prisma/migrations package.json package-lock.json src/common/prisma.service.ts src/app.controller.ts
git commit -m "feat(db): move Prisma to Postgres with clean baseline"
```

---

### Task 3: `Decimal` no schema e número no JSON

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `src/common/decimal.interceptor.ts`
- Create: `src/common/decimal.interceptor.spec.ts`
- Modify: `src/main.ts`
- Modify: `src/ingredients/ingredients.service.ts`
- Modify: `src/products/products.service.ts`
- Modify: `src/dashboard/dashboard.service.ts`
- Modify: `src/orders/orders.service.ts`
- Modify: `src/suppliers/suppliers.service.ts`
- Modify: `src/menu/menu.service.ts`
- Modify: `src/ingredients/ingredients.service.spec.ts`
- Modify: `src/suppliers/suppliers.service.spec.ts`
- Modify: `src/products/products.service.spec.ts`
- Modify: `src/dashboard/dashboard.service.spec.ts`
- Modify: `src/orders/orders.service.spec.ts`

**Interfaces:**
- Produces: `convertDecimals(value: unknown): unknown` e `DecimalInterceptor`; todas as respostas JSON continuam numéricas.
- Consumes: `PrismaService` do Task 2.

- [ ] **Step 1: Escrever o teste que falha do interceptor**

`src/common/decimal.interceptor.spec.ts`:

```ts
import { Prisma } from '@prisma/client';
import { convertDecimals } from './decimal.interceptor';

describe('convertDecimals', () => {
  it('converte Decimal para number em objetos e arrays', () => {
    const value = {
      costPrice: new Prisma.Decimal('2.50'),
      nested: [{ quantity: new Prisma.Decimal('0.125') }],
      name: 'Farinha',
      date: new Date('2026-12-11T00:00:00Z'),
    };

    const result = convertDecimals(value) as any;

    expect(result.costPrice).toBe(2.5);
    expect(result.nested[0].quantity).toBe(0.125);
    expect(result.name).toBe('Farinha');
    expect(result.date).toBeInstanceOf(Date);
    expect(typeof result.costPrice).toBe('number');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- decimal.interceptor.spec.ts`
Expected: FAIL porque `convertDecimals` não existe.

- [ ] **Step 3: Implementar o interceptor**

`src/common/decimal.interceptor.ts`:

```ts
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { map, Observable } from 'rxjs';

export function convertDecimals(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Prisma.Decimal.isDecimal(value)) return value.toNumber();
  if (value instanceof Date) return value;
  if (Array.isArray(value)) return value.map(convertDecimals);
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        convertDecimals(item),
      ]),
    );
  }
  return value;
}

@Injectable()
export class DecimalInterceptor implements NestInterceptor {
  intercept(_context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(map(convertDecimals));
  }
}
```

Registrar em `src/main.ts`:

```ts
import { DecimalInterceptor } from './common/decimal.interceptor';

app.useGlobalInterceptors(new DecimalInterceptor());
```

- [ ] **Step 4: Rodar o teste e ver passar**

Run: `npm test -- decimal.interceptor.spec.ts`
Expected: PASS.

- [ ] **Step 5: Trocar `Float` por `Decimal` no schema**

Aplicar o tipo Prisma `Decimal` com `@db.Decimal(12, 4)` nos campos:

```prisma
costPrice Decimal @db.Decimal(12, 4)
```

- `Ingredient.costPrice`, `stock`, `minStock`
- `IngredientPriceHistory.price`
- `Purchase.quantity`, `unitPrice`, `totalValue`
- `Product.salePrice`
- `RecipeItem.quantity`
- `Order.discount`
- `OrderItem.unitPrice`

`OrderItem.quantity` continua `Int`: é contagem de porções, não massa.

No mesmo migration, aplicar `@db.Timestamptz(3)` em todos os campos `DateTime`
do schema (`createdAt`, `updatedAt`, `expiresAt`, `expiryDate`, `purchasedAt`,
`closedAt`): no Postgres eles passam a ser `timestamptz`, como o desenho exige.

Run: `npx prisma migrate dev --name decimal_money_quantities`
Expected: migração aplicada; se o CLI pedir reset por causa do ambiente de teste, aceitar e rodar `npx prisma db seed` em seguida.

- [ ] **Step 6: Ajustar as contas existentes para `Decimal` em runtime**

Em `src/products/products.service.ts`, `src/dashboard/dashboard.service.ts` e `src/orders/orders.service.ts`, envolver os operandos com `Number(...)` nos pontos que hoje fazem conta direta:

- `products.service.ts`: `computeCost`, `calcMetrics` e `getTechnicalSheet` — `Number(item.quantity) * Number(item.ingredient.costPrice)` e `Number(product.salePrice)`. Ajustar as assinaturas internas de `calcMetrics` para aceitar `Prisma.Decimal | number` nos campos numéricos.
- `dashboard.service.ts`: `computeMetrics` — mesma conversão; `Number(i.stock) <= Number(i.minStock)`; assinatura interna aceita `Prisma.Decimal | number`.
- `menu.service.ts`: `salePrice: Number(p.salePrice)` em `findAll` e `findByCategory`, porque `MenuItemDto` declara `number`.
- `orders.service.ts`: `mapOrder` — `Number(item.unitPrice)`, `Number(order.discount ?? 0)`.
- `orders.service.ts`: `create` deve emitir `this.gateway.emitOrderCreated(restaurantId, this.mapOrder(order))`, não o objeto cru. Atualizar o teste existente `emits order:created event after creation` para esperar o payload mapeado (`id`, `subtotal`, `total`) em vez do objeto cru.

Em `src/ingredients/ingredients.service.ts`, comparar preço com `Number(...)`:

```ts
const priceChanged =
  dtoAny.costPrice !== undefined &&
  Number(dtoAny.costPrice) !== Number(existing.costPrice);
```

E no estorno de compra, comparar estoque também com `Number(...)` (operador `<` não funciona em `Prisma.Decimal`):

```ts
if (Number(ingredient.stock) < Number(purchase.quantity)) {
```

- [ ] **Step 7: Manter a busca case-insensitive no Postgres**

Em `ingredients.service.ts` e `suppliers.service.ts`, trocar:

```ts
name: { contains: query.name, mode: 'insensitive' }
```

Atualizar os testes de busca para esperar `{ contains: 'ABC', mode: 'insensitive' }`. Em `ingredients.service.spec.ts`, adicionar:

```ts
it('busca por nome sem diferenciar maiúsculas', async () => {
  mockPrisma.ingredient.findMany.mockResolvedValue([]);
  await service.findAll({ name: 'farinha' }, 'rest-1');
  expect(mockPrisma.ingredient.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({
        name: { contains: 'farinha', mode: 'insensitive' },
      }),
    }),
  );
});
```

- [ ] **Step 8: Adicionar testes com `Decimal` em runtime**

Em `products.service.spec.ts`:

```ts
import { Prisma } from '@prisma/client';

it('calcula custo quando quantity e costPrice são Decimal', async () => {
  mockPrisma.product.findFirst.mockResolvedValue({
    id: 'p1',
    recipeItems: [
      { quantity: new Prisma.Decimal('0.5'), ingredient: { costPrice: new Prisma.Decimal('10') } },
      { quantity: new Prisma.Decimal('2'), ingredient: { costPrice: new Prisma.Decimal('3') } },
    ],
  });
  await expect(service.computeCost('p1', 'rest-1')).resolves.toBe(11);
});
```

Em `dashboard.service.spec.ts`, repetir com `recipeItems` em `Decimal` e esperar `costPrice` numérico.

Em `orders.service.spec.ts`, adicionar:

```ts
it('mapeia unitPrice e discount Decimal para number e emite payload numérico', async () => {
  const created = {
    id: 'o1', orderNumber: 1, type: 'BALCAO', status: 'PENDING',
    discount: new Prisma.Decimal('1.50'),
    items: [{ productId: 'p1', quantity: 2, unitPrice: new Prisma.Decimal('10'), product: { name: 'X' } }],
  };
  mockPrisma.$transaction.mockImplementation(async (fn: any) =>
    fn({
      order: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue(created) },
      product: { findMany: jest.fn().mockResolvedValue([]) },
    })
  );
  await service.create({ type: OrderType.BALCAO, items: [] } as any, 'user-1', 'rest-1');
  const emitted = mockGateway.emitOrderCreated.mock.calls[0][1];
  expect(emitted.subtotal).toBe(20);
  expect(emitted.discount).toBe(1.5);
  expect(emitted.total).toBe(18.5);
});
```

Em `ingredients.service.spec.ts`, adicionar um caso em que `existingIngredient.costPrice` é `new Prisma.Decimal('2.5')` e o DTO manda `2.5`; esperar que `ingredientPriceHistory.create` **não** seja chamado.

- [ ] **Step 9: Rodar a suíte**

Run: `npm test`
Expected: todos os testes passam.

- [ ] **Step 10: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/common src/main.ts src/ingredients src/products src/dashboard src/orders src/suppliers src/menu
git commit -m "feat(db): use Decimal for money and quantities, keep JSON numeric"
```

---

### Task 4: Remover a extensão de tenant e explicitar o isolamento

**Files:**
- Delete: `src/common/tenant.context.ts`
- Modify: `src/common/prisma.service.ts`
- Modify: `src/common/prisma.service.spec.ts`
- Modify: `src/ingredients/ingredients.service.spec.ts`
- Modify: `src/products/products.service.spec.ts`

**Interfaces:**
- Produces: nenhum `tenantStorage`, nenhum `TENANT_MODELS`; `PrismaService` é um client comum.
- Consumes: `PrismaService` do Task 2.

- [ ] **Step 1: Escrever testes de regressão de acesso cruzado**

Em `ingredients.service.spec.ts`:

```ts
it('não encontra ingrediente de outro restaurante', async () => {
  mockPrisma.ingredient.findFirst.mockResolvedValue(null);
  await expect(service.findOne('ing-1', 'rest-2')).rejects.toBeInstanceOf(NotFoundException);
  expect(mockPrisma.ingredient.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({ where: expect.objectContaining({ id: 'ing-1', restaurantId: 'rest-2' }) }),
  );
});
```

Em `products.service.spec.ts`:

```ts
it('não encontra produto de outro restaurante', async () => {
  mockPrisma.product.findFirst.mockResolvedValue(null);
  await expect(service.findOne('p1', 'rest-2')).rejects.toBeInstanceOf(NotFoundException);
});
```

- [ ] **Step 2: Rodar e confirmar**

Run: `npm test -- ingredients.service.spec.ts products.service.spec.ts`
Expected: PASS. Os services já filtram `restaurantId`; os testes passam a travar uma regressão.

- [ ] **Step 3: Remover o contexto e a extensão**

Run: `rm src/common/tenant.context.ts`

Em `src/common/prisma.service.ts`, garantir que não há `tenantStorage`, `TENANT_MODELS`, `$extends` nem `Object.assign(this, extended)`.

Confirmar que `src/common/prisma.service.spec.ts` já não importa `tenantStorage` (o Task 2 reescreveu o arquivo). Se ainda importar, remover o teste de tenant e manter só o caso `should be defined`.

- [ ] **Step 4: Confirmar que não sobrou referência**

Run: `grep -rn "tenantStorage\|TENANT_MODELS" src || true`
Expected: nenhuma saída.

- [ ] **Step 5: Rodar a suíte**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/common src/ingredients/ingredients.service.spec.ts src/products/products.service.spec.ts
git commit -m "refactor(auth): remove dead tenant extension and test explicit scoping"
```

---

### Task 5: Banco de teste e e2e em Postgres

**Files:**
- Modify: `docker-compose.yml` (serviço `db-test`)
- Create: `.env.test`
- Create: `test/postgres.e2e-spec.ts`
- Modify: `package.json` (scripts e `dotenv-cli`)

**Interfaces:**
- Produces: scripts `test:db:up`, `test:db:migrate`, `test:e2e`; banco `gercoz_test` em `localhost:5435`.

- [ ] **Step 1: Adicionar `db-test` ao compose**

```yaml
  db-test:
    image: postgres:16
    environment:
      POSTGRES_USER: gercoz
      POSTGRES_PASSWORD: gercoz
      POSTGRES_DB: gercoz_test
    ports:
      - "5435:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U gercoz -d gercoz_test"]
      interval: 5s
      timeout: 5s
      retries: 10
```

- [ ] **Step 2: Criar `.env.test`**

```bash
DATABASE_URL="postgresql://gercoz:gercoz@localhost:5435/gercoz_test?schema=public"
JWT_SECRET="test-secret"
ALLOWED_ORIGINS="http://localhost:3000"
```

- [ ] **Step 3: Adicionar `dotenv-cli` e scripts**

Run: `npm install -D dotenv-cli`

No `package.json`:

```json
"test:db:up": "docker compose up -d --wait db-test",
"test:db:migrate": "dotenv -e .env.test -- prisma migrate deploy",
"test:e2e": "npm run test:db:up && npm run test:db:migrate && dotenv -e .env.test -- jest --config ./test/jest-e2e.json --runInBand"
```

- [ ] **Step 4: Escrever o e2e de Postgres**

`test/postgres.e2e-spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/common/prisma.service';

describe('Postgres (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('conecta e executa consulta', async () => {
    const rows = await prisma.$queryRaw<{ one: number }[]>`SELECT 1 AS one`;
    expect(Number(rows[0].one)).toBe(1);
    await expect(prisma.ingredient.count()).resolves.toBeGreaterThanOrEqual(0);
  });
});
```

- [ ] **Step 5: Rodar o e2e**

Run: `npm run test:e2e`
Expected: `AppController (e2e)` e `Postgres (e2e)` passam.

- [ ] **Step 6: Rodar unitários**

Run: `npm test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add docker-compose.yml .env.test test package.json package-lock.json
git commit -m "test(db): add isolated Postgres test database and e2e"
```

---

### Task 6: Health check, túnel e CORS

**Files:**
- Modify: `src/app.controller.ts`
- Modify: `src/app.controller.spec.ts`
- Modify: `test/app.e2e-spec.ts`
- Create: `docs/runbooks/tunel-cloudflare.md`

**Interfaces:**
- Produces: `GET /health` → `{ "status": "ok" }`; runbook do túnel com dois hostnames (app e API).

- [ ] **Step 1: Escrever o teste que falha**

Em `src/app.controller.spec.ts`, adicionar:

```ts
it('health returns ok', () => {
  expect(controller.getHealth()).toEqual({ status: 'ok' });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- app.controller.spec.ts`
Expected: FAIL porque `getHealth` não existe.

- [ ] **Step 3: Implementar**

Em `src/app.controller.ts`:

```ts
@Get('health')
getHealth() {
  return { status: 'ok' };
}
```

Em `test/app.e2e-spec.ts`, adicionar:

```ts
it('/health (GET)', () => {
  return request(app.getHttpServer())
    .get('/health')
    .expect(200)
    .expect({ status: 'ok' });
});
```

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- app.controller.spec.ts && npm run test:e2e`
Expected: PASS.

- [ ] **Step 5: Escrever o runbook do túnel**

`docs/runbooks/tunel-cloudflare.md` deve conter:

````markdown
# Túnel Cloudflare para o piloto

## Pré-requisitos
- `cloudflared` instalado (`brew install cloudflared`).
- Backend em `localhost:3001` e frontend em `localhost:3000`.

## Túnel nomeado com dois hostnames
1. `cloudflared tunnel login`
2. `cloudflared tunnel create gercoz-piloto`
3. Criar `~/.cloudflared/config.yml`:

```yaml
tunnel: <TUNNEL_ID>
credentials-file: /Users/<usuario>/.cloudflared/<TUNNEL_ID>.json
ingress:
  - hostname: gercoz-app.<dominio>
    service: http://localhost:3000
  - hostname: gercoz-api.<dominio>
    service: http://localhost:3001
  - service: http_status:404
```

4. `cloudflared tunnel route dns gercoz-piloto gercoz-app.<dominio>`
5. `cloudflared tunnel route dns gercoz-piloto gercoz-api.<dominio>`
6. `cloudflared tunnel run gercoz-piloto`

## Variáveis
- Backend `.env`: `ALLOWED_ORIGINS="https://gercoz-app.<dominio>"`
- Frontend `.env.local`: `NEXT_PUBLIC_API_URL="https://gercoz-api.<dominio>"`
- Reiniciar o frontend depois de mudar `NEXT_PUBLIC_API_URL`.

## Verificação
- `curl https://gercoz-api.<dominio>/health` → `{"status":"ok"}`
- Abrir `https://gercoz-app.<dominio>`, logar com `admin@demo.com` / `admin123`.
- Login, troca de empresa, listagem de ingredientes e produtos.
````

- [ ] **Step 6: Verificar o túnel rápido (sem domínio próprio)**

Run: `cloudflared tunnel --url http://localhost:3000`
Expected: URL `https://<aleatorio>.trycloudflare.com` responde a página de login. Este teste não substitui o túnel nomeado; serve para confirmar que o app sobe atrás do proxy.

- [ ] **Step 7: Commit**

```bash
git add src/app.controller.ts src/app.controller.spec.ts test/app.e2e-spec.ts docs/runbooks/tunel-cloudflare.md
git commit -m "feat(ops): add health check and Cloudflare tunnel runbook"
```

---

### Task 7: Verificação final da fase 0

**Files:**
- Nenhum arquivo novo; corrigir o que a verificação apontar.

- [ ] **Step 1: Backend**

Run:
```bash
npm run lint
npm run build
npm test
npm run test:e2e
```
Expected: todos passam sem erro.

- [ ] **Step 2: Frontend**

Run (em `gercoz-frontend/`):
```bash
npm run lint
npm run build
npm test
```
Expected: todos passam sem erro.

- [ ] **Step 3: Confirmar que SQLite saiu**

Run: `grep -rn "better-sqlite3\|@prisma/adapter-better-sqlite3\|provider = \"sqlite\"" src prisma package.json test docker-compose.yml || true`
Expected: nenhuma saída. (Não grepar `package-lock.json`: o CLI do Prisma declara `better-sqlite3` como peer opcional, metadado inofensivo. Não grepar `docs/`: este próprio plano cita os nomes.)

- [ ] **Step 4: Smoke manual**

1. `npm run db:up` e `npx prisma db seed`.
2. Backend `npm run start:dev`, frontend `npm run dev`.
3. Login `admin@demo.com` / `admin123`.
4. Abrir Ingredientes: custo aparece como `R$ 4,50` e a busca por `farinha` acha `Farinha de trigo`.
5. Abrir Produtos e Dashboard: custo, venda e margem aparecem como números.
6. Registrar uma compra e conferir o histórico.
7. Abrir o PDV, criar um pedido e ver o KDS receber o evento.

- [ ] **Step 5: Commit final**

```bash
git add -A
git commit -m "chore(db): finish Postgres phase 0 verification"
```

---

## Critérios de aceite da fase 0

- [ ] `docker compose up -d db` sobe Postgres 16 e o backend conecta.
- [ ] Não existe mais SQLite, `better-sqlite3` nem migração SQLite.
- [ ] A baseline Postgres é a única migração inicial.
- [ ] `Decimal` está em massa, quantidade e dinheiro; a API devolve número.
- [ ] O seed roda duas vezes sem duplicar dados.
- [ ] `tenantStorage`/`TENANT_MODELS` não existem; acesso cruzado é negado nos testes.
- [ ] Busca de insumo e fornecedor continua case-insensitive.
- [ ] `npm test` e `npm run test:e2e` passam em Postgres limpo.
- [ ] Frontend builda e os testes passam sem mudança de contrato.
- [ ] `GET /health` responde e o runbook do túnel está documentado.

## Próximos planos

Depois da fase 0 verde, escrever um plano por subsistema, na ordem do desenho:

1. Ficha e revisão + motor de cálculo.
2. Rendimento (fatores e AF-R07).
3. Lote e diário AF-R13.
4. Desvio AF-R14.
5. Piloto com o Chef (seed, usuário `CHEF`, túnel e roteiro).
