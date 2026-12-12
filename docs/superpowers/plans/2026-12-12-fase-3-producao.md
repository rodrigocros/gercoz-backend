# Produção (Fase 3A — Backend) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar no backend o lote de produção (AF-R13) sobre uma revisão aprovada: criação idempotente, planejamento, início, consumo real com preço snapshot, controles, fechamento com aderência/sobra/custo, correção auditada de lote fechado, cancelamento e exportação CSV — sem tocar no estoque, em revisões já aprovadas ou em desvios (fase 4).

**Architecture:** Um módulo Nest `production` (controller + service + DTOs) em `src/production/`, com funções puras de custo e resumo em `src/production/production.calculation.ts` e o serializador CSV em `src/production/production.csv.ts`. Reaproveita `convertQuantity` e `CalculationError` de `technical-sheets/calculation/units.ts`, `adherence`, `deviationPortions` e `costPerPortion` de `technical-sheets/calculation/portions.ts` e `cost.ts`, e `escapeCsvField` de `technical-sheets/csv.ts`. O schema Prisma ganha `ProductionOrder`, `ProductionConsumption`, `ProductionControl` e os enums `ProductionStatus`/`ControlType`, exatamente como no spec.

**Tech Stack:** NestJS 11, Prisma 7 + Postgres 16 (`Decimal(12,4)` para massa/quantidade/preço, `Decimal(10,6)` não entra nesta fase), class-validator/class-transformer, Jest.

**Spec:** `docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` (seções “Lote e diário”, “Cálculo”, “API → Produção”, “Regras e casos de borda”, “Testes”; decisões 8, 12, 19, 22, 23).

## Global Constraints

- Toda query de domínio é escopada por `restaurantId`; id de outro restaurante responde **404**, inclusive em `sheetRevisionId`, `ingredientId`, `consumptionId` e no export.
- `ADMIN` e `CHEF` operam o lote; `COOK` tem leitura (`GET` de lista, detalhe e export); `CASHIER` não acessa. Correção de lote fechado é **só `ADMIN`**.
- Lote guarda a revisão fixa (`sheetRevisionId`). Aprovar uma v2 depois não altera o lote; `PATCH` nunca troca a revisão.
- Criar lote só aceita revisão `APPROVED` e não supersedida. Revisão inexistente/estrangeira → **404**; existente mas fora do estado → **409**.
- Consumo e controle só entram com lote `IN_PROGRESS`. Fechar exige peso **ou** porções realizadas. Cancelar só a partir de `PLANNED`/`IN_PROGRESS`.
- Preço é snapshot no consumo: `unitPrice` e `priceValidFrom` são gravados na criação e nunca recalculados. Preço ausente (`null`) marca `priceMissing = true` e deixa o custo **incompleto**, nunca zero.
- Consumo **não movimenta** `Ingredient.stock`; não há movimentação de estoque nesta fase.
- Quantidade de consumo é convertida para `ingredient.unit` antes de multiplicar pelo preço. Massa↔volume e unidade desconhecida → **400** (`CalculationError`).
- Conflito de estado e `version` divergente → **409**; validação de payload e de cálculo → **400**.
- A API devolve JSON número (o `DecimalInterceptor` global converte); DTOs novos aceitam vírgula decimal via `@ToNumber()`.
- Cálculo interno em `number` com precisão cheia; arredondamento só na exibição.
- Nenhuma dependência de runtime nova; não mexer em telas, produtos, desvios ou `package-lock.json`.

### Rulings desta fase (registrar no ledger ao executar)

1. **Preço snapshot vem de `Ingredient.costPrice`; `priceValidFrom` = `changedAt` do último `IngredientPriceHistory` ou `Ingredient.createdAt`.** Motivo: o modelo não tem tabela de preço vigente própria, e o histórico já registra quando o preço mudou. Custo se errado: uma data de origem imprecisa no diário.
2. **`POST /production/orders` idempotente devolve o lote existente intacto, sem atualizar nada.** Mesmo `code` no mesmo restaurante → 201 com o lote como está. Motivo: reenvio de rede não pode sobrescrever planejamento já editado. Custo se errado: um reenvio legítimo com dados novos é ignorado (o cliente deve usar `PATCH`).
3. **Planejado herda da revisão quando omitido.** `plannedWeight ?? revision.yieldWeight`, `plannedPortions ?? revision.plannedPortions`. Motivo: o caso comum é planejar o rendimento da ficha. Custo se errado: um lote nasce com meta diferente da revisão (o cliente pode mandar explícito).
4. **`conformingPortions = max(actualPortions - rejectedPortions, 0)`.** Custo por porção usa as porções conformes; com zero conforme, `costPerPortion` é `null` em vez de erro. Motivo: rejeição total é um resultado real e não pode quebrar a leitura do lote.
5. **`leftoverWeight` é entrada explícita, sem cálculo automático.** O resumo deriva apenas o valor da sobra (`leftoverWeight × costTotal / actualWeight`) para a política `DISCOUNT_FROM_COST`. Motivo: a bancada informa o que pesou; inventar sobra a partir de porções arredondadas esconderia perda. Custo se errado: sobra não aparece até ser informada.
6. **Só `PATCH /orders/:id` e `POST /correct` exigem `version` no corpo.** Os demais comandos (`start`, `cancel`, `close`) usam update condicional por status e incrementam `version`. Motivo: cobre edição concorrente sem obrigar a bancada a trafegar `version` em todo botão de operação.
7. **Correção edita apenas campos de realização/equipe/custos/notas.** Não altera `code`, `sheetRevisionId`, `status`, consumos nem controles. Motivo: corrigir consumo exigiria auditoria de linha; fica para quando houver demanda. Custo se errado: consumo errado só se resolve reabrindo o desenho.
8. **Filtro `from`/`to` da lista usa `createdAt`.** Motivo: `startAt` é nulo em lote planejado e sumiria da janela. Custo se errado: um lote planejado hoje e produzido amanhã aparece pelo dia da criação.
9. **Auditoria da correção guarda o snapshot numérico do lote (sem consumos/controles), antes e depois.** Motivo: `Json` não aceita `Decimal`; números já passaram por `toDetail`. Custo se errado: o log não mostra o consumo vigente no fechamento.

## Review Focus

1. **Preço snapshot imutável:** editar a quantidade de um consumo mantém `unitPrice`/`priceValidFrom` originais. Teste na Task 5.
2. **Vazamento entre restaurantes** via `sheetRevisionId`, `ingredientId`, `consumptionId` e export: sempre 404. Testes nas Tasks 3–8.
3. **Lote fechado é imutável** exceto `POST /correct`: `PATCH`, consumo e controle respondem 409. Teste nas Tasks 4–7.
4. **`version` divergente** em `PATCH`/`correct` responde 409 e não grava. Teste nas Tasks 4 e 7.
5. **Unidade incompatível** no consumo responde 400, nunca grava `NaN`/`Infinity`. Teste nas Tasks 2 e 5.
6. **Preço ausente** deixa `costComplete = false` e aparece em `missingPrices`; não vira zero silencioso. Testes nas Tasks 2 e 5.
7. **Cancelar só antes de fechar**; `correct` mantém `CLOSED` e grava `AuditLog` com antes/depois. Teste na Task 7.
8. **`COOK` não escreve nada** e `correct` é só `ADMIN`. Teste na Task 8.

---

### Task 1: Schema Prisma, enums e migração

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_production_orders/migration.sql` (gerado)
- Test: nenhum arquivo novo — verificação por migrate + suíte existente.

**Interfaces:**
- Consumes: schema atual com `Restaurant`, `Ingredient`, `TechnicalSheetRevision`, `Unit`, `AuditLog`.
- Produces (para as Tasks 2–8):
  - `enum ProductionStatus { PLANNED IN_PROGRESS CLOSED CANCELLED }`
  - `enum ControlType { TEMPERATURE TIME WEIGHT PH SENSORY OTHER }`
  - `model ProductionOrder`, `model ProductionConsumption`, `model ProductionControl`
  - relações reversas em `Restaurant`, `Ingredient` e `TechnicalSheetRevision`.

- [ ] **Step 1: Adicionar os enums**

Em `prisma/schema.prisma`, após `enum FactorStatus` (ou junto aos enums existentes), adicionar:

```prisma
enum ProductionStatus {
  PLANNED
  IN_PROGRESS
  CLOSED
  CANCELLED
}

enum ControlType {
  TEMPERATURE
  TIME
  WEIGHT
  PH
  SENSORY
  OTHER
}
```

- [ ] **Step 2: Adicionar os models do lote**

Copiar os campos do spec (seção “Lote e diário”), com estas relações:

```prisma
model ProductionOrder {
  id                  String           @id @default(cuid())
  restaurantId        String
  code                String
  sheetRevisionId     String
  status              ProductionStatus @default(PLANNED)
  plannedWeight       Decimal?         @db.Decimal(12, 4)
  plannedPortions     Int?
  actualWeight        Decimal?         @db.Decimal(12, 4)
  actualPortions      Int?
  rejectedPortions    Int?
  leftoverWeight      Decimal?         @db.Decimal(12, 4)
  leftoverDestination String?
  packagingCost       Decimal?         @db.Decimal(12, 4)
  otherCosts          Decimal?         @db.Decimal(12, 4)
  equipment           String?
  program             String?
  gn                  String?
  batches             Int?
  shift               String?
  team                String?
  startAt             DateTime?        @db.Timestamptz(3)
  endAt               DateTime?        @db.Timestamptz(3)
  notes               String?
  version             Int              @default(1)
  createdBy           String
  closedBy            String?
  closedAt            DateTime?        @db.Timestamptz(3)
  createdAt           DateTime         @default(now()) @db.Timestamptz(3)
  updatedAt           DateTime         @updatedAt @db.Timestamptz(3)

  restaurant    Restaurant              @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  sheetRevision TechnicalSheetRevision @relation(fields: [sheetRevisionId], references: [id])
  consumptions  ProductionConsumption[]
  controls      ProductionControl[]

  @@unique([restaurantId, code])
  @@index([restaurantId, status, startAt])
}

model ProductionConsumption {
  id             String   @id @default(cuid())
  orderId        String
  ingredientId   String
  sourceLot      String?
  quantity       Decimal  @db.Decimal(12, 4)
  unit           Unit
  unitPrice      Decimal? @db.Decimal(12, 4)
  priceValidFrom DateTime? @db.Timestamptz(3)
  priceMissing   Boolean  @default(false)
  notes          String?

  order      ProductionOrder @relation(fields: [orderId], references: [id], onDelete: Cascade)
  ingredient Ingredient      @relation(fields: [ingredientId], references: [id])

  @@index([orderId])
}

model ProductionControl {
  id         String      @id @default(cuid())
  orderId    String
  stepId     String?
  type       ControlType
  measuredAt DateTime    @db.Timestamptz(3)
  value      Decimal     @db.Decimal(12, 4)
  unit       String
  limitMin   Decimal?    @db.Decimal(12, 4)
  limitMax   Decimal?    @db.Decimal(12, 4)
  popRef     String?
  operator   String?
  action     String?
  notes      String?

  order ProductionOrder @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@index([orderId, measuredAt])
}
```

- [ ] **Step 3: Adicionar as relações reversas**

Em `Restaurant`, adicionar `productionOrders ProductionOrder[]`.
Em `Ingredient`, adicionar `productionConsumptions ProductionConsumption[]`.
Em `TechnicalSheetRevision`, adicionar `productionOrders ProductionOrder[]`.

- [ ] **Step 4: Gerar e aplicar a migração**

```bash
npm run db:up
npx prisma migrate dev --name production_orders
npx prisma generate
```

Esperado: migração criada e aplicada; `prisma migrate status` sem pendências.

- [ ] **Step 5: Rodar a suíte existente**

```bash
npm test
```

Esperado: todas as suítes verdes (o schema novo não altera comportamento existente).

- [ ] **Step 6: Commit**

```bash
git add prisma
git commit -m "feat(production): add production order schema"
```

---

### Task 2: Cálculo puro do lote (consumo, custo e resumo)

**Files:**
- Create: `src/production/production.calculation.ts`
- Create: `src/production/production.calculation.spec.ts`

**Interfaces:**
- Consumes: `Unit`, `LeftoverPolicy` de `@prisma/client`; `convertQuantity`, `CalculationError` de `../technical-sheets/calculation/units`; `adherence`, `deviationPortions` de `../technical-sheets/calculation/portions`; `costPerPortion` de `../technical-sheets/calculation/cost`.
- Produces (para as Tasks 3–8):

```ts
export interface LotConsumptionInput {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: Unit;
  ingredientUnit: Unit;
  unitPrice: number | null;
}

export interface ConsumptionCost {
  quantityInIngredientUnit: number;
  lineCost: number | null;
}

export interface LotSummaryInput {
  plannedWeight: number | null;
  plannedPortions: number | null;
  actualWeight: number | null;
  actualPortions: number | null;
  rejectedPortions: number | null;
  leftoverWeight: number | null;
  leftoverPolicy: LeftoverPolicy;
  packagingCost: number;
  otherCosts: number;
  consumptions: LotConsumptionInput[];
}

export interface LotSummary {
  plannedWeight: number | null;
  plannedPortions: number | null;
  actualWeight: number | null;
  actualPortions: number | null;
  rejectedPortions: number | null;
  conformingPortions: number | null;
  adherence: number | null;
  deviationPortions: number | null;
  leftoverWeight: number | null;
  leftoverValue: number;
  costTotal: number;
  costComplete: boolean;
  missingPrices: string[];
  costPerPortion: number | null;
}

export function consumptionCost(input: LotConsumptionInput): ConsumptionCost;
export function lotCost(
  consumptions: LotConsumptionInput[],
  packagingCost: number,
  otherCosts: number,
): { costTotal: number; costComplete: boolean; missingPrices: string[] };
export function summarizeLot(input: LotSummaryInput): LotSummary;
```

Regras exatas:

- `consumptionCost` converte `quantity` de `unit` para `ingredientUnit` (`convertQuantity`) e multiplica por `unitPrice` quando não nulo; preço `null` devolve `lineCost: null` (não zero) e não lança.
- `lotCost` soma as linhas com preço, acrescenta `packagingCost + otherCosts`, marca `costComplete = false` e acumula `missingPrices` (ids, sem duplicar) quando alguma linha tem preço nulo. Preço `0` é preço válido.
- `summarizeLot`:
  - `conformingPortions = actualPortions === null ? null : Math.max(actualPortions - (rejectedPortions ?? 0), 0)`;
  - `adherence = actualPortions !== null && plannedPortions ? actualPortions / plannedPortions : null` (denominador ≤ 0 → `null`);
  - `deviationPortions = actualPortions !== null && plannedPortions !== null ? actualPortions - plannedPortions : null`;
  - `leftoverValue = leftoverWeight !== null && actualWeight !== null && actualWeight > 0 ? leftoverWeight * (costTotal / actualWeight) : 0`;
  - `costPerPortion = conformingPortions !== null && conformingPortions > 0 ? costPerPortion(costTotal, conformingPortions, leftoverPolicy, leftoverValue) : null`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
import { LeftoverPolicy, Unit } from '@prisma/client';
import { CalculationError } from '../technical-sheets/calculation/units';
import {
  consumptionCost,
  lotCost,
  LotConsumptionInput,
  LotSummaryInput,
  summarizeLot,
} from './production.calculation';

const item = (
  overrides: Partial<LotConsumptionInput> = {},
): LotConsumptionInput => ({
  ingredientId: 'ing-1',
  ingredientName: 'Farinha',
  quantity: 500,
  unit: Unit.G,
  ingredientUnit: Unit.KG,
  unitPrice: 2.5,
  ...overrides,
});

describe('consumptionCost', () => {
  it('converte para a unidade do insumo e multiplica pelo preço', () => {
    expect(consumptionCost(item())).toEqual({
      quantityInIngredientUnit: 0.5,
      lineCost: 1.25,
    });
  });

  it('recusa massa ↔ volume', () => {
    expect(() => consumptionCost(item({ unit: Unit.L }))).toThrow(
      CalculationError,
    );
  });

  it('preço ausente não vira zero', () => {
    expect(consumptionCost(item({ unitPrice: null })).lineCost).toBeNull();
  });

  it('preço zero é preço válido', () => {
    expect(consumptionCost(item({ unitPrice: 0 })).lineCost).toBe(0);
  });
});

describe('lotCost', () => {
  it('soma precificados, soma custos fixos e denuncia preço ausente', () => {
    const result = lotCost(
      [
        item(),
        item({ ingredientId: 'ing-2', ingredientName: 'Sal', unitPrice: null }),
      ],
      10,
      5,
    );

    expect(result.costTotal).toBe(16.25);
    expect(result.costComplete).toBe(false);
    expect(result.missingPrices).toEqual(['ing-2']);
  });

  it('preço zero não é preço ausente', () => {
    expect(lotCost([item({ unitPrice: 0 })], 0, 0)).toEqual({
      costTotal: 0,
      costComplete: true,
      missingPrices: [],
    });
  });
});

describe('summarizeLot', () => {
  // Uma linha de 80 kg a R$ 2,50/kg = R$ 200,00 de custo real.
  const base = (
    overrides: Partial<LotSummaryInput> = {},
  ): LotSummaryInput => ({
    plannedWeight: 3600,
    plannedPortions: 24,
    actualWeight: 3300,
    actualPortions: 22,
    rejectedPortions: 0,
    leftoverWeight: null,
    leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
    packagingCost: 0,
    otherCosts: 0,
    consumptions: [
      item({ quantity: 80_000, unit: Unit.G, ingredientUnit: Unit.KG }),
    ],
    ...overrides,
  });

  it('calcula aderência, desvio e custo por porção do cenário do spec', () => {
    const summary = summarizeLot(base());

    expect(summary.adherence).toBeCloseTo(22 / 24, 10);
    expect(summary.deviationPortions).toBe(-2);
    expect(summary.conformingPortions).toBe(22);
    expect(summary.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('usa porções conformes descontando rejeitadas', () => {
    const summary = summarizeLot(
      base({ actualPortions: 24, rejectedPortions: 2 }),
    );

    expect(summary.conformingPortions).toBe(22);
    expect(summary.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('sem porção conforme não divide por zero', () => {
    const summary = summarizeLot(
      base({ actualPortions: 2, rejectedPortions: 2 }),
    );

    expect(summary.conformingPortions).toBe(0);
    expect(summary.costPerPortion).toBeNull();
  });

  it('abate a sobra só em DISCOUNT_FROM_COST', () => {
    const discounted = summarizeLot(
      base({
        leftoverWeight: 300,
        leftoverPolicy: LeftoverPolicy.DISCOUNT_FROM_COST,
      }),
    );
    expect(discounted.leftoverValue).toBeCloseTo(300 * (200 / 3300), 10);
    expect(discounted.costPerPortion).toBeCloseTo(
      (200 - 300 * (200 / 3300)) / 22,
      10,
    );

    const allToPortions = summarizeLot(base({ leftoverWeight: 300 }));
    expect(allToPortions.leftoverValue).toBeCloseTo(300 * (200 / 3300), 10);
    expect(allToPortions.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('sem planejado não inventa aderência nem desvio', () => {
    const summary = summarizeLot(
      base({ plannedPortions: null, plannedWeight: null }),
    );

    expect(summary.adherence).toBeNull();
    expect(summary.deviationPortions).toBeNull();
  });
});
```

```bash
npx jest src/production/production.calculation.spec.ts
```

Esperado: falha por módulo inexistente.

- [ ] **Step 2: Implementar `production.calculation.ts`**

Sem acesso a banco, sem arredondamento. Reaproveitar as funções existentes; não reimplementar conversão nem aderência. Erros de conversão continuam sendo `CalculationError`.

```ts
import { LeftoverPolicy, Unit } from '@prisma/client';
import { costPerPortion } from '../technical-sheets/calculation/cost';
import {
  adherence,
  deviationPortions,
} from '../technical-sheets/calculation/portions';
import { convertQuantity } from '../technical-sheets/calculation/units';

// ...interfaces deste task...

export function consumptionCost(input: LotConsumptionInput): ConsumptionCost {
  const quantityInIngredientUnit = convertQuantity(
    input.quantity,
    input.unit,
    input.ingredientUnit,
  );

  return {
    quantityInIngredientUnit,
    lineCost:
      input.unitPrice === null
        ? null
        : quantityInIngredientUnit * input.unitPrice,
  };
}

export function lotCost(
  consumptions: LotConsumptionInput[],
  packagingCost: number,
  otherCosts: number,
): { costTotal: number; costComplete: boolean; missingPrices: string[] } {
  let costTotal = packagingCost + otherCosts;
  let costComplete = true;
  const missingPrices: string[] = [];

  for (const consumption of consumptions) {
    const { lineCost } = consumptionCost(consumption);
    if (lineCost === null) {
      costComplete = false;
      if (!missingPrices.includes(consumption.ingredientId)) {
        missingPrices.push(consumption.ingredientId);
      }
      continue;
    }
    costTotal += lineCost;
  }

  return { costTotal, costComplete, missingPrices };
}

export function summarizeLot(input: LotSummaryInput): LotSummary {
  const { costTotal, costComplete, missingPrices } = lotCost(
    input.consumptions,
    input.packagingCost,
    input.otherCosts,
  );

  const conformingPortions =
    input.actualPortions === null
      ? null
      : Math.max(input.actualPortions - (input.rejectedPortions ?? 0), 0);

  const adherencePortions =
    input.plannedPortions !== null && input.plannedPortions > 0
      ? input.plannedPortions
      : null;

  const adherenceValue =
    input.actualPortions !== null && adherencePortions !== null
      ? adherence(input.actualPortions, adherencePortions)
      : null;

  const deviationValue =
    input.actualPortions !== null && input.plannedPortions !== null
      ? deviationPortions(input.actualPortions, input.plannedPortions)
      : null;

  const leftoverValue =
    input.leftoverWeight !== null &&
    input.actualWeight !== null &&
    input.actualWeight > 0
      ? input.leftoverWeight * (costTotal / input.actualWeight)
      : 0;

  const perPortion =
    conformingPortions !== null && conformingPortions > 0
      ? costPerPortion(
          costTotal,
          conformingPortions,
          input.leftoverPolicy,
          leftoverValue,
        )
      : null;

  return {
    plannedWeight: input.plannedWeight,
    plannedPortions: input.plannedPortions,
    actualWeight: input.actualWeight,
    actualPortions: input.actualPortions,
    rejectedPortions: input.rejectedPortions,
    conformingPortions,
    adherence: adherenceValue,
    deviationPortions: deviationValue,
    leftoverWeight: input.leftoverWeight,
    leftoverValue,
    costTotal,
    costComplete,
    missingPrices,
    costPerPortion: perPortion,
  };
}
```

- [ ] **Step 3: Rodar o teste da task**

```bash
npx jest src/production/production.calculation.spec.ts
```

Esperado: verde.

- [ ] **Step 4: Commit**

```bash
git add src/production/production.calculation.ts src/production/production.calculation.spec.ts
git commit -m "feat(production): add lot cost and summary calculations"
```

---

### Task 3: Módulo, criação idempotente, lista e detalhe

**Files:**
- Create: `src/production/production.types.ts`
- Create: `src/production/production.service.ts`
- Create: `src/production/production.controller.ts`
- Create: `src/production/production.module.ts`
- Create: `src/production/dto/production-planning.dto.ts`
- Create: `src/production/dto/create-production-order.dto.ts`
- Create: `src/production/production.service.spec.ts`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `ProductionStatus`, `RevisionStatus`, `Prisma` de `@prisma/client`; `PrismaService`; `summarizeLot`, `LotSummary`, `LotConsumptionInput` da Task 2.
- Produces (para as Tasks 4–8):

```ts
// production.types.ts
export interface ProductionOrderDetail {
  id: string;
  restaurantId: string;
  code: string;
  status: ProductionStatus;
  sheetRevisionId: string;
  plannedWeight: number | null;
  plannedPortions: number | null;
  actualWeight: number | null;
  actualPortions: number | null;
  rejectedPortions: number | null;
  leftoverWeight: number | null;
  leftoverDestination: string | null;
  packagingCost: number | null;
  otherCosts: number | null;
  equipment: string | null;
  program: string | null;
  gn: string | null;
  batches: number | null;
  shift: string | null;
  team: string | null;
  startAt: Date | null;
  endAt: Date | null;
  notes: string | null;
  version: number;
  createdBy: string;
  closedBy: string | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  sheet: { id: string; code: string; name: string };
  revision: {
    id: string;
    revisionNumber: number;
    status: RevisionStatus;
    yieldWeight: number | null;
    yieldUnit: Unit;
    standardPortion: number | null;
    portionUnit: Unit;
    plannedPortions: number | null;
    leftoverPolicy: LeftoverPolicy;
    approvedAt: Date | null;
  };
  consumptions: ProductionConsumptionDetail[];
  controls: ProductionControlDetail[];
  summary: LotSummary;
}

export interface ProductionConsumptionDetail {
  id: string;
  ingredientId: string;
  ingredientName: string;
  ingredientUnit: Unit;
  sourceLot: string | null;
  quantity: number;
  unit: Unit;
  quantityInIngredientUnit: number;
  unitPrice: number | null;
  priceValidFrom: Date | null;
  priceMissing: boolean;
  lineCost: number | null;
  notes: string | null;
}

export interface ProductionControlDetail {
  id: string;
  orderId: string;
  stepId: string | null;
  type: ControlType;
  measuredAt: Date;
  value: number;
  unit: string;
  limitMin: number | null;
  limitMax: number | null;
  popRef: string | null;
  operator: string | null;
  action: string | null;
  notes: string | null;
}
```

`ProductionService` (métodos entregues nesta task; as Tasks 4–8 acrescentam):

```ts
async create(dto: CreateProductionOrderDto, userId: string, restaurantId: string): Promise<ProductionOrderDetail>;
async findAll(
  query: { status?: ProductionStatus; from?: Date; to?: Date },
  restaurantId: string,
): Promise<ProductionOrderDetail[]>;
async findOne(id: string, restaurantId: string): Promise<ProductionOrderDetail>;
```

- [ ] **Step 1: Escrever os testes que falham**

```ts
import { Test } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  LeftoverPolicy,
  Prisma,
  ProductionStatus,
  RevisionStatus,
  Unit,
} from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { ProductionService } from './production.service';

const revisionFixture = {
  id: 'rev-1',
  sheetId: 'sheet-1',
  revisionNumber: 1,
  status: RevisionStatus.APPROVED,
  supersededAt: null,
  yieldWeight: new Prisma.Decimal('3.6'),
  yieldUnit: Unit.KG,
  standardPortion: new Prisma.Decimal('150'),
  portionUnit: Unit.G,
  plannedPortions: 24,
  leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
  approvedAt: new Date('2026-12-01T10:00:00Z'),
  sheet: { id: 'sheet-1', code: 'PROT-001', name: 'Peito de frango' },
};

const orderFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'order-1',
  restaurantId: 'rest-1',
  code: 'LOTE-1',
  status: ProductionStatus.PLANNED,
  sheetRevisionId: 'rev-1',
  plannedWeight: new Prisma.Decimal('3.6'),
  plannedPortions: 24,
  actualWeight: null,
  actualPortions: null,
  rejectedPortions: null,
  leftoverWeight: null,
  leftoverDestination: null,
  packagingCost: null,
  otherCosts: null,
  equipment: null,
  program: null,
  gn: null,
  batches: null,
  shift: null,
  team: null,
  startAt: null,
  endAt: null,
  notes: null,
  version: 1,
  createdBy: 'user-1',
  closedBy: null,
  closedAt: null,
  createdAt: new Date('2026-12-12T10:00:00Z'),
  updatedAt: new Date('2026-12-12T10:00:00Z'),
  sheetRevision: revisionFixture,
  consumptions: [],
  controls: [],
  ...overrides,
});

const mockPrisma = {
  productionOrder: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
  },
  technicalSheetRevision: { findFirst: jest.fn() },
};

describe('ProductionService — criação e leitura', () => {
  let service: ProductionService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('cria lote herdando o planejado da revisão', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockPrisma.productionOrder.create.mockResolvedValue(orderFixture());

    const result = await service.create(
      { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          restaurantId: 'rest-1',
          code: 'LOTE-1',
          sheetRevisionId: 'rev-1',
          status: ProductionStatus.PLANNED,
          plannedWeight: new Prisma.Decimal('3.6'),
          plannedPortions: 24,
          createdBy: 'user-1',
        }),
      }),
    );
    expect(result.status).toBe(ProductionStatus.PLANNED);
    expect(result.plannedWeight).toBe(3.6);
  });

  it('usa o planejado explícito do DTO quando informado', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(
      revisionFixture,
    );
    mockPrisma.productionOrder.create.mockResolvedValue(
      orderFixture({
        plannedWeight: new Prisma.Decimal('5'),
        plannedPortions: 30,
      }),
    );

    await service.create(
      {
        code: 'LOTE-1',
        sheetRevisionId: 'rev-1',
        plannedWeight: 5,
        plannedPortions: 30,
      },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.productionOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ plannedWeight: 5, plannedPortions: 30 }),
      }),
    );
  });

  it('devolve o lote existente sem duplicar o código', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(orderFixture());

    const result = await service.create(
      { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.productionOrder.create).not.toHaveBeenCalled();
    expect(mockPrisma.technicalSheetRevision.findFirst).not.toHaveBeenCalled();
    expect(result.id).toBe('order-1');
  });

  it('recusa revisão em rascunho', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
      ...revisionFixture,
      status: RevisionStatus.DRAFT,
    });

    await expect(
      service.create(
        { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('recusa revisão supersedida', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
      ...revisionFixture,
      supersededAt: new Date(),
    });

    await expect(
      service.create(
        { code: 'LOTE-1', sheetRevisionId: 'rev-1' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('não encontra revisão de outro restaurante', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

    await expect(
      service.create(
        { code: 'LOTE-1', sheetRevisionId: 'rev-x' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('lista com filtros e escopo do restaurante', async () => {
    const from = new Date('2026-12-01T00:00:00Z');
    const to = new Date('2026-12-31T23:59:59Z');
    mockPrisma.productionOrder.findMany.mockResolvedValue([orderFixture()]);

    const result = await service.findAll(
      { status: ProductionStatus.PLANNED, from, to },
      'rest-1',
    );

    expect(mockPrisma.productionOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          restaurantId: 'rest-1',
          status: ProductionStatus.PLANNED,
          createdAt: { gte: from, lte: to },
        },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result[0].summary.adherence).toBeNull();
  });

  it('detalhe calcula resumo e não vaza lote de outro restaurante', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(
      orderFixture({
        actualWeight: new Prisma.Decimal('3300'),
        actualPortions: 22,
      }),
    );

    const detail = await service.findOne('order-1', 'rest-1');
    expect(detail.summary.adherence).toBeCloseTo(22 / 24, 10);
    expect(detail.summary.deviationPortions).toBe(-2);

    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    await expect(service.findOne('order-1', 'rest-2')).rejects.toThrow(
      NotFoundException,
    );
  });
});
```

```bash
npx jest src/production/production.service.spec.ts
```

Esperado: falha por módulo inexistente.

- [ ] **Step 2: Criar DTOs**

`ProductionPlanningDto` (todos opcionais, com `@ToNumber()` nos numéricos e vírgula aceita):

```ts
export class ProductionPlanningDto {
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() plannedWeight?: number;
  @IsOptional() @ToNumber() @IsInt() @IsPositive() plannedPortions?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) packagingCost?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) otherCosts?: number;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() program?: string;
  @IsOptional() @IsString() gn?: string;
  @IsOptional() @ToNumber() @IsInt() @IsPositive() batches?: number;
  @IsOptional() @IsString() shift?: string;
  @IsOptional() @IsString() team?: string;
  @IsOptional() @IsDateString() startAt?: string;
  @IsOptional() @IsString() notes?: string;
}
```

`CreateProductionOrderDto extends ProductionPlanningDto` acrescenta:

```ts
@IsString() @MinLength(1) code: string;
@IsString() @MinLength(1) sheetRevisionId: string;
```

- [ ] **Step 3: Implementar o service**

Include padrão do detalhe, no escopo do módulo (para o tipo do payload):

```ts
const ORDER_INCLUDE = {
  sheetRevision: {
    include: { sheet: { select: { id: true, code: true, name: true } } },
  },
  consumptions: {
    include: {
      ingredient: { select: { id: true, name: true, unit: true } },
    },
  },
  controls: { orderBy: { measuredAt: 'asc' as const } },
};

type OrderWithRelations = Prisma.ProductionOrderGetPayload<{
  include: typeof ORDER_INCLUDE;
}>;

type ConsumptionWithIngredient = Prisma.ProductionConsumptionGetPayload<{
  include: { ingredient: { select: { id: true; name: true; unit: true } } };
}>;
```

```ts
async create(
  dto: CreateProductionOrderDto,
  userId: string,
  restaurantId: string,
): Promise<ProductionOrderDetail> {
  const existing = await this.prisma.productionOrder.findFirst({
    where: { restaurantId, code: dto.code },
    include: ORDER_INCLUDE,
  });
  if (existing) return this.toDetail(existing);

  const revision = await this.prisma.technicalSheetRevision.findFirst({
    where: { id: dto.sheetRevisionId, sheet: { restaurantId } },
    include: { sheet: { select: { id: true, code: true, name: true } } },
  });
  if (!revision) throw new NotFoundException('Revisão não encontrada');
  if (
    revision.status !== RevisionStatus.APPROVED ||
    revision.supersededAt !== null
  ) {
    throw new ConflictException('Revisão não está aprovada e vigente');
  }

  try {
    const order = await this.prisma.productionOrder.create({
      data: {
        restaurantId,
        createdBy: userId,
        code: dto.code,
        sheetRevisionId: dto.sheetRevisionId,
        plannedWeight: dto.plannedWeight ?? revision.yieldWeight,
        plannedPortions: dto.plannedPortions ?? revision.plannedPortions,
        packagingCost: dto.packagingCost ?? null,
        otherCosts: dto.otherCosts ?? null,
        equipment: dto.equipment ?? null,
        program: dto.program ?? null,
        gn: dto.gn ?? null,
        batches: dto.batches ?? null,
        shift: dto.shift ?? null,
        team: dto.team ?? null,
        startAt: dto.startAt ? new Date(dto.startAt) : null,
        notes: dto.notes ?? null,
      },
      include: ORDER_INCLUDE,
    });
    return this.toDetail(order);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      const raced = await this.prisma.productionOrder.findFirst({
        where: { restaurantId, code: dto.code },
        include: ORDER_INCLUDE,
      });
      if (raced) return this.toDetail(raced);
    }
    throw error;
  }
}

async findAll(
  query: { status?: ProductionStatus; from?: Date; to?: Date },
  restaurantId: string,
): Promise<ProductionOrderDetail[]> {
  const orders = await this.prisma.productionOrder.findMany({
    where: {
      restaurantId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.from || query.to
        ? { createdAt: { gte: query.from, lte: query.to } }
        : {}),
    },
    orderBy: { createdAt: 'desc' },
    include: ORDER_INCLUDE,
  });
  return orders.map((order) => this.toDetail(order));
}

async findOne(id: string, restaurantId: string) {
  const order = await this.prisma.productionOrder.findFirst({
    where: { id, restaurantId },
    include: ORDER_INCLUDE,
  });
  if (!order) throw new NotFoundException('Lote não encontrado');
  return this.toDetail(order);
}

private toDetail(order: OrderWithRelations): ProductionOrderDetail {
  const consumptions = order.consumptions.map((consumption) =>
    this.toConsumption(consumption),
  );

  const summary = summarizeLot({
    plannedWeight: this.numberOrNull(order.plannedWeight),
    plannedPortions: order.plannedPortions,
    actualWeight: this.numberOrNull(order.actualWeight),
    actualPortions: order.actualPortions,
    rejectedPortions: order.rejectedPortions,
    leftoverWeight: this.numberOrNull(order.leftoverWeight),
    leftoverPolicy: order.sheetRevision.leftoverPolicy,
    packagingCost: this.numberOrNull(order.packagingCost) ?? 0,
    otherCosts: this.numberOrNull(order.otherCosts) ?? 0,
    consumptions: consumptions.map((consumption) => ({
      ingredientId: consumption.ingredientId,
      ingredientName: consumption.ingredientName,
      quantity: consumption.quantity,
      unit: consumption.unit,
      ingredientUnit: consumption.ingredientUnit,
      unitPrice: consumption.unitPrice,
    })),
  });

  return {
    id: order.id,
    restaurantId: order.restaurantId,
    code: order.code,
    status: order.status,
    sheetRevisionId: order.sheetRevisionId,
    plannedWeight: this.numberOrNull(order.plannedWeight),
    plannedPortions: order.plannedPortions,
    actualWeight: this.numberOrNull(order.actualWeight),
    actualPortions: order.actualPortions,
    rejectedPortions: order.rejectedPortions,
    leftoverWeight: this.numberOrNull(order.leftoverWeight),
    leftoverDestination: order.leftoverDestination,
    packagingCost: this.numberOrNull(order.packagingCost),
    otherCosts: this.numberOrNull(order.otherCosts),
    equipment: order.equipment,
    program: order.program,
    gn: order.gn,
    batches: order.batches,
    shift: order.shift,
    team: order.team,
    startAt: order.startAt,
    endAt: order.endAt,
    notes: order.notes,
    version: order.version,
    createdBy: order.createdBy,
    closedBy: order.closedBy,
    closedAt: order.closedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    sheet: order.sheetRevision.sheet,
    revision: {
      id: order.sheetRevision.id,
      revisionNumber: order.sheetRevision.revisionNumber,
      status: order.sheetRevision.status,
      yieldWeight: this.numberOrNull(order.sheetRevision.yieldWeight),
      yieldUnit: order.sheetRevision.yieldUnit,
      standardPortion: this.numberOrNull(order.sheetRevision.standardPortion),
      portionUnit: order.sheetRevision.portionUnit,
      plannedPortions: order.sheetRevision.plannedPortions,
      leftoverPolicy: order.sheetRevision.leftoverPolicy,
      approvedAt: order.sheetRevision.approvedAt,
    },
    consumptions,
    controls: order.controls.map((control) => this.toControl(control)),
    summary,
  };
}

private toConsumption(
  consumption: ConsumptionWithIngredient,
): ProductionConsumptionDetail {
  const { quantityInIngredientUnit, lineCost } = consumptionCost({
    ingredientId: consumption.ingredientId,
    ingredientName: consumption.ingredient.name,
    quantity: Number(consumption.quantity),
    unit: consumption.unit,
    ingredientUnit: consumption.ingredient.unit,
    unitPrice: this.numberOrNull(consumption.unitPrice),
  });

  return {
    id: consumption.id,
    ingredientId: consumption.ingredientId,
    ingredientName: consumption.ingredient.name,
    ingredientUnit: consumption.ingredient.unit,
    sourceLot: consumption.sourceLot,
    quantity: Number(consumption.quantity),
    unit: consumption.unit,
    quantityInIngredientUnit,
    unitPrice: this.numberOrNull(consumption.unitPrice),
    priceValidFrom: consumption.priceValidFrom,
    priceMissing: consumption.priceMissing,
    lineCost,
    notes: consumption.notes,
  };
}

private numberOrNull(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value);
}
```

`toControl` mapeia `Decimal` de `value`/`limitMin`/`limitMax` com `numberOrNull`, exceto `value` que é obrigatório (`Number`).

- [ ] **Step 4: Controller e módulo**

`production.controller.ts` nesta task (as rotas seguintes entram nas próximas):

```ts
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ProductionStatus, UserRole } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateProductionOrderDto } from './dto/create-production-order.dto';
import { ProductionService } from './production.service';

@Controller('production/orders')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class ProductionController {
  constructor(private readonly productionService: ProductionService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.CHEF, UserRole.COOK)
  async findAll(
    @Query() query: { status?: string; from?: string; to?: string },
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.productionService.findAll(
      {
        status: this.parseStatus(query.status),
        from: this.parseDate(query.from, 'from'),
        to: this.parseDate(query.to, 'to'),
      },
      user.restaurantId,
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateProductionOrderDto,
    @CurrentUser() user: { userId: string; restaurantId: string },
  ) {
    return this.productionService.create(dto, user.userId, user.restaurantId);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.CHEF, UserRole.COOK)
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: { restaurantId: string },
  ) {
    return this.productionService.findOne(id, user.restaurantId);
  }

  private parseStatus(status?: string): ProductionStatus | undefined {
    if (status === undefined || status === '') return undefined;
    if (!Object.values(ProductionStatus).includes(status as ProductionStatus)) {
      throw new BadRequestException('Status de lote inválido');
    }
    return status as ProductionStatus;
  }

  private parseDate(
    value: string | undefined,
    field: string,
  ): Date | undefined {
    if (value === undefined || value === '') return undefined;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`Período inválido (${field})`);
    }
    return date;
  }
}
```

Os imports de `Delete`, `Header`, `Patch` e os DTOs das próximas tasks entram junto com as rotas correspondentes.

`production.module.ts` registra service + controller; importar em `AppModule`.

- [ ] **Step 5: Rodar os testes da task**

```bash
npx jest src/production/production.service.spec.ts
```

Esperado: verde.

- [ ] **Step 6: Commit**

```bash
git add src/production src/app.module.ts
git commit -m "feat(production): create and read production orders"
```

---

### Task 4: Planejamento e ciclo de vida (`PATCH`, `start`, `cancel`)

**Files:**
- Create: `src/production/dto/update-production-order.dto.ts`
- Modify: `src/production/production.service.ts`
- Modify: `src/production/production.controller.ts`
- Modify: `src/production/production.service.spec.ts`

**Interfaces:**
- Consumes: `ProductionPlanningDto` e `toDetail` da Task 3.
- Produces (para as Tasks 5–8):

```ts
async update(id: string, dto: UpdateProductionOrderDto, restaurantId: string): Promise<ProductionOrderDetail>;
async start(id: string, restaurantId: string): Promise<ProductionOrderDetail>;
async cancel(id: string, restaurantId: string): Promise<ProductionOrderDetail>;
```

`UpdateProductionOrderDto extends ProductionPlanningDto` acrescenta:

```ts
@ToNumber() @IsInt() @Min(1) version: number;
```

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar ao `production.service.spec.ts` (reutilizando `orderFixture`, `mockPrisma` e imports da Task 3):

```ts
describe('ProductionService — ciclo', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: {
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('atualiza lote planejado quando a versão confere', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ version: 2, plannedPortions: 30 }),
    );

    const result = await service.update(
      'order-1',
      { version: 1, plannedPortions: 30 },
      'rest-1',
    );

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: ProductionStatus.PLANNED,
        version: 1,
      },
      data: { plannedPortions: 30, version: { increment: 1 } },
    });
    expect(result.version).toBe(2);
  });

  it('recusa versão divergente com 409', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue({ id: 'order-1' });

    await expect(
      service.update('order-1', { version: 1, plannedPortions: 30 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('não encontra lote de outro restaurante no update', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue(null);

    await expect(
      service.update('order-1', { version: 1, plannedPortions: 30 }, 'rest-2'),
    ).rejects.toThrow(NotFoundException);
  });

  it('inicia lote planejado e incrementa a versão', async () => {
    tx.productionOrder.findFirst
      .mockResolvedValueOnce({ id: 'order-1', startAt: null })
      .mockResolvedValueOnce(
        orderFixture({
          status: ProductionStatus.IN_PROGRESS,
          version: 2,
        }),
      );
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.start('order-1', 'rest-1');

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: ProductionStatus.PLANNED,
      },
      data: {
        status: ProductionStatus.IN_PROGRESS,
        startAt: expect.any(Date),
        version: { increment: 1 },
      },
    });
    expect(result.status).toBe(ProductionStatus.IN_PROGRESS);
  });

  it('recusa iniciar lote que não está planejado', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({ id: 'order-1', startAt: null });
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.start('order-1', 'rest-1')).rejects.toThrow(
      ConflictException,
    );
  });

  it('cancela lote planejado ou em andamento', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 1 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CANCELLED, version: 2 }),
    );

    const result = await service.cancel('order-1', 'rest-1');

    expect(tx.productionOrder.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        restaurantId: 'rest-1',
        status: {
          in: [ProductionStatus.PLANNED, ProductionStatus.IN_PROGRESS],
        },
      },
      data: {
        status: ProductionStatus.CANCELLED,
        version: { increment: 1 },
      },
    });
    expect(result.status).toBe(ProductionStatus.CANCELLED);
  });

  it('recusa cancelar lote fechado', async () => {
    tx.productionOrder.updateMany.mockResolvedValue({ count: 0 });
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CLOSED }),
    );

    await expect(service.cancel('order-1', 'rest-1')).rejects.toThrow(
      ConflictException,
    );
  });
});
```

```bash
npx jest src/production/production.service.spec.ts -t "ciclo"
```

Esperado: falha (métodos ausentes).

- [ ] **Step 2: Implementar**

```ts
private planningData(dto: UpdateProductionOrderDto): Prisma.ProductionOrderUpdateManyMutationInput {
  return {
    ...(dto.plannedWeight !== undefined ? { plannedWeight: dto.plannedWeight } : {}),
    ...(dto.plannedPortions !== undefined ? { plannedPortions: dto.plannedPortions } : {}),
    ...(dto.packagingCost !== undefined ? { packagingCost: dto.packagingCost } : {}),
    ...(dto.otherCosts !== undefined ? { otherCosts: dto.otherCosts } : {}),
    ...(dto.equipment !== undefined ? { equipment: dto.equipment } : {}),
    ...(dto.program !== undefined ? { program: dto.program } : {}),
    ...(dto.gn !== undefined ? { gn: dto.gn } : {}),
    ...(dto.batches !== undefined ? { batches: dto.batches } : {}),
    ...(dto.shift !== undefined ? { shift: dto.shift } : {}),
    ...(dto.team !== undefined ? { team: dto.team } : {}),
    ...(dto.startAt !== undefined ? { startAt: new Date(dto.startAt) } : {}),
    ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
  };
}

private async reloadDetail(
  tx: Prisma.TransactionClient,
  id: string,
  restaurantId: string,
): Promise<ProductionOrderDetail> {
  const order = await tx.productionOrder.findFirst({
    where: { id, restaurantId },
    include: ORDER_INCLUDE,
  });
  if (!order) throw new NotFoundException('Lote não encontrado');
  return this.toDetail(order);
}

async update(
  id: string,
  dto: UpdateProductionOrderDto,
  restaurantId: string,
): Promise<ProductionOrderDetail> {
  return this.prisma.$transaction(async (tx) => {
    const result = await tx.productionOrder.updateMany({
      where: {
        id,
        restaurantId,
        status: ProductionStatus.PLANNED,
        version: dto.version,
      },
      data: {
        ...this.planningData(dto),
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      const exists = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Lote não encontrado');
      throw new ConflictException(
        'Lote alterado por outro usuário ou fora do status planejado',
      );
    }

    return this.reloadDetail(tx, id, restaurantId);
  });
}

async start(id: string, restaurantId: string): Promise<ProductionOrderDetail> {
  return this.prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      select: { id: true, startAt: true },
    });
    if (!order) throw new NotFoundException('Lote não encontrado');

    const result = await tx.productionOrder.updateMany({
      where: { id, restaurantId, status: ProductionStatus.PLANNED },
      data: {
        status: ProductionStatus.IN_PROGRESS,
        startAt: order.startAt ?? new Date(),
        version: { increment: 1 },
      },
    });
    if (result.count === 0) {
      throw new ConflictException('Só é possível iniciar um lote planejado');
    }

    return this.reloadDetail(tx, id, restaurantId);
  });
}

async cancel(id: string, restaurantId: string): Promise<ProductionOrderDetail> {
  return this.prisma.$transaction(async (tx) => {
    const result = await tx.productionOrder.updateMany({
      where: {
        id,
        restaurantId,
        status: {
          in: [ProductionStatus.PLANNED, ProductionStatus.IN_PROGRESS],
        },
      },
      data: {
        status: ProductionStatus.CANCELLED,
        version: { increment: 1 },
      },
    });

    if (result.count === 0) {
      const exists = await tx.productionOrder.findFirst({
        where: { id, restaurantId },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Lote não encontrado');
      throw new ConflictException(
        'Só é possível cancelar lote planejado ou em andamento',
      );
    }

    return this.reloadDetail(tx, id, restaurantId);
  });
}
```

Controller: `@Patch(':id')`, `@Post(':id/start')` e `@Post(':id/cancel')`; `start`/`cancel` com `@HttpCode(HttpStatus.OK)`; sem `@Roles` de método (herda `ADMIN, CHEF` da classe).

```ts
@Patch(':id')
async update(
  @Param('id') id: string,
  @Body() dto: UpdateProductionOrderDto,
  @CurrentUser() user: { restaurantId: string },
) {
  return this.productionService.update(id, dto, user.restaurantId);
}

@Post(':id/start')
@HttpCode(HttpStatus.OK)
async start(@Param('id') id: string, @CurrentUser() user: { restaurantId: string }) {
  return this.productionService.start(id, user.restaurantId);
}

@Post(':id/cancel')
@HttpCode(HttpStatus.OK)
async cancel(@Param('id') id: string, @CurrentUser() user: { restaurantId: string }) {
  return this.productionService.cancel(id, user.restaurantId);
}
```

- [ ] **Step 3: Rodar os testes da task**

```bash
npx jest src/production/production.service.spec.ts
```

Esperado: verde.

- [ ] **Step 4: Commit**

```bash
git add src/production
git commit -m "feat(production): plan, start and cancel production orders"
```

---

### Task 5: Consumos com snapshot de preço

**Files:**
- Create: `src/production/dto/create-consumption.dto.ts`
- Create: `src/production/dto/update-consumption.dto.ts`
- Modify: `src/production/production.service.ts`
- Modify: `src/production/production.controller.ts`
- Modify: `src/production/production.service.spec.ts`

**Interfaces:**
- Consumes: `consumptionCost` da Task 2; `convertQuantity`, `CalculationError`; `toDetail` da Task 3.
- Produces (para as Tasks 6–8):

```ts
async addConsumption(id: string, dto: CreateConsumptionDto, restaurantId: string): Promise<ProductionConsumptionDetail>;
async updateConsumption(
  id: string,
  consumptionId: string,
  dto: UpdateConsumptionDto,
  restaurantId: string,
): Promise<ProductionConsumptionDetail>;
async removeConsumption(id: string, consumptionId: string, restaurantId: string): Promise<void>;
```

DTOs:

```ts
export class CreateConsumptionDto {
  @IsString() @MinLength(1) ingredientId: string;
  @ToNumber() @IsNumber() @IsPositive() quantity: number;
  @IsEnum(Unit) unit: Unit;
  @IsOptional() @IsString() sourceLot?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateConsumptionDto {
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() quantity?: number;
  @IsOptional() @IsEnum(Unit) unit?: Unit;
  @IsOptional() @IsString() sourceLot?: string;
  @IsOptional() @IsString() notes?: string;
}
```

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar ao `production.service.spec.ts` (reutilizando `orderFixture`, `mockPrisma` e imports da Task 3):

```ts
const ingredientFixture = (overrides: Record<string, unknown> = {}) => ({
  id: 'ing-1',
  restaurantId: 'rest-1',
  name: 'Farinha',
  unit: Unit.KG,
  costPrice: new Prisma.Decimal('2.5'),
  createdAt: new Date('2026-01-01T00:00:00Z'),
  priceHistory: [{ changedAt: new Date('2026-11-01T00:00:00Z') }],
  ...overrides,
});

describe('ProductionService — consumos', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn() },
    ingredient: { findFirst: jest.fn() },
    productionConsumption: {
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('grava preço snapshot e converte a quantidade', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(ingredientFixture());
    tx.productionConsumption.create.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('500'),
      unit: Unit.G,
      sourceLot: null,
      unitPrice: new Prisma.Decimal('2.5'),
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    const result = await service.addConsumption(
      'order-1',
      { ingredientId: 'ing-1', quantity: 500, unit: Unit.G },
      'rest-1',
    );

    expect(tx.productionConsumption.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          orderId: 'order-1',
          ingredientId: 'ing-1',
          quantity: 500,
          unit: Unit.G,
          sourceLot: null,
          notes: null,
          unitPrice: new Prisma.Decimal('2.5'),
          priceValidFrom: new Date('2026-11-01T00:00:00Z'),
          priceMissing: false,
        },
      }),
    );
    expect(result.quantityInIngredientUnit).toBe(0.5);
    expect(result.lineCost).toBe(1.25);
  });

  it('marca preço ausente como incompleto, sem virar zero', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(
      ingredientFixture({ costPrice: null, priceHistory: [] }),
    );
    tx.productionConsumption.create.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('1'),
      unit: Unit.KG,
      sourceLot: null,
      unitPrice: null,
      priceValidFrom: new Date('2026-01-01T00:00:00Z'),
      priceMissing: true,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    const result = await service.addConsumption(
      'order-1',
      { ingredientId: 'ing-1', quantity: 1, unit: Unit.KG },
      'rest-1',
    );

    expect(tx.productionConsumption.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          unitPrice: null,
          priceMissing: true,
          priceValidFrom: new Date('2026-01-01T00:00:00Z'),
        }),
      }),
    );
    expect(result.lineCost).toBeNull();
  });

  it('recusa unidade incompatível com 400', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(ingredientFixture());

    await expect(
      service.addConsumption(
        'order-1',
        { ingredientId: 'ing-1', quantity: 1, unit: Unit.L },
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa consumo em lote que não está em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.CLOSED,
    });

    await expect(
      service.addConsumption(
        'order-1',
        { ingredientId: 'ing-1', quantity: 1, unit: Unit.KG },
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('não encontra insumo de outro restaurante', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.ingredient.findFirst.mockResolvedValue(null);

    await expect(
      service.addConsumption(
        'order-1',
        { ingredientId: 'ing-x', quantity: 1, unit: Unit.KG },
        'rest-2',
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('edita quantidade sem reprecificar o consumo', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionConsumption.findFirst.mockResolvedValue({
      id: 'cons-1',
      orderId: 'order-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('500'),
      unit: Unit.G,
      unitPrice: new Prisma.Decimal('2.5'),
      sourceLot: null,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });
    tx.productionConsumption.update.mockResolvedValue({
      id: 'cons-1',
      ingredientId: 'ing-1',
      quantity: new Prisma.Decimal('750'),
      unit: Unit.G,
      sourceLot: null,
      unitPrice: new Prisma.Decimal('2.5'),
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      notes: null,
      ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
    });

    const result = await service.updateConsumption(
      'order-1',
      'cons-1',
      { quantity: 750 },
      'rest-1',
    );

    expect(tx.productionConsumption.update).toHaveBeenCalledWith({
      where: { id: 'cons-1' },
      data: { quantity: 750 },
      include: { ingredient: { select: { id: true, name: true, unit: true } } },
    });
    expect(result.unitPrice).toBe(2.5);
    expect(result.lineCost).toBe(1.875);
  });

  it('recusa editar consumo de lote fechado', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.CLOSED,
    });

    await expect(
      service.updateConsumption('order-1', 'cons-1', { quantity: 750 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });
});
```

```bash
npx jest src/production/production.service.spec.ts -t "consumo"
```

Esperado: falha.

- [ ] **Step 2: Implementar**

```ts
async addConsumption(
  id: string,
  dto: CreateConsumptionDto,
  restaurantId: string,
): Promise<ProductionConsumptionDetail> {
  return this.prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    if (order.status !== ProductionStatus.IN_PROGRESS) {
      throw new ConflictException(
        'Consumo só pode ser registrado em lote em andamento',
      );
    }

    const ingredient = await tx.ingredient.findFirst({
      where: { id: dto.ingredientId, restaurantId },
      include: {
        priceHistory: { orderBy: { changedAt: 'desc' as const }, take: 1 },
      },
    });
    if (!ingredient) throw new NotFoundException('Insumo não encontrado');

    try {
      convertQuantity(dto.quantity, dto.unit, ingredient.unit);
    } catch (error) {
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }

    const unitPrice =
      ingredient.costPrice === null ? null : Number(ingredient.costPrice);

    const created = await tx.productionConsumption.create({
      data: {
        orderId: id,
        ingredientId: ingredient.id,
        quantity: dto.quantity,
        unit: dto.unit,
        sourceLot: dto.sourceLot ?? null,
        notes: dto.notes ?? null,
        unitPrice,
        priceValidFrom:
          ingredient.priceHistory[0]?.changedAt ?? ingredient.createdAt,
        priceMissing: unitPrice === null,
      },
      include: { ingredient: { select: { id: true, name: true, unit: true } } },
    });

    return this.toConsumption(created);
  });
}

async updateConsumption(
  id: string,
  consumptionId: string,
  dto: UpdateConsumptionDto,
  restaurantId: string,
): Promise<ProductionConsumptionDetail> {
  return this.prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    if (order.status !== ProductionStatus.IN_PROGRESS) {
      throw new ConflictException(
        'Consumo só pode ser alterado em lote em andamento',
      );
    }

    const consumption = await tx.productionConsumption.findFirst({
      where: { id: consumptionId, orderId: id },
      include: { ingredient: { select: { id: true, name: true, unit: true } } },
    });
    if (!consumption) throw new NotFoundException('Consumo não encontrado');

    const quantity = dto.quantity ?? Number(consumption.quantity);
    const unit = dto.unit ?? consumption.unit;
    try {
      convertQuantity(quantity, unit, consumption.ingredient.unit);
    } catch (error) {
      if (error instanceof CalculationError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }

    const updated = await tx.productionConsumption.update({
      where: { id: consumptionId },
      data: {
        ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.sourceLot !== undefined ? { sourceLot: dto.sourceLot } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
      include: { ingredient: { select: { id: true, name: true, unit: true } } },
    });

    return this.toConsumption(updated);
  });
}

async removeConsumption(
  id: string,
  consumptionId: string,
  restaurantId: string,
): Promise<void> {
  return this.prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    if (order.status !== ProductionStatus.IN_PROGRESS) {
      throw new ConflictException(
        'Consumo só pode ser removido em lote em andamento',
      );
    }

    const result = await tx.productionConsumption.deleteMany({
      where: { id: consumptionId, orderId: id },
    });
    if (result.count === 0) throw new NotFoundException('Consumo não encontrado');
  });
}
```

Controller:

```ts
@Post(':id/consumptions')
@HttpCode(HttpStatus.CREATED)
async addConsumption(
  @Param('id') id: string,
  @Body() dto: CreateConsumptionDto,
  @CurrentUser() user: { restaurantId: string },
) {
  return this.productionService.addConsumption(id, dto, user.restaurantId);
}

@Patch(':id/consumptions/:consumptionId')
async updateConsumption(
  @Param('id') id: string,
  @Param('consumptionId') consumptionId: string,
  @Body() dto: UpdateConsumptionDto,
  @CurrentUser() user: { restaurantId: string },
) {
  return this.productionService.updateConsumption(
    id,
    consumptionId,
    dto,
    user.restaurantId,
  );
}

@Delete(':id/consumptions/:consumptionId')
@HttpCode(HttpStatus.NO_CONTENT)
async removeConsumption(
  @Param('id') id: string,
  @Param('consumptionId') consumptionId: string,
  @CurrentUser() user: { restaurantId: string },
) {
  return this.productionService.removeConsumption(
    id,
    consumptionId,
    user.restaurantId,
  );
}
```

- [ ] **Step 3: Rodar os testes da task**

```bash
npx jest src/production/production.service.spec.ts
```

Esperado: verde.

- [ ] **Step 4: Commit**

```bash
git add src/production
git commit -m "feat(production): record consumptions with price snapshot"
```

---

### Task 6: Controles do diário

**Files:**
- Create: `src/production/dto/create-control.dto.ts`
- Modify: `src/production/production.service.ts`
- Modify: `src/production/production.controller.ts`
- Modify: `src/production/production.service.spec.ts`

**Interfaces:**
- Consumes: `CreateControlDto`; `ProductionControlDetail` da Task 3.
- Produces:

```ts
async addControl(id: string, dto: CreateControlDto, restaurantId: string): Promise<ProductionControlDetail>;
```

```ts
export class CreateControlDto {
  @IsEnum(ControlType) type: ControlType;
  @IsDateString() measuredAt: string;
  @ToNumber() @IsNumber() value: number;
  @IsString() @MinLength(1) unit: string;
  @IsOptional() @ToNumber() @IsNumber() limitMin?: number;
  @IsOptional() @ToNumber() @IsNumber() limitMax?: number;
  @IsOptional() @IsString() popRef?: string;
  @IsOptional() @IsString() operator?: string;
  @IsOptional() @IsString() action?: string;
  @IsOptional() @IsString() notes?: string;
}
```

- [ ] **Step 1: Escrever os testes que falham**

Acrescentar ao `production.service.spec.ts` (reutilizando `orderFixture`, `mockPrisma` e imports da Task 3):

```ts
describe('ProductionService — controles', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn() },
    productionControl: { create: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('registra controle com data convertida', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.IN_PROGRESS,
    });
    tx.productionControl.create.mockResolvedValue({
      id: 'ctrl-1',
      orderId: 'order-1',
      stepId: null,
      type: ControlType.TEMPERATURE,
      measuredAt: new Date('2026-12-12T12:00:00Z'),
      value: new Prisma.Decimal('72'),
      unit: 'C',
      limitMin: new Prisma.Decimal('70'),
      limitMax: new Prisma.Decimal('75'),
      popRef: null,
      operator: 'Chef',
      action: null,
      notes: null,
    });

    const result = await service.addControl(
      'order-1',
      {
        type: ControlType.TEMPERATURE,
        measuredAt: '2026-12-12T12:00:00.000Z',
        value: 72,
        unit: 'C',
        limitMin: 70,
        limitMax: 75,
        operator: 'Chef',
      },
      'rest-1',
    );

    expect(tx.productionControl.create).toHaveBeenCalledWith({
      data: {
        orderId: 'order-1',
        type: ControlType.TEMPERATURE,
        measuredAt: new Date('2026-12-12T12:00:00Z'),
        value: 72,
        unit: 'C',
        limitMin: 70,
        limitMax: 75,
        popRef: null,
        operator: 'Chef',
        action: null,
        notes: null,
      },
    });
    expect(result.value).toBe(72);
    expect(result.limitMax).toBe(75);
  });

  it('recusa limite mínimo maior que o máximo', async () => {
    await expect(
      service.addControl(
        'order-1',
        {
          type: ControlType.TEMPERATURE,
          measuredAt: '2026-12-12T12:00:00.000Z',
          value: 72,
          unit: 'C',
          limitMin: 80,
          limitMax: 75,
        },
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa controle fora de lote em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue({
      id: 'order-1',
      status: ProductionStatus.PLANNED,
    });

    await expect(
      service.addControl(
        'order-1',
        {
          type: ControlType.TIME,
          measuredAt: '2026-12-12T12:00:00.000Z',
          value: 5,
          unit: 'MIN',
        },
        'rest-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});
```

```bash
npx jest src/production/production.service.spec.ts -t "controle"
```

Esperado: falha.

- [ ] **Step 2: Implementar**

```ts
async addControl(
  id: string,
  dto: CreateControlDto,
  restaurantId: string,
): Promise<ProductionControlDetail> {
  if (
    dto.limitMin !== undefined &&
    dto.limitMax !== undefined &&
    dto.limitMin > dto.limitMax
  ) {
    throw new BadRequestException('Limite mínimo não pode exceder o máximo');
  }

  return this.prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    if (order.status !== ProductionStatus.IN_PROGRESS) {
      throw new ConflictException(
        'Controle só pode ser registrado em lote em andamento',
      );
    }

    const control = await tx.productionControl.create({
      data: {
        orderId: id,
        type: dto.type,
        measuredAt: new Date(dto.measuredAt),
        value: dto.value,
        unit: dto.unit,
        limitMin: dto.limitMin ?? null,
        limitMax: dto.limitMax ?? null,
        popRef: dto.popRef ?? null,
        operator: dto.operator ?? null,
        action: dto.action ?? null,
        notes: dto.notes ?? null,
      },
    });

    return this.toControl(control);
  });
}
```

Controller:

```ts
@Post(':id/controls')
@HttpCode(HttpStatus.CREATED)
async addControl(
  @Param('id') id: string,
  @Body() dto: CreateControlDto,
  @CurrentUser() user: { restaurantId: string },
) {
  return this.productionService.addControl(id, dto, user.restaurantId);
}
```

- [ ] **Step 3: Rodar os testes da task**

```bash
npx jest src/production/production.service.spec.ts
```

Esperado: verde.

- [ ] **Step 4: Commit**

```bash
git add src/production
git commit -m "feat(production): record production controls"
```

---

### Task 7: Fechamento e correção auditada

**Files:**
- Create: `src/production/dto/close-production-order.dto.ts`
- Create: `src/production/dto/correct-production-order.dto.ts`
- Modify: `src/production/production.service.ts`
- Modify: `src/production/production.controller.ts`
- Modify: `src/production/production.service.spec.ts`

**Interfaces:**
- Consumes: `summarizeLot` da Task 2; `toDetail` da Task 3; `AuditLog` do Prisma.
- Produces (para a Task 8):

```ts
async close(id: string, dto: CloseProductionOrderDto, userId: string, restaurantId: string): Promise<ProductionOrderDetail>;
async correct(id: string, dto: CorrectProductionOrderDto, userId: string, restaurantId: string): Promise<ProductionOrderDetail>;
```

DTOs:

```ts
export class CloseProductionOrderDto {
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() actualWeight?: number;
  @IsOptional() @ToNumber() @IsInt() @Min(0) actualPortions?: number;
  @IsOptional() @ToNumber() @IsInt() @Min(0) rejectedPortions?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) leftoverWeight?: number;
  @IsOptional() @IsString() leftoverDestination?: string;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) packagingCost?: number;
  @IsOptional() @ToNumber() @IsNumber() @Min(0) otherCosts?: number;
  @IsOptional() @IsString() notes?: string;
}

export class CorrectProductionOrderDto extends CloseProductionOrderDto {
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() program?: string;
  @IsOptional() @IsString() gn?: string;
  @IsOptional() @ToNumber() @IsInt() @IsPositive() batches?: number;
  @IsOptional() @IsString() shift?: string;
  @IsOptional() @IsString() team?: string;
}
```

- [ ] **Step 1: Escrever os testes que falham**

```ts
const consumptionFixture = {
  id: 'cons-1',
  orderId: 'order-1',
  ingredientId: 'ing-1',
  sourceLot: null,
  quantity: new Prisma.Decimal('80000'),
  unit: Unit.G,
  unitPrice: new Prisma.Decimal('2.5'),
  priceValidFrom: new Date('2026-11-01T00:00:00Z'),
  priceMissing: false,
  notes: null,
  ingredient: { id: 'ing-1', name: 'Farinha', unit: Unit.KG },
};

describe('ProductionService — fechamento e correção', () => {
  let service: ProductionService;
  const tx = {
    productionOrder: { findFirst: jest.fn(), update: jest.fn() },
    auditLog: { create: jest.fn() },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ProductionService,
        {
          provide: PrismaService,
          useValue: {
            ...mockPrisma,
            $transaction: jest.fn((callback) => callback(tx)),
          },
        },
      ],
    }).compile();
    service = module.get(ProductionService);
  });

  it('fecha lote em andamento e calcula aderência, desvio e custo', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({
        status: ProductionStatus.IN_PROGRESS,
        consumptions: [consumptionFixture],
      }),
    );
    tx.productionOrder.update.mockResolvedValue(
      orderFixture({
        status: ProductionStatus.CLOSED,
        actualWeight: new Prisma.Decimal('3300'),
        actualPortions: 22,
        closedBy: 'user-1',
        closedAt: new Date('2026-12-12T18:00:00Z'),
        endAt: new Date('2026-12-12T18:00:00Z'),
        version: 2,
        consumptions: [consumptionFixture],
      }),
    );

    const result = await service.close(
      'order-1',
      { actualWeight: 3300, actualPortions: 22 },
      'user-1',
      'rest-1',
    );

    expect(tx.productionOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'order-1' },
        data: expect.objectContaining({
          actualWeight: 3300,
          actualPortions: 22,
          status: ProductionStatus.CLOSED,
          closedBy: 'user-1',
          closedAt: expect.any(Date),
          version: { increment: 1 },
        }),
      }),
    );
    expect(result.summary.adherence).toBeCloseTo(22 / 24, 10);
    expect(result.summary.deviationPortions).toBe(-2);
    expect(result.summary.conformingPortions).toBe(22);
    expect(result.summary.costPerPortion).toBeCloseTo(200 / 22, 10);
  });

  it('exige peso ou porções realizadas', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.close('order-1', {}, 'user-1', 'rest-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa rejeitadas maiores que as realizadas', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.close(
        'order-1',
        { actualPortions: 22, rejectedPortions: 23 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa fechar lote fora de andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.PLANNED }),
    );

    await expect(
      service.close('order-1', { actualPortions: 22 }, 'user-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('corrige lote fechado mantendo CLOSED e gravando auditoria', async () => {
    const closed = orderFixture({
      status: ProductionStatus.CLOSED,
      actualWeight: new Prisma.Decimal('3300'),
      actualPortions: 22,
      closedBy: 'user-1',
      closedAt: new Date('2026-12-12T18:00:00Z'),
      version: 1,
    });
    tx.productionOrder.findFirst.mockResolvedValue(closed);
    tx.productionOrder.update.mockResolvedValue({
      ...closed,
      actualPortions: 23,
      version: 2,
    });
    tx.auditLog.create.mockResolvedValue({ id: 'log-1' });

    const result = await service.correct(
      'order-1',
      { version: 1, actualPortions: 23 },
      'admin-1',
      'rest-1',
    );

    expect(tx.productionOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'order-1' },
        data: {
          actualPortions: 23,
          version: { increment: 1 },
        },
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        userId: 'admin-1',
        entity: 'ProductionOrder',
        entityId: 'order-1',
        action: 'CORRECT',
        before: expect.objectContaining({ actualPortions: 22, version: 1 }),
        after: expect.objectContaining({ actualPortions: 23, version: 2 }),
      }),
    });
    expect(result.status).toBe(ProductionStatus.CLOSED);
    expect(result.version).toBe(2);
  });

  it('recusa correção com versão divergente sem gravar auditoria', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.CLOSED, version: 2 }),
    );

    await expect(
      service.correct('order-1', { version: 1, actualPortions: 23 }, 'admin-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('recusa corrigir lote em andamento', async () => {
    tx.productionOrder.findFirst.mockResolvedValue(
      orderFixture({ status: ProductionStatus.IN_PROGRESS }),
    );

    await expect(
      service.correct('order-1', { version: 1, actualPortions: 23 }, 'admin-1', 'rest-1'),
    ).rejects.toThrow(ConflictException);
  });
});
```

```bash
npx jest src/production/production.service.spec.ts -t "fech"
npx jest src/production/production.service.spec.ts -t "corre"
```

Esperado: falha.

- [ ] **Step 2: Implementar**

```ts
private closeData(
  dto: CloseProductionOrderDto,
): Prisma.ProductionOrderUpdateInput {
  return {
    ...(dto.actualWeight !== undefined ? { actualWeight: dto.actualWeight } : {}),
    ...(dto.actualPortions !== undefined
      ? { actualPortions: dto.actualPortions }
      : {}),
    ...(dto.rejectedPortions !== undefined
      ? { rejectedPortions: dto.rejectedPortions }
      : {}),
    ...(dto.leftoverWeight !== undefined
      ? { leftoverWeight: dto.leftoverWeight }
      : {}),
    ...(dto.leftoverDestination !== undefined
      ? { leftoverDestination: dto.leftoverDestination }
      : {}),
    ...(dto.packagingCost !== undefined
      ? { packagingCost: dto.packagingCost }
      : {}),
    ...(dto.otherCosts !== undefined ? { otherCosts: dto.otherCosts } : {}),
    ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
  };
}

private auditSnapshot(order: OrderWithRelations) {
  return {
    code: order.code,
    status: order.status,
    sheetRevisionId: order.sheetRevisionId,
    plannedWeight: this.numberOrNull(order.plannedWeight),
    plannedPortions: order.plannedPortions,
    actualWeight: this.numberOrNull(order.actualWeight),
    actualPortions: order.actualPortions,
    rejectedPortions: order.rejectedPortions,
    leftoverWeight: this.numberOrNull(order.leftoverWeight),
    leftoverDestination: order.leftoverDestination,
    packagingCost: this.numberOrNull(order.packagingCost),
    otherCosts: this.numberOrNull(order.otherCosts),
    equipment: order.equipment,
    program: order.program,
    gn: order.gn,
    batches: order.batches,
    shift: order.shift,
    team: order.team,
    notes: order.notes,
    version: order.version,
  };
}

async close(
  id: string,
  dto: CloseProductionOrderDto,
  userId: string,
  restaurantId: string,
): Promise<ProductionOrderDetail> {
  return this.prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      select: { id: true, status: true, endAt: true },
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    if (order.status !== ProductionStatus.IN_PROGRESS) {
      throw new ConflictException('Só é possível fechar um lote em andamento');
    }
    if (dto.actualWeight === undefined && dto.actualPortions === undefined) {
      throw new BadRequestException('Informe peso ou porções realizadas');
    }
    if (
      dto.actualPortions !== undefined &&
      dto.rejectedPortions !== undefined &&
      dto.rejectedPortions > dto.actualPortions
    ) {
      throw new BadRequestException(
        'Porções rejeitadas não podem exceder as realizadas',
      );
    }

    const now = new Date();
    const updated = await tx.productionOrder.update({
      where: { id },
      data: {
        ...this.closeData(dto),
        status: ProductionStatus.CLOSED,
        closedBy: userId,
        closedAt: now,
        endAt: order.endAt ?? now,
        version: { increment: 1 },
      },
      include: ORDER_INCLUDE,
    });

    return this.toDetail(updated);
  });
}

async correct(
  id: string,
  dto: CorrectProductionOrderDto,
  userId: string,
  restaurantId: string,
): Promise<ProductionOrderDetail> {
  return this.prisma.$transaction(async (tx) => {
    const order = await tx.productionOrder.findFirst({
      where: { id, restaurantId },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException('Lote não encontrado');
    if (order.status !== ProductionStatus.CLOSED) {
      throw new ConflictException('Só é possível corrigir lote fechado');
    }
    if (order.version !== dto.version) {
      throw new ConflictException('Lote alterado por outro usuário');
    }

    const before = this.auditSnapshot(order);
    const updated = await tx.productionOrder.update({
      where: { id },
      data: {
        ...this.closeData(dto),
        ...(dto.equipment !== undefined ? { equipment: dto.equipment } : {}),
        ...(dto.program !== undefined ? { program: dto.program } : {}),
        ...(dto.gn !== undefined ? { gn: dto.gn } : {}),
        ...(dto.batches !== undefined ? { batches: dto.batches } : {}),
        ...(dto.shift !== undefined ? { shift: dto.shift } : {}),
        ...(dto.team !== undefined ? { team: dto.team } : {}),
        version: { increment: 1 },
      },
      include: ORDER_INCLUDE,
    });
    const after = this.auditSnapshot(updated);

    await tx.auditLog.create({
      data: {
        restaurantId,
        userId,
        entity: 'ProductionOrder',
        entityId: id,
        action: 'CORRECT',
        before,
        after,
      },
    });

    return this.toDetail(updated);
  });
}
```

Controller:

```ts
@Post(':id/close')
@HttpCode(HttpStatus.OK)
async close(
  @Param('id') id: string,
  @Body() dto: CloseProductionOrderDto,
  @CurrentUser() user: { userId: string; restaurantId: string },
) {
  return this.productionService.close(
    id,
    dto,
    user.userId,
    user.restaurantId,
  );
}

@Post(':id/correct')
@Roles(UserRole.ADMIN)
@HttpCode(HttpStatus.OK)
async correct(
  @Param('id') id: string,
  @Body() dto: CorrectProductionOrderDto,
  @CurrentUser() user: { userId: string; restaurantId: string },
) {
  return this.productionService.correct(
    id,
    dto,
    user.userId,
    user.restaurantId,
  );
}
```

- [ ] **Step 3: Rodar os testes da task**

```bash
npx jest src/production/production.service.spec.ts
```

Esperado: verde.

- [ ] **Step 4: Commit**

```bash
git add src/production
git commit -m "feat(production): close and audit-correct production orders"
```

---

### Task 8: Exportação CSV, permissões e fechamento da fase

**Files:**
- Create: `src/production/production.csv.ts`
- Create: `src/production/production.csv.spec.ts`
- Create: `src/production/production.controller.spec.ts`
- Modify: `src/production/production.controller.ts`
- Modify: `src/production/production.service.ts` (método `exportCsv`)

**Interfaces:**
- Consumes: `escapeCsvField` de `../technical-sheets/csv`; `ProductionOrderDetail` da Task 3.
- Produces:

```ts
export function buildOrderCsv(order: ProductionOrderDetail): string;

// ProductionService
async exportCsv(id: string, restaurantId: string): Promise<string>;
```

- [ ] **Step 1: Escrever os testes que falham**

`production.csv.spec.ts`:

```ts
import {
  ControlType,
  LeftoverPolicy,
  ProductionStatus,
  RevisionStatus,
  Unit,
} from '@prisma/client';
import { buildOrderCsv } from './production.csv';
import { ProductionOrderDetail } from './production.types';

const detail: ProductionOrderDetail = {
  id: 'order-1',
  restaurantId: 'rest-1',
  code: 'LOTE-1',
  status: ProductionStatus.CLOSED,
  sheetRevisionId: 'rev-1',
  plannedWeight: 3600,
  plannedPortions: 24,
  actualWeight: 3300,
  actualPortions: 22,
  rejectedPortions: 0,
  leftoverWeight: 300,
  leftoverDestination: 'Equipe',
  packagingCost: 0,
  otherCosts: 0,
  equipment: 'Forno',
  program: 'P1',
  gn: null,
  batches: 1,
  shift: 'Manhã',
  team: 'Equipe A',
  startAt: new Date('2026-12-12T10:00:00Z'),
  endAt: new Date('2026-12-12T18:00:00Z'),
  notes: 'Observação; com ponto e vírgula',
  version: 2,
  createdBy: 'user-1',
  closedBy: 'user-1',
  closedAt: new Date('2026-12-12T18:00:00Z'),
  createdAt: new Date('2026-12-12T09:00:00Z'),
  updatedAt: new Date('2026-12-12T18:00:00Z'),
  sheet: { id: 'sheet-1', code: 'PROT-001', name: 'Peito de frango' },
  revision: {
    id: 'rev-1',
    revisionNumber: 1,
    status: RevisionStatus.APPROVED,
    yieldWeight: 3.6,
    yieldUnit: Unit.KG,
    standardPortion: 150,
    portionUnit: Unit.G,
    plannedPortions: 24,
    leftoverPolicy: LeftoverPolicy.ALL_TO_PORTIONS,
    approvedAt: new Date('2026-12-01T10:00:00Z'),
  },
  consumptions: [
    {
      id: 'cons-1',
      ingredientId: 'ing-1',
      ingredientName: 'Farinha',
      ingredientUnit: Unit.KG,
      sourceLot: 'LOTE-FORNECEDOR-1',
      quantity: 500,
      unit: Unit.G,
      quantityInIngredientUnit: 0.5,
      unitPrice: 2.5,
      priceValidFrom: new Date('2026-11-01T00:00:00Z'),
      priceMissing: false,
      lineCost: 1.25,
      notes: null,
    },
  ],
  controls: [
    {
      id: 'ctrl-1',
      orderId: 'order-1',
      stepId: null,
      type: ControlType.TEMPERATURE,
      measuredAt: new Date('2026-12-12T12:00:00Z'),
      value: 72,
      unit: 'C',
      limitMin: 70,
      limitMax: 75,
      popRef: null,
      operator: 'Chef',
      action: null,
      notes: null,
    },
  ],
  summary: {
    plannedWeight: 3600,
    plannedPortions: 24,
    actualWeight: 3300,
    actualPortions: 22,
    rejectedPortions: 0,
    conformingPortions: 22,
    adherence: 22 / 24,
    deviationPortions: -2,
    leftoverWeight: 300,
    leftoverValue: 0,
    costTotal: 1.25,
    costComplete: true,
    missingPrices: [],
    costPerPortion: 1.25 / 22,
  },
};

describe('buildOrderCsv', () => {
  it('exporta cabeçalho, consumo e controle', () => {
    const lines = buildOrderCsv(detail).split('\n');

    expect(lines).toContain('Lote;LOTE-1;CLOSED');
    expect(lines).toContain('Ficha;PROT-001;Peito de frango');
    expect(lines).toContain('Revisao;1');
    expect(lines.some((line) => line.startsWith('Aderencia;'))).toBe(true);
    expect(lines.some((line) => line.startsWith('Consumo;Farinha'))).toBe(
      true,
    );
    expect(lines.some((line) => line.startsWith('Controle;TEMPERATURE'))).toBe(
      true,
    );
  });

  it('escapa células com separador', () => {
    expect(buildOrderCsv(detail)).toContain(
      '"Observação; com ponto e vírgula"',
    );
  });

  it('exporta lote sem consumos nem controles', () => {
    const csv = buildOrderCsv({
      ...detail,
      consumptions: [],
      controls: [],
    });

    expect(csv).not.toContain('Consumo;');
    expect(csv).not.toContain('Controle;');
    expect(csv.trim().length).toBeGreaterThan(0);
  });
});
```

`production.controller.spec.ts`:

```ts
import { BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { ProductionController } from './production.controller';
import { ProductionService } from './production.service';

const roleMetadata = (method: keyof ProductionController) =>
  Reflect.getMetadata(ROLES_KEY, ProductionController.prototype[method]);

describe('ProductionController — permissões e query', () => {
  const service = {
    findAll: jest.fn(),
    exportCsv: jest.fn(),
  };
  const controller = new ProductionController(
    service as unknown as ProductionService,
  );

  it('leitura liberada para COOK', () => {
    for (const method of ['findAll', 'findOne', 'exportCsv'] as const) {
      expect(roleMetadata(method)).toEqual(
        expect.arrayContaining([UserRole.COOK]),
      );
    }
  });

  it('escrita restrita a ADMIN e CHEF', () => {
    for (const method of [
      'create',
      'update',
      'start',
      'cancel',
      'addConsumption',
      'updateConsumption',
      'removeConsumption',
      'addControl',
      'close',
    ] as const) {
      expect(roleMetadata(method)).toEqual([UserRole.ADMIN, UserRole.CHEF]);
    }
  });

  it('correção é só ADMIN', () => {
    expect(roleMetadata('correct')).toEqual([UserRole.ADMIN]);
  });

  it('recusa status inválido na lista', async () => {
    await expect(
      controller.findAll({ status: 'INVALIDO' }, { restaurantId: 'rest-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('recusa data inválida na lista', async () => {
    await expect(
      controller.findAll({ from: 'nada' }, { restaurantId: 'rest-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('exporta apenas csv', async () => {
    await expect(
      controller.exportCsv('order-1', 'pdf', { restaurantId: 'rest-1' }),
    ).rejects.toThrow(BadRequestException);

    service.exportCsv.mockResolvedValue('Lote;LOTE-1;CLOSED');
    await expect(
      controller.exportCsv('order-1', 'csv', { restaurantId: 'rest-1' }),
    ).resolves.toContain('LOTE-1');
  });
});
```

`production.service.spec.ts` (novo caso):

```ts
it('exporta o lote e não vaza outro restaurante', async () => {
  mockPrisma.productionOrder.findFirst.mockResolvedValue(orderFixture());
  const csv = await service.exportCsv('order-1', 'rest-1');
  expect(csv).toContain('LOTE-1');

  mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
  await expect(service.exportCsv('order-1', 'rest-2')).rejects.toThrow(
    NotFoundException,
  );
});
```

```bash
npx jest src/production/production.csv.spec.ts src/production/production.controller.spec.ts
```

Esperado: falha.

- [ ] **Step 2: Implementar o CSV**

```ts
import { escapeCsvField } from '../technical-sheets/csv';
import { ProductionOrderDetail } from './production.types';

const CSV_SEPARATOR = ';';

const row = (cells: Array<string | number | null | undefined>) =>
  cells.map(escapeCsvField).join(CSV_SEPARATOR);

export function buildOrderCsv(order: ProductionOrderDetail): string {
  const lines: string[] = [
    row(['Lote', order.code, order.status]),
    row(['Ficha', order.sheet.code, order.sheet.name]),
    row(['Revisao', order.revision.revisionNumber]),
    row(['Planejado', order.plannedWeight, order.plannedPortions]),
    row(['Realizado', order.actualWeight, order.actualPortions, order.rejectedPortions]),
    row(['Aderencia', order.summary.adherence]),
    row(['Desvio porcoes', order.summary.deviationPortions]),
    row(['Sobra', order.leftoverWeight, order.leftoverDestination]),
    row([
      'Custo total',
      order.summary.costTotal,
      'Completo',
      String(order.summary.costComplete),
    ]),
    row(['Custo por porcao', order.summary.costPerPortion]),
    row(['Equipe', order.team, 'Equipamento', order.equipment, 'Turno', order.shift]),
    row(['Inicio', order.startAt?.toISOString() ?? null, 'Fim', order.endAt?.toISOString() ?? null]),
    row(['Fechado em', order.closedAt?.toISOString() ?? null, 'Versao', order.version]),
    row(['Observacoes', order.notes]),
  ];

  for (const consumption of order.consumptions) {
    lines.push(
      row([
        'Consumo',
        consumption.ingredientName,
        consumption.sourceLot,
        consumption.quantity,
        consumption.unit,
        consumption.unitPrice,
        consumption.priceValidFrom?.toISOString() ?? null,
        consumption.lineCost,
      ]),
    );
  }

  for (const control of order.controls) {
    lines.push(
      row([
        'Controle',
        control.type,
        control.measuredAt.toISOString(),
        control.value,
        control.unit,
        control.limitMin,
        control.limitMax,
        control.operator,
        control.action,
      ]),
    );
  }

  return lines.join('\n');
}
```

- [ ] **Step 3: Implementar export e rota**

```ts
// production.service.ts
async exportCsv(id: string, restaurantId: string): Promise<string> {
  return buildOrderCsv(await this.findOne(id, restaurantId));
}
```

```ts
// production.controller.ts
@Get(':id/export')
@Roles(UserRole.ADMIN, UserRole.CHEF, UserRole.COOK)
@Header('Content-Type', 'text/csv; charset=utf-8')
async exportCsv(
  @Param('id') id: string,
  @Query('format') format: string | undefined,
  @CurrentUser() user: { restaurantId: string },
) {
  if (format !== undefined && format !== 'csv') {
    throw new BadRequestException('Formato de exportação não suportado');
  }
  return this.productionService.exportCsv(id, user.restaurantId);
}
```

- [ ] **Step 4: Rodar a suíte inteira e o build**

```bash
npm test
npm run build
npx prisma migrate status
```

Esperado: todas as suítes verdes, build sem erro, migrações aplicadas.

- [ ] **Step 5: Smoke manual rápido contra a API local**

Com backend em `npm run start:dev` e uma revisão aprovada existente:

1. `POST /production/orders` com `code: "LOTE-SMOKE-1"` e a revisão aprovada → 201 `PLANNED`, planejado herdado.
2. Repetir o mesmo `POST` → 201 com o **mesmo id** (não duplica).
3. `POST /production/orders/:id/start` → `IN_PROGRESS`.
4. `POST /production/orders/:id/consumptions` com insumo real → `unitPrice`/`priceValidFrom` preenchidos, `priceMissing: false`.
5. `POST /production/orders/:id/controls` → controle criado.
6. `POST /production/orders/:id/close` com `actualPortions` e `actualWeight` → `CLOSED` com `summary.adherence`/`deviationPortions` coerentes.
7. `PATCH` no lote fechado → 409; `POST /correct` como ADMIN → `CLOSED`, `version` incrementado.
8. `GET /production/orders/:id/export?format=csv` → `text/csv` com consumo e controle.
9. Limpar o lote de smoke no banco (`DELETE FROM "ProductionOrder" WHERE code = 'LOTE-SMOKE-1'`) — não existe endpoint de exclusão de lote nesta fase.

- [ ] **Step 6: Commit**

```bash
git add src/production
git commit -m "feat(production): export production diary as CSV"
```

---

## Self-Review

- **Cobertura do spec:** ordem/lote com revisão fixa (Tasks 1, 3), consumo real com preço snapshot e sem mexer no estoque (Tasks 1, 5), controles/equipe/equipamento (Tasks 1, 6), planejado × realizado, aderência, desvio de porções, sobra e custo por porção (Tasks 2, 7), fechamento com realizado obrigatório (Task 7), correção de lote fechado só ADMIN com `AuditLog`, `version` e mantendo `CLOSED` (Task 7), cancelamento só antes de fechar (Task 4), idempotência por `code` (Task 3), `409` em edição concorrente (Tasks 4, 7), export CSV (Task 8), isolamento por restaurante e papéis (todas). **Fora desta fase, por decisão de escopo:** desvios AF-R14, seed de demonstração, UI `/producao` (fase 3B/4/5) e movimentação de estoque.
- **Tipos:** `LotSummary`, `LotConsumptionInput` e `consumptionCost` nascem na Task 2 e alimentam `toDetail` da Task 3; `ProductionOrderDetail` nasce na Task 3 e é reusado pelas Tasks 4–8; `CloseProductionOrderDto` é base do `CorrectProductionOrderDto` na Task 7.
- **Review Focus:** cada linha tem teste na task dona (1→5/7, 2→2/5, 3→5/7, 4→4/7, 5→2/5, 6→2/5, 7→7, 8→8).
- **Proporção:** o plano fixa rotas, campos, estados, códigos de erro e testes; o corpo dos métodos fica para o implementador, exceto as regras de snapshot, resumo e auditoria que o spec não fecha.
