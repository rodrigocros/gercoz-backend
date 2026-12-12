# Ficha Técnica e Revisão (Fase 1A — Backend) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar no backend a ficha técnica com revisões imutáveis, itens (insumo e subreceita), etapas, alergênicos, motor de cálculo (FC, FCo, rendimento, compra, porções, sobra e custo) e exportação CSV.

**Architecture:** Um módulo Nest `technical-sheets` com controller + service + DTOs, e um diretório `calculation/` de funções puras (sem Prisma) que os services apenas orquestram. O schema Prisma ganha as tabelas de ficha/revisão/item/etapa/alergênico; fator de rendimento e lote entram nas fases 2 e 3. Aprovar é uma transição `IN_REVIEW → APPROVED` com congelamento implícito (revisão aprovada não aceita `PATCH`) e `supersededAt` na aprovada anterior.

**Tech Stack:** NestJS 11, Prisma 7 + Postgres 16 (`Decimal(12,4)`), Jest, class-validator/class-transformer.

**Spec:** `docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` (seções “Modelo de dados”, “Cálculo”, “API”, “Regras e casos de borda”, “Testes”, critérios da fase 1). Este plano cobre **só o backend**; as telas (`/fichas`, editor, hooks) viram o plano 1B, escrito contra as respostas reais daqui.

## Global Constraints

- Dinheiro, massa, volume e fator são `Decimal`; massa/volume `Decimal(12,4)`, fator `Decimal(10,6)`, dinheiro `Decimal(12,4)`. `DateTime` operacional usa `@db.Timestamptz(3)`.
- A API devolve JSON **número**, nunca string decimal (o `DecimalInterceptor` global já cuida disso). DTOs recebem `number`.
- DTOs novos aceitam vírgula decimal (`"1,5"` → `1.5`) via `@ToNumber()`; DTOs existentes não mudam.
- Todo acesso filtra `restaurantId` explicitamente (leitura, escrita, aninhados e export). Acesso cruzado → `NotFoundException` (404).
- Revisão aprovada é imutável: `PATCH` responde **409**. Aprovar v2 grava `supersededAt` na aprovada anterior.
- Erro de cálculo (denominador zero, quantidade ≤ 0, unidade de dimensão incompatível) → **400**. Conflito de estado → **409**.
- Conversão só dentro da dimensão (`G↔KG`, `ML↔L`, `UN↔UN`); massa↔volume → 400 (não há densidade neste ciclo).
- Arredondamento só na exibição; cálculo interno em `number` com precisão cheia, valores persistidos como `Decimal`.
- Roles: ficha/revisão = `ADMIN` + `CHEF`. `COOK` e `CASHIER` não acessam.

### Rulings desta fase (registrar no ledger ao executar)

1. **Massa↔volume = HTTP 400.** A frase “massa↔volume é sempre 400” (decisão 26) é lida junto com “Massa↔volume é recusado com 400 neste ciclo; não há campo de densidade”: sem densidade, conversão entre dimensões é erro, não fator fixo.
2. **`factorId`/`factorSource` e o modelo `YieldFactor` ficam para a fase 2.** Nesta fase a linha guarda apenas `fc`/`fco` (manuais ou herdados do payload). Congelar = a revisão aprovada não muda mais. Custo se errado: uma migration a mais na fase 2 adicionando coluna + FK, sem perda de dados.
3. **Cálculo usa `number`.** As funções puras recebem/devolvem `number`; o `Decimal` do banco é convertido na borda do service com `Number(...)`. Custo se errado: desvio de centavos em volumes grandes; aceitável no piloto e consistente com a conta existente de produto.
4. **`DISCOUNT_FROM_COST` abate o valor da sobra** (`(custo − valorSobra) / porções`); `ALL_TO_PORTIONS` e `LEFTOVER_SEPARATE` mantêm `custo / porções` e diferem só no relatório do lote (fase 3).
5. **CSV usa `;`** (Excel pt-BR) e campos entre aspas quando contêm `;`, `"` ou quebra de linha.
6. **Seed da fase 1** adiciona usuário `chef@demo.com`/`chef123` e uma ficha de proteína aprovada no “Restaurante Demo”. O restaurante “Portela” e o seed final ficam para a fase 5, como o spec já prevê.
7. **Criar revisão copia a última aprovada** (itens, etapas, alergênicos, cabeçalho) e nasce `DRAFT`; sem aprovada anterior → **409**.

## Review Focus

1. **Revisão aprovada mutando por caminho indireto** (update de ficha, criação de revisão ou aprovação sobrescrevendo campos). Esperado: aprovada nunca muda; v1 sobrevive à v2. Teste na Task 6.
2. **Conversão kg↔L aceita silenciosamente** em item, compra ou custo. Esperado: 400 e nenhum total calculado. Teste nas Tasks 2 e 5.
3. **Ficha de vários itens comprando pelo PC total** em vez de escalar por linha. Esperado: `purchaseNeeds` por insumo, escala `targetUseful / yieldWeight`. Teste na Task 7.
4. **Acesso cruzado via `revisionId`/`subrecipeRevisionId`/export de outro restaurante.** Esperado: 404, nunca dado vazado. Testes nas Tasks 5–7.
5. **Aprovar v2 sem superseder v1** (duas “correntes”) ou superseder rascunho. Esperado: exatamente uma aprovada não supersedida por ficha. Teste na Task 6.

---

### Task 1: Schema Prisma — ficha, revisão, item, etapa, alergênico e papel `CHEF`

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_technical_sheets/migration.sql` (gerado)
- Test: nenhum arquivo novo — verificação por migrate + suíte existente.

**Interfaces:**
- Consumes: schema atual com `UserRole`, `Unit`, `Restaurant`, `User`, `Product`, `Ingredient`.
- Produces (para as Tasks 3–9):
  - `enum UserRole { ADMIN CHEF CASHIER COOK }`
  - `enum RevisionStatus { DRAFT IN_REVIEW APPROVED ARCHIVED }`
  - `enum SheetItemKind { INGREDIENT SUBRECIPE }`
  - `enum MeasurementBase { PB PL PC }`
  - `enum LeftoverPolicy { ALL_TO_PORTIONS LEFTOVER_SEPARATE DISCOUNT_FROM_COST }`
  - models `TechnicalSheet`, `TechnicalSheetRevision`, `SheetItem`, `SheetStep`, `SheetAllergen`, `AuditLog` exatamente com os campos abaixo.

- [ ] **Step 1: Adicionar `CHEF` ao enum `UserRole` e os quatro enums novos**

No `prisma/schema.prisma`, `CHEF` entra entre `ADMIN` e `CASHIER`. Os enums novos:

```prisma
enum RevisionStatus {
  DRAFT
  IN_REVIEW
  APPROVED
  ARCHIVED
}

enum SheetItemKind {
  INGREDIENT
  SUBRECIPE
}

enum MeasurementBase {
  PB
  PL
  PC
}

enum LeftoverPolicy {
  ALL_TO_PORTIONS
  LEFTOVER_SEPARATE
  DISCOUNT_FROM_COST
}
```

- [ ] **Step 2: Adicionar os cinco models**

```prisma
model TechnicalSheet {
  id             String   @id @default(cuid())
  restaurantId   String
  code           String
  name           String
  commercialName String?
  category       String?
  sector         String?
  productId      String?  @unique
  isActive       Boolean  @default(true)
  createdAt      DateTime @default(now()) @db.Timestamptz(3)
  updatedAt      DateTime @updatedAt @db.Timestamptz(3)

  restaurant Restaurant               @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  product    Product?                 @relation(fields: [productId], references: [id])
  revisions  TechnicalSheetRevision[]

  @@unique([restaurantId, code])
  @@index([restaurantId, name])
}

model TechnicalSheetRevision {
  id              String         @id @default(cuid())
  sheetId         String
  revisionNumber  Int
  status          RevisionStatus @default(DRAFT)
  yieldWeight     Decimal?       @db.Decimal(12, 4)
  yieldUnit       Unit           @default(KG)
  standardPortion Decimal?       @db.Decimal(12, 4)
  portionUnit     Unit           @default(G)
  plannedPortions Int?
  leftoverPolicy  LeftoverPolicy @default(ALL_TO_PORTIONS)
  packagingCost   Decimal?       @db.Decimal(12, 4)
  otherCosts      Decimal?       @db.Decimal(12, 4)
  changeReason    String?
  notes           String?
  createdBy       String
  approvedBy      String?
  approvedAt      DateTime?      @db.Timestamptz(3)
  validFrom       DateTime?      @db.Timestamptz(3)
  supersededAt    DateTime?      @db.Timestamptz(3)
  createdAt       DateTime       @default(now()) @db.Timestamptz(3)
  updatedAt       DateTime       @updatedAt @db.Timestamptz(3)

  sheet           TechnicalSheet @relation(fields: [sheetId], references: [id], onDelete: Cascade)
  createdByUser   User           @relation("RevisionCreatedBy", fields: [createdBy], references: [id])
  approvedByUser  User?          @relation("RevisionApprovedBy", fields: [approvedBy], references: [id])
  items           SheetItem[]
  subrecipeItems  SheetItem[]    @relation("SubrecipeItems")
  steps           SheetStep[]
  allergens       SheetAllergen[]

  @@unique([sheetId, revisionNumber])
}

model SheetItem {
  id                  String         @id @default(cuid())
  revisionId          String
  sortOrder           Int            @default(0)
  kind                SheetItemKind
  ingredientId        String?
  subrecipeRevisionId String?
  base                MeasurementBase
  quantity            Decimal        @db.Decimal(12, 4)
  unit                Unit
  fc                  Decimal?       @db.Decimal(10, 6)
  fco                 Decimal?       @db.Decimal(10, 6)
  notes               String?

  revision          TechnicalSheetRevision  @relation(fields: [revisionId], references: [id], onDelete: Cascade)
  ingredient        Ingredient?            @relation(fields: [ingredientId], references: [id])
  subrecipeRevision TechnicalSheetRevision? @relation("SubrecipeItems", fields: [subrecipeRevisionId], references: [id])

  @@index([revisionId, sortOrder])
}

model SheetStep {
  id            String  @id @default(cuid())
  revisionId    String
  sortOrder     Int     @default(0)
  procedure     String
  parameter     String?
  controlPoint  String?
  criterion     String?
  responsible   String?
  equipment     String?
  notes         String?

  revision TechnicalSheetRevision @relation(fields: [revisionId], references: [id], onDelete: Cascade)

  @@index([revisionId, sortOrder])
}

model SheetAllergen {
  id                     String  @id @default(cuid())
  revisionId             String
  name                   String
  sourceItemId           String?
  crossContaminationRisk Boolean @default(false)
  notes                  String?

  revision TechnicalSheetRevision @relation(fields: [revisionId], references: [id], onDelete: Cascade)
}
```

```prisma
model AuditLog {
  id           String   @id @default(cuid())
  restaurantId String
  userId       String
  entity       String
  entityId     String
  action       String
  before       Json?
  after        Json?
  at           DateTime @db.Timestamptz(3) @default(now())

  @@index([restaurantId, entity, entityId, at])
}
```

- [ ] **Step 3: Adicionar as relações inversas nos models existentes**

- `Restaurant`: `technicalSheets TechnicalSheet[]`
- `User`: `revisionsCreated TechnicalSheetRevision[] @relation("RevisionCreatedBy")` e `revisionsApproved TechnicalSheetRevision[] @relation("RevisionApprovedBy")`
- `Product`: `technicalSheet TechnicalSheet?`
- `Ingredient`: `sheetItems SheetItem[]`

- [ ] **Step 4: Gerar e aplicar a migration**

```bash
npx prisma migrate dev --name technical_sheets
npx prisma generate
```
Expected: migration criada e aplicada sem erro; `prisma generate` conclui. (Prisma 7 não roda generate dentro do `migrate dev`.)

- [ ] **Step 5: Rodar as suítes para provar que o schema não quebrou nada**

```bash
npm test
npm run test:e2e
```
Expected: 13 suítes / 107 testes e 3 suítes / 5 testes, verdes. O e2e aplica a migration no `gercoz_test`.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(schema): add technical sheet models and CHEF role"
```

---

### Task 2: Cálculo — unidades, FC/FCo, rendimento, porções, sobra, aderência

**Files:**
- Create: `src/technical-sheets/calculation/units.ts`
- Create: `src/technical-sheets/calculation/factors.ts`
- Create: `src/technical-sheets/calculation/portions.ts`
- Test: `src/technical-sheets/calculation/units.spec.ts`
- Test: `src/technical-sheets/calculation/factors.spec.ts`
- Test: `src/technical-sheets/calculation/portions.spec.ts`

**Interfaces:**
- Consumes: `Unit` de `@prisma/client`.
- Produces:
  - `class CalculationError extends Error`
  - `class UnitConversionError extends CalculationError`
  - `type Dimension = 'MASS' | 'VOLUME' | 'COUNT'`
  - `dimensionOf(unit: Unit): Dimension`
  - `convertQuantity(quantity: number, from: Unit, to: Unit): number`
  - `fc(pb: number, pl: number): number`
  - `fco(pc: number, pl: number): number`
  - `globalYield(pc: number, pb: number): number`
  - `plannedPortions(useful: number, portion: number): number`
  - `leftover(useful: number, portions: number, portion: number): number`
  - `adherence(actualPortions: number, plannedPortions: number): number`
  - `deviationPortions(actualPortions: number, plannedPortions: number): number`

- [ ] **Step 1: Escrever os testes de unidade (RED)**

`units.spec.ts` deve cobrir, com estes valores:

```ts
expect(convertQuantity(150, Unit.G, Unit.KG)).toBeCloseTo(0.15, 6);
expect(convertQuantity(0.15, Unit.KG, Unit.G)).toBeCloseTo(150, 6);
expect(convertQuantity(1.5, Unit.L, Unit.ML)).toBeCloseTo(1500, 6);
expect(convertQuantity(2, Unit.UN, Unit.UN)).toBe(2);
expect(() => convertQuantity(1, Unit.KG, Unit.L)).toThrow(UnitConversionError);
expect(() => convertQuantity(1, Unit.UN, Unit.G)).toThrow(UnitConversionError);
expect(dimensionOf(Unit.G)).toBe('MASS');
expect(dimensionOf(Unit.ML)).toBe('VOLUME');
expect(dimensionOf(Unit.UN)).toBe('COUNT');
```

`factors.spec.ts`, com o exemplo dos documentos (PB 5,50 / PL 5,00 / PC 3,60):

```ts
expect(fc(5.5, 5)).toBeCloseTo(1.1, 6);
expect(fco(3.6, 5)).toBeCloseTo(0.72, 6);
expect(globalYield(3.6, 5.5)).toBeCloseTo(0.654545, 6);
expect(fco(1.2, 1)).toBeCloseTo(1.2, 6);         // FCo > 1 é válido (absorção)
expect(() => fc(5.5, 0)).toThrow(CalculationError);
expect(() => fco(3.6, 0)).toThrow(CalculationError);
```

`portions.spec.ts`:

```ts
expect(plannedPortions(3.6, 0.15)).toBe(24);
expect(leftover(3.6, 24, 0.15)).toBeCloseTo(0, 6);
expect(plannedPortions(3.5, 0.15)).toBe(23);
expect(leftover(3.5, 23, 0.15)).toBeCloseTo(0.05, 6);
expect(adherence(22, 24)).toBeCloseTo(0.916666, 6);
expect(deviationPortions(22, 24)).toBe(-2);
expect(() => plannedPortions(3.6, 0)).toThrow(CalculationError);
expect(() => adherence(22, 0)).toThrow(CalculationError);
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
npm test -- technical-sheets/calculation
```
Expected: FAIL por módulos inexistentes.

- [ ] **Step 3: Implementar as funções**

`units.ts`: tabela `UNIT_TO_BASE: Record<Unit, { dimension: Dimension; factor: number }>` — `G: MASS×1`, `KG: MASS×1000`, `ML: VOLUME×1`, `L: VOLUME×1000`, `UN: COUNT×1`. `convertQuantity` converte para a base e de volta (`quantity * fromFactor / toFactor`); dimensões diferentes → `throw new UnitConversionError(...)`.

`factors.ts`: cada função valida `Number.isFinite` dos argumentos e `denominator > 0`, senão `throw new CalculationError('...')`. Sem clamp (FCo > 1 passa).

`portions.ts`: `plannedPortions = Math.floor(useful / portion)`; `leftover = useful - portions * portion`; `adherence = actual / planned`; `deviationPortions = actual - planned`. Validar `portion > 0` / `planned > 0`.

- [ ] **Step 4: Rodar e ver passar**

```bash
npm test -- technical-sheets/calculation
```
Expected: PASS (3 suítes).

- [ ] **Step 5: Commit**

```bash
git add src/technical-sheets/calculation
git commit -m "feat(sheets): add yield and portion calculation functions"
```

---

### Task 3: Cálculo — compra por linha, subreceita e custo

**Files:**
- Create: `src/technical-sheets/calculation/purchase.ts`
- Create: `src/technical-sheets/calculation/cost.ts`
- Test: `src/technical-sheets/calculation/purchase.spec.ts`
- Test: `src/technical-sheets/calculation/cost.spec.ts`

**Interfaces:**
- Consumes: `CalculationError` de `./units`; `MeasurementBase`, `LeftoverPolicy` de `@prisma/client`.
- Produces:
  - `purchaseNeedFromPc(targetPc: number, fco: number, fc: number): number`
  - `purchaseNeedForItem(netQuantity: number, base: MeasurementBase, fc: number | null, fco: number | null): number`
  - `scaleForTarget(targetUseful: number, revisionYield: number): number`
  - `subrecipeFactor(parentQuantity: number, subrecipeYield: number): number`
  - `costOfQuantity(quantity: number, unitPrice: number): number`
  - `costPerPortion(totalCost: number, conformingPortions: number, leftoverPolicy: LeftoverPolicy, leftoverValue: number): number`

- [ ] **Step 1: Escrever os testes (RED)**

```ts
// purchase.spec.ts
expect(purchaseNeedFromPc(9, 0.72, 1.1)).toBeCloseTo(13.75, 6);
expect(purchaseNeedForItem(2, 'PB', 1.1, 0.72)).toBeCloseTo(2, 6);
expect(purchaseNeedForItem(2, 'PL', 1.1, 0.72)).toBeCloseTo(2.2, 6);
expect(purchaseNeedForItem(2, 'PC', 1.1, 0.72)).toBeCloseTo(3.055555, 5);
expect(() => purchaseNeedForItem(2, 'PL', null, 0.72)).toThrow(CalculationError);
expect(() => purchaseNeedForItem(2, 'PC', 1.1, null)).toThrow(CalculationError);
expect(scaleForTarget(3.3, 3.6)).toBeCloseTo(0.916666, 6);
expect(() => scaleForTarget(3.3, 0)).toThrow(CalculationError);
expect(subrecipeFactor(1, 4)).toBeCloseTo(0.25, 6);
expect(() => subrecipeFactor(1, 0)).toThrow(CalculationError);

// cost.spec.ts
expect(costOfQuantity(3.6, 20)).toBeCloseTo(72, 6);
expect(costPerPortion(200, 22, 'ALL_TO_PORTIONS', 0)).toBeCloseTo(9.090909, 5);
expect(costPerPortion(200, 22, 'DISCOUNT_FROM_COST', 20)).toBeCloseTo(8.181818, 5);
expect(costPerPortion(200, 22, 'LEFTOVER_SEPARATE', 20)).toBeCloseTo(9.090909, 5);
expect(() => costPerPortion(200, 0, 'ALL_TO_PORTIONS', 0)).toThrow(CalculationError);
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
npm test -- technical-sheets/calculation
```
Expected: FAIL (módulos inexistentes).

- [ ] **Step 3: Implementar**

`purchase.ts`:
- `purchaseNeedFromPc = targetPc / fco * fc`;
- `purchaseNeedForItem`: `PB → netQuantity`; `PL → netQuantity * fc`; `PC → netQuantity / fco * fc`; fc/fco ausente ou ≤ 0 no caso que exige → `CalculationError`.
- `scaleForTarget = targetUseful / revisionYield`; `subrecipeFactor = parentQuantity / subrecipeYield`; ambos exigem denominador > 0.

`cost.ts`:
- `costOfQuantity = quantity * unitPrice` (valida ambos finitos e ≥ 0);
- `costPerPortion`: `DISCOUNT_FROM_COST → (totalCost - leftoverValue) / conformingPortions`; as outras duas políticas → `totalCost / conformingPortions`; `conformingPortions ≤ 0` → `CalculationError`.

- [ ] **Step 4: Rodar e ver passar**

```bash
npm test -- technical-sheets/calculation
```
Expected: PASS (5 suítes).

- [ ] **Step 5: Commit**

```bash
git add src/technical-sheets/calculation
git commit -m "feat(sheets): add purchase need and cost calculation"
```

---

### Task 4: Módulo, CRUD da ficha e conversão de vírgula

**Files:**
- Create: `src/common/to-number.transform.ts`
- Test: `src/common/to-number.transform.spec.ts`
- Create: `src/technical-sheets/technical-sheets.module.ts`
- Create: `src/technical-sheets/technical-sheets.controller.ts`
- Create: `src/technical-sheets/technical-sheets.service.ts`
- Create: `src/technical-sheets/dto/revision-content.dto.ts` (nesta task, só campos escalares)
- Create: `src/technical-sheets/dto/create-technical-sheet.dto.ts`
- Create: `src/technical-sheets/dto/update-technical-sheet.dto.ts`
- Test: `src/technical-sheets/technical-sheets.service.spec.ts`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `PrismaService`; enums da Task 1.
- Produces:
  - `ToNumber(): PropertyDecorator`
  - `TechnicalSheetsService.findAll(query: { isActive?: boolean; name?: string }, restaurantId: string)`
  - `create(dto: CreateTechnicalSheetDto, userId: string, restaurantId: string)`
  - `findOne(id: string, restaurantId: string)`
  - `update(id: string, dto: UpdateTechnicalSheetDto, restaurantId: string)`
  - `deactivate(id: string, restaurantId: string)`
  - Rotas: `GET/POST /technical-sheets`, `GET/PATCH/DELETE /technical-sheets/:id`.
  - Helper interno `private async replaceRevisionContent(tx, revisionId, content, restaurantId)` — nesta task grava apenas os campos escalares; a Task 5 estende com itens/etapas/alergênicos e validação.

- [ ] **Step 1: Teste do `ToNumber` (RED)**

```ts
const body = { qty: '1,5', empty: '', num: 2 };
const dto = plainToInstance(SampleDto, body);
expect(dto.qty).toBe(1.5);
expect(dto.empty).toBeUndefined();
expect(dto.num).toBe(2);
```
`SampleDto` do próprio spec: `@ToNumber() qty: number; @ToNumber() empty?: number; @ToNumber() num: number;`.

Run: `npm test -- to-number.transform` → FAIL (módulo não existe).

- [ ] **Step 2: Implementar `ToNumber`**

String com vírgula troca por ponto; string vazia/`' '` → `undefined`; número passa; qualquer outro valor passa inalterado (o `@IsNumber` rejeita).

- [ ] **Step 3: Escrever os testes do service (RED)**

`technical-sheets.service.spec.ts` com `mockPrisma` no padrão de `ingredients.service.spec.ts` (`$transaction: jest.fn(async (cb) => cb(mockPrisma))`). Cobrir:

- `create` grava ficha + revisão 1 `DRAFT` com `createdBy` do usuário e `restaurantId` do token; `code` duplicado no mesmo restaurante → `ConflictException`.
- `findAll` filtra `restaurantId` e `name contains insensitive`, ordena por `name`, e devolve `latestRevision` (maior `revisionNumber`).
- `findOne` filtra `{ id, restaurantId }`; id de outro restaurante → `NotFoundException`.
- `update` usa `updateMany({ where: { id, restaurantId } })`/verificação equivalente e 404 quando não acha.
- `deactivate` grava `isActive: false` (não apaga).

Run: `npm test -- technical-sheets.service` → FAIL.

- [ ] **Step 4: Implementar DTOs, service e controller**

`CreateTechnicalSheetDto`:

```ts
export class CreateTechnicalSheetDto {
  @IsString() @IsNotEmpty() code: string;
  @IsString() @IsNotEmpty() name: string;
  @IsOptional() @IsString() commercialName?: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsString() sector?: string;
  @IsOptional() @IsString() productId?: string;
  @ValidateNested() @Type(() => RevisionContentDto) revision: RevisionContentDto;
}
```

`RevisionContentDto` (reutilizada na Task 5): `yieldWeight?`, `yieldUnit?` (`Unit`, default `KG`), `standardPortion?`, `portionUnit?` (default `G`), `plannedPortions?`, `leftoverPolicy?`, `packagingCost?`, `otherCosts?`, `changeReason?`, `notes?` — todos numéricos com `@ToNumber() @IsNumber() @Min(0)` e inteiros com `@IsInt()`. Os arrays `items?`, `steps?`, `allergens?` entram na Task 5.

`create`: em `$transaction`, valida `productId` (se vier) com `{ id, restaurantId }`, cria `TechnicalSheet` e `TechnicalSheetRevision { revisionNumber: 1, status: DRAFT, createdBy: userId }`, depois delega o conteúdo para `replaceRevisionContent`. `code` duplicado no mesmo restaurante: checar com `findFirst` (ou capturar `P2002`) e responder `ConflictException('Já existe uma ficha com este código')`.

`findAll`: `findMany` com `where: { restaurantId, ...(isActive), ...(name insensitive) }`, `orderBy: { name: 'asc' }`, `include: { revisions: { orderBy: { revisionNumber: 'desc' }, take: 1 } }`, mapear para `{ ...sheet, revisions: undefined, latestRevision }`.

`findOne`: `findFirst({ where: { id, restaurantId }, include: { revisions: { orderBy: { revisionNumber: 'desc' } }, product: true } })`; 404 se ausente. `update`: `updateMany` + re-leitura para 404. `deactivate`: `updateMany({ where: { id, restaurantId }, data: { isActive: false } })`.

Controller: `@Controller('technical-sheets')`, `@UseGuards(RolesGuard)`, `@Roles(UserRole.ADMIN, UserRole.CHEF)`, `@CurrentUser() user: { userId: string; restaurantId: string }`; `POST` com `@HttpCode(201)`, `DELETE` com `204`.

Registrar `TechnicalSheetsModule` em `src/app.module.ts`.

- [ ] **Step 5: Rodar e ver passar**

```bash
npm test -- technical-sheets to-number
```
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/common/to-number.transform.ts src/common/to-number.transform.spec.ts src/technical-sheets src/app.module.ts
git commit -m "feat(sheets): add technical sheet CRUD module"
```

---

### Task 5: Revisões — leitura, cópia, edição de conteúdo e validação de subreceita

**Files:**
- Create: `src/technical-sheets/dto/revision-content.dto.ts` (estender com `SheetItemDto`, `SheetStepDto`, `SheetAllergenDto`) e mover para cá a `RevisionContentDto` criada na Task 4
- Create: `src/technical-sheets/dto/create-revision.dto.ts`
- Create: `src/technical-sheets/dto/update-revision.dto.ts`
- Modify: `src/technical-sheets/technical-sheets.service.ts`
- Modify: `src/technical-sheets/technical-sheets.controller.ts`
- Test: `src/technical-sheets/technical-sheets.revisions.spec.ts`

**Interfaces:**
- Consumes: `TechnicalSheetsService` da Task 4; `dimensionOf` da Task 2.
- Produces:
  - `listRevisions(sheetId: string, restaurantId: string)`
  - `createRevision(sheetId: string, dto: CreateRevisionDto, userId: string, restaurantId: string)`
  - `getRevision(sheetId: string, revisionId: string, restaurantId: string)`
  - `updateRevision(sheetId: string, revisionId: string, dto: UpdateRevisionDto, restaurantId: string)`
  - Rotas: `GET/POST /technical-sheets/:id/revisions`, `GET/PATCH /technical-sheets/:id/revisions/:revisionId`.
  - Helper interno reutilizado na Task 6: `private async replaceRevisionContent(tx, revisionId, content, restaurantId)`.

- [ ] **Step 1: Escrever os testes (RED)**

Cobrir, com mocks:

- `createRevision` copia da última `APPROVED` (`revisionNumber + 1`, status `DRAFT`, `createdBy` novo, itens/etapas/alergênicos copiados) e não copia `approvedAt/approvedBy/supersededAt`.
- Sem revisão aprovada → `ConflictException`.
- `updateRevision` com status `APPROVED` → `ConflictException` (409) e **nenhum** `update/delete/create` chamado.
- `updateRevision` DRAFT com `items` substitui o conjunto (deleteMany + createMany dentro da transação) e ignora `items` ausente.
- Item `SUBRECIPE` apontando para revisão de outro restaurante → `NotFoundException`; para revisão não aprovada → `BadRequestException`.
- Item com unidade incompatível (`KG` de insumo em `UN`) → `BadRequestException`.
- Ciclo: revisão A aprovada cujos itens apontam para B, e B para A → `BadRequestException` ao gravar/validar.
- `getRevision` inclui `items.ingredient`, `items.subrecipeRevision.sheet`, `steps` e `allergens`; revisão de outro restaurante → `NotFoundException`.

Run: `npm test -- technical-sheets.revisions` → FAIL.

- [ ] **Step 2: Implementar DTOs e rotas**

`SheetItemDto`:

```ts
export class SheetItemDto {
  @IsEnum(SheetItemKind) kind: SheetItemKind;
  @IsOptional() @IsString() ingredientId?: string;
  @IsOptional() @IsString() subrecipeRevisionId?: string;
  @IsEnum(MeasurementBase) base: MeasurementBase;
  @ToNumber() @IsNumber() @IsPositive() quantity: number;
  @IsEnum(Unit) unit: Unit;
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() fc?: number;
  @IsOptional() @ToNumber() @IsNumber() @IsPositive() fco?: number;
  @IsOptional() @IsString() notes?: string;
}
```

`SheetStepDto` (`sortOrder?` inteiro, `procedure` obrigatório, demais strings opcionais) e `SheetAllergenDto` (`name` obrigatório, `sourceItemId?`, `crossContaminationRisk?` booleano, `notes?`).

`CreateRevisionDto extends RevisionContentDto` (herda `changeReason`). `UpdateRevisionDto extends PartialType(RevisionContentDto)`.

Rotas no controller, todas com `@Roles(ADMIN, CHEF)`.

- [ ] **Step 3: Implementar a validação e a escrita do conteúdo**

`replaceRevisionContent(tx, revisionId, content, restaurantId)`:
1. grava campos escalares presentes (`yieldWeight`, `yieldUnit`, `standardPortion`, `portionUnit`, `plannedPortions`, `leftoverPolicy`, `packagingCost`, `otherCosts`, `changeReason`, `notes`);
2. se `items` presente: `tx.sheetItem.deleteMany({ where: { revisionId } })` e recria em ordem (`sortOrder = index`), validando cada item:
   - `INGREDIENT`: exige `ingredientId`, proíbe `subrecipeRevisionId`; `ingredient = findFirst({ id, restaurantId })` senão 404; `dimensionOf(item.unit) === dimensionOf(ingredient.unit)` senão 400;
   - `SUBRECIPE`: exige `subrecipeRevisionId`, proíbe `ingredientId`; carrega revisão via `{ id, sheet: { restaurantId } }`, exige `status: APPROVED` senão 400, e `dimensionOf(item.unit) === dimensionOf(sub.yieldUnit)` senão 400; `subrecipeRevisionId !== revisionId` senão 400;
   - `quantity > 0` (o DTO já garante, repetir na defesa).
3. se `steps` presente: deleteMany + createMany ordenado; idem `allergens`.

`assertNoCycles(revisionId, tx)`: DFS a partir dos itens da revisão; para cada `subrecipeRevisionId`, carrega os itens dessa revisão e segue; se voltar a `revisionId` → `BadRequestException('Subreceita cria ciclo')`. Guardar `visited` para não explodir.

`getRevision` retorna a revisão com `items` ordenados, `steps` e `allergens`; `subrecipeRevision` inclui `sheet: { select: { id, code, name } }`.

- [ ] **Step 4: Rodar e ver passar**

```bash
npm test -- technical-sheets
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/technical-sheets
git commit -m "feat(sheets): add revision content editing with subrecipe validation"
```

---

### Task 6: Envio, aprovação imutável e supersessão

**Files:**
- Modify: `src/technical-sheets/technical-sheets.service.ts`
- Modify: `src/technical-sheets/technical-sheets.controller.ts`
- Test: `src/technical-sheets/technical-sheets.approval.spec.ts`

**Interfaces:**
- Consumes: `getRevision`/`replaceRevisionContent` da Task 5.
- Produces:
  - `submitRevision(sheetId: string, revisionId: string, restaurantId: string)`
  - `approveRevision(sheetId: string, revisionId: string, userId: string, restaurantId: string)`
  - Rotas: `POST /technical-sheets/:id/revisions/:revisionId/submit`, `.../approve`.

- [ ] **Step 1: Escrever os testes (RED)**

- `submitRevision`: `DRAFT → IN_REVIEW`; `APPROVED`/`IN_REVIEW` → 409.
- `approveRevision`: `IN_REVIEW → APPROVED` grava `approvedAt`, `approvedBy`, `validFrom` (default `new Date()`), e `supersededAt: null`.
- Aprovar v2: `updateMany` de supersessão mira `{ sheetId, status: APPROVED, id: { not: revisionId }, supersededAt: null }` com `supersededAt: now`.
- `approveRevision` em `DRAFT` → 409; revisão de outro restaurante → 404.
- Aprovação grava um `AuditLog` (`entity: 'TechnicalSheetRevision'`, `action: 'APPROVE'`, `before: { status: 'IN_REVIEW' }`, `after: { status: 'APPROVED' }`, `userId`, `restaurantId`).
- Aprovar sem itens → 400; sem `yieldWeight` → 400; sem `standardPortion` → 400; item `PL` sem `fc` → 400; item `PC` sem `fc`/`fco` → 400.
- `PATCH` numa revisão `APPROVED` → 409 (coberto na Task 5; repetir aqui pela imutabilidade após aprovar).
- `plannedPortions` ausente na aprovação vira `floor(yieldWeight / standardPortion)` convertendo unidades antes (ex.: `3.6 KG` / `150 G` → 24).

Run: `npm test -- technical-sheets.approval` → FAIL.

- [ ] **Step 2: Implementar**

`submitRevision`: carrega revisão com escopo; `DRAFT` senão 409; `update({ status: IN_REVIEW })`.

`approveRevision`: em `$transaction`:
1. carrega revisão `{ id, sheetId, sheet: { restaurantId } }`; 404 se não for do restaurante;
2. exige `status === IN_REVIEW` senão 409;
3. valida conteúdo: ≥ 1 item; `yieldWeight > 0`; `standardPortion > 0`; para cada item `PL` exige `fc`, `PC` exige `fc` e `fco`;
4. `assertNoCycles`;
5. define `plannedPortions = dto/valor ?? Math.floor(convertQuantity(yieldWeight, yieldUnit, portionUnit) / standardPortion)`;
6. `updateMany` supersedendo aprovadas anteriores; `update` da atual com `status: APPROVED`, `approvedBy`, `approvedAt`, `validFrom: approvedAt`, `supersededAt: null`;
7. `auditLog.create` com o registro do passo 6;
8. devolve a revisão atualizada.

Controller: `POST .../submit` (200) e `POST .../approve` (200), `@Roles(ADMIN, CHEF)`, `userId` de `@CurrentUser()`.

- [ ] **Step 3: Rodar e ver passar**

```bash
npm test -- technical-sheets
```
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src/technical-sheets
git commit -m "feat(sheets): add submit, immutable approval and supersede"
```

---

### Task 7: Prévia de cálculo e exportação CSV

**Files:**
- Create: `src/technical-sheets/technical-sheets.types.ts`
- Create: `src/technical-sheets/dto/calculate.dto.ts`
- Create: `src/technical-sheets/technical-sheets.totals.ts` (montagem dos totais a partir de uma `TotalsRevision`)
- Test: `src/technical-sheets/technical-sheets.totals.spec.ts`
- Create: `src/technical-sheets/csv.ts`
- Test: `src/technical-sheets/csv.spec.ts`
- Modify: `src/technical-sheets/technical-sheets.service.ts`
- Modify: `src/technical-sheets/technical-sheets.controller.ts`
- Test: `src/technical-sheets/technical-sheets.export.spec.ts`

**Interfaces:**
- Consumes: funções das Tasks 2–3; `getRevision` da Task 5.
- Produces:
  - Tipos `TotalsRevision`, `TotalsItem`, `SheetTotals`, `PurchaseNeed` em `technical-sheets.types.ts`
  - `computeTotals(revision: TotalsRevision): SheetTotals` (pura, em `technical-sheets.totals.ts`)
  - `escapeCsvField(value: string | number | null | undefined): string` e `buildRevisionCsv(revision, totals): string` em `csv.ts`
  - `calculate(input: CalculateDto, restaurantId: string): Promise<SheetTotals>`
  - `exportCsv(sheetId: string, revisionId: string, restaurantId: string): Promise<string>`
  - Rotas: `POST /technical-sheets/calculate`, `GET /technical-sheets/:id/revisions/:revisionId/export?format=csv`.

**Tipos exatos (criar em `technical-sheets.types.ts`):**

```ts
export interface TotalsIngredient {
  id: string;
  name: string;
  unit: Unit;
  costPrice: number | null;
}

export interface TotalsItem {
  kind: SheetItemKind;
  base: MeasurementBase;
  quantity: number;
  unit: Unit;
  fc: number | null;
  fco: number | null;
  ingredient?: TotalsIngredient;
  subrecipe?: TotalsRevision;
}

export interface TotalsRevision {
  yieldWeight: number | null;
  yieldUnit: Unit;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: LeftoverPolicy;
  packagingCost: number;
  otherCosts: number;
  items: TotalsItem[];
}

export interface PurchaseNeed {
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: Unit;
}

export interface SheetTotals {
  targetUseful: number;
  scale: number;
  yieldWeight: number | null;
  yieldUnit: Unit;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftover: number | null;
  costTotal: number;
  costComplete: boolean;
  costPerPortion: number | null;
  purchaseNeeds: PurchaseNeed[];
  missingPrices: string[];
}
```

`CalculateDto` (`dto/calculate.dto.ts`):

```ts
export class CalculateDto {
  @IsOptional() @IsString() revisionId?: string;
  @IsOptional() @ValidateNested() @Type(() => RevisionContentDto) revision?: RevisionContentDto;
}
```

Regra: exatamente um dos dois; ambos ou nenhum → 400.

- [ ] **Step 1: Escrever os testes de `computeTotals` (RED)**

Fixtures em `TotalsRevision` (números puros), cobrindo:

- **Ficha de um componente** (frango): `yieldWeight 3.6 KG`, `standardPortion 150 G`, `plannedPortions 24`, item `INGREDIENT` base `PC` qty `3.6 KG`, `fc 1.1`, `fco 0.72`, insumo `KG` com `costPrice 20` → `scale 1`, `costTotal 72`, `costPerPortion 3`, `purchaseNeeds[0].quantity ≈ 5.5 KG` (3.6 / 0.72 × 1.1).
- **Escala e compra PC**: o mesmo item com `plannedPortions 25` → `targetUseful 3.75 KG`, `scale ≈ 1.041667`, `costTotal 75`, `costPerPortion 3`, `purchaseNeeds[0].quantity ≈ 5.729167 KG` (3.75 / 0.72 × 1.1).
- **Ficha multi-item**: `yieldWeight 10 KG`, itens 2 × 5 KG (`PL`, fc 1.25) e 1 × 2 KG (`PC`, fc 1.1, fco 0.72), `plannedPortions 50`, porção 200 G → `targetUseful 10 KG`, `scale 1`; compra por linha: 6.25 KG e 3.0555… KG.
- **Subreceita**: item `SUBRECIPE` qty 1 `KG` de subrevisão com `yieldWeight 4 KG` e 1 insumo de 4 KG → fator 0.25 → consome 1 KG do insumo; custo rolado.
- **Preço ausente**: insumo com `costPrice: null` → `costComplete: false`, `missingPrices` contém o id, e os demais custos continuam somando.
- **Sobra**: `3.5 KG` em porções de `150 G` com 23 porções → `leftover 0.05`.
- **Erro de dimensão**: item `KG` com insumo `L` → `UnitConversionError`/`CalculationError` (o service traduz para 400 no teste seguinte).

Run: `npm test -- technical-sheets.totals` → FAIL.

- [ ] **Step 2: Implementar `computeTotals`**

Assinatura e regra:

```ts
export function computeTotals(revision: TotalsRevision): SheetTotals
```
- `targetUseful = plannedPortions !== null && standardPortion !== null ? convertQuantity(plannedPortions * standardPortion, portionUnit, yieldUnit) : yieldWeight`; se ambos os caminhos resultarem nulos → `CalculationError`;
- `scale = scaleForTarget(targetUseful, yieldWeight)` (se `yieldWeight` nulo → `CalculationError`);
- para cada item, `expand(item, scale)`:
  - `INGREDIENT`: `netQty = convertQuantity(item.quantity * multiplier, item.unit, ingredient.unit)`; `gross = purchaseNeedForItem(netQty, item.base, item.fc, item.fco)`; acumula `costOfQuantity(netQty, ingredient.costPrice)` (se preço nulo → `costComplete = false`, `missingPrices.push`); acumula compra por `ingredientId` (soma `gross`, unidade = `ingredient.unit`);
  - `SUBRECIPE`: `subFactor = subrecipeFactor(convertQuantity(item.quantity * multiplier, item.unit, sub.yieldUnit), sub.yieldWeight)` e recursão nos itens da subrevisão com `multiplier = subFactor`.
- `costTotal = soma dos itens + packagingCost + otherCosts`;
- `leftover` (quando `yieldWeight`, `standardPortion` e `plannedPortions` existem): `leftover(yieldWeight, plannedPortions, convertQuantity(standardPortion, portionUnit, yieldUnit))`, em `yieldUnit`;
- `leftoverValue = leftover > 0 ? leftover * (costTotal / yieldWeight) : 0`;
- `costPerPortion = plannedPortions ? costPerPortion(costTotal, plannedPortions, leftoverPolicy, leftoverValue) : null`;
- devolve `SheetTotals` (valores crus, sem arredondar).

- [ ] **Step 3: Testes de `calculate` e `exportCsv` (RED)**

Service:
- `calculate({ revisionId })` carrega a revisão com escopo e devolve os totais da fixture; `revisionId` de outro restaurante → 404.
- `calculate({ revision })` (payload sem gravar) resolve insumos/subreceitas no banco com escopo e devolve os mesmos totais; `revision` e `revisionId` juntos ou nenhum → 400.
- `UnitConversionError` do domínio é traduzido para `BadRequestException` (400).
- `exportCsv` devolve string começando com `Ficha;`, contém o `revisionNumber`, `Custo total`, e uma linha por item/etapa/alergênico; revisão de outro restaurante → 404.

`csv.spec.ts`: `escapeCsvField('a;b') === '"a;b"'`, aspas dobradas (`'a"b'` → `"a""b"`), `null` → `''`.

Run: `npm test -- technical-sheets` → FAIL.

- [ ] **Step 4: Implementar `calculate`, `exportCsv` e as rotas**

`calculate`: `revisionId` → carrega via Prisma com `sheet: { restaurantId }` e monta `TotalsRevision`; `revision` (DTO) → valida ids no banco, monta `TotalsRevision` com os valores do payload; ambos/nenhum → 400. Envolver a chamada em `try/catch (e instanceof CalculationError) → BadRequestException(e.message)`.

`exportCsv`: carrega revisão (404 com escopo), calcula totais, retorna `buildRevisionCsv(revision, totals)`.

Controller:
```ts
@Post('calculate')
@HttpCode(HttpStatus.OK)
calculate(@Body() dto: CalculateDto, @CurrentUser() user) { return this.service.calculate(dto, user.restaurantId); }

@Get(':id/revisions/:revisionId/export')
@Header('Content-Type', 'text/csv; charset=utf-8')
exportCsv(@Param('id') id, @Param('revisionId') revisionId, @CurrentUser() user) { ... }
```
`format` diferente de `csv` → 400.

CSV (separador `;`, uma seção por bloco):
```
Ficha;<code>;<name>
Revisao;<revisionNumber>;<status>
Data;<ISO(approvedAt ?? createdAt)>
Rendimento;<yieldWeight>;<yieldUnit>
Porcao;<standardPortion>;<portionUnit>
Porcoes;<plannedPortions>
Custo total;<costTotal>
Custo por porcao;<costPerPortion>
Item;<sortOrder>;<kind>;<insumo ou ficha>;<base>;<quantity>;<unit>;<fc>;<fco>
Passo;<sortOrder>;<procedure>;<parameter>;<controlPoint>;<criterion>
Alergenico;<name>;<crossContaminationRisk>
```
Cada célula passa por `escapeCsvField`; linhas separadas por `\n`.

- [ ] **Step 5: Rodar e ver passar**

```bash
npm test -- technical-sheets
```
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/technical-sheets
git commit -m "feat(sheets): add totals preview and CSV export"
```

---

### Task 8: Papel `CHEF` em insumo, fornecedor e compra

**Files:**
- Modify: `src/ingredients/ingredients.controller.ts`
- Modify: `src/suppliers/suppliers.controller.ts`
- Test: `src/auth/roles-metadata.spec.ts`

**Interfaces:**
- Consumes: `ROLES_KEY` de `src/auth/decorators/roles.decorator.ts`; `RolesGuard` global.
- Produces: `@Roles(ADMIN, CHEF)` nas rotas de criação/edição/compra de ingredientes e fornecedores; exclusão continua `ADMIN`.

- [ ] **Step 1: Escrever o teste de metadados (RED)**

```ts
import { ROLES_KEY } from './decorators/roles.decorator';

const rolesOf = (controller: object, method?: string) =>
  method
    ? Reflect.getMetadata(ROLES_KEY, (controller as any).prototype[method])
    : Reflect.getMetadata(ROLES_KEY, controller);

expect(rolesOf(IngredientsController)).toEqual([UserRole.ADMIN, UserRole.CHEF]);
expect(rolesOf(IngredientsController, 'remove')).toEqual([UserRole.ADMIN]);
expect(rolesOf(SuppliersController)).toEqual([UserRole.ADMIN, UserRole.CHEF]);
expect(rolesOf(SuppliersController, 'remove')).toEqual([UserRole.ADMIN]);
```

Run: `npm test -- roles-metadata` → FAIL.

- [ ] **Step 2: Ajustar os controllers**

Classe de `IngredientsController` e `SuppliersController`: `@Roles(UserRole.ADMIN, UserRole.CHEF)`. Nos métodos `remove` (`DELETE`), sobrescrever com `@Roles(UserRole.ADMIN)`. `ProductsController` permanece só `ADMIN` (Chefe não mexe em preço de venda).

- [ ] **Step 3: Rodar e ver passar**

```bash
npm test -- roles-metadata
npm test
```
Expected: novo spec verde; suíte inteira verde.

- [ ] **Step 4: Commit**

```bash
git add src/ingredients/ingredients.controller.ts src/suppliers/suppliers.controller.ts src/auth/roles-metadata.spec.ts
git commit -m "feat(auth): allow CHEF to manage ingredients, suppliers and purchases"
```

---

### Task 9: Seed — usuário Chef e ficha de proteína aprovada

**Files:**
- Modify: `prisma/seed.ts`

**Interfaces:**
- Consumes: enums/models da Task 1.
- Produces: `chef@demo.com` / `chef123` (`UserRole.CHEF` no `Restaurante Demo`); ficha `PROT-001` aprovada, revisão 1, com 1 item de insumo, 1 etapa e 1 alergênico; `TRUNCATE` cobrindo as 5 tabelas novas.

- [ ] **Step 1: Incluir as tabelas novas no `TRUNCATE`**

Adicionar `"AuditLog", "SheetAllergen", "SheetStep", "SheetItem", "TechnicalSheetRevision", "TechnicalSheet"` à lista (antes de `"Ingredient"`, já que `SheetItem` referencia insumo; `CASCADE` cobre o resto).

- [ ] **Step 2: Criar o usuário Chef**

```ts
const chefPassword = await bcrypt.hash('chef123', 10);
const chef = await prisma.user.create({ data: { name: 'Chef', email: 'chef@demo.com', password: chefPassword } });
await prisma.userRestaurant.create({ data: { userId: chef.id, restaurantId: restaurant1.id, role: UserRole.CHEF } });
```
Reaproveitar o padrão de criação de vínculo já usado para admin/caixa/cozinheiro.

- [ ] **Step 3: Criar a ficha de proteína aprovada no `Restaurante Demo`**

Insumo novo: `{ name: 'Frango inteiro', unit: Unit.KG, costPrice: 20.0, supplier: 'Frigorífico', stock: 10, minStock: 2 }` (entra em `restaurant1Config.ingredients`).
Ficha, ao final de `main()`:

```ts
const chicken = await prisma.ingredient.findFirstOrThrow({ where: { restaurantId: restaurant1.id, name: 'Frango inteiro' } });
const approvedAt = new Date();
await prisma.technicalSheet.create({
  data: {
    restaurantId: restaurant1.id, code: 'PROT-001', name: 'Peito de frango desfiado', sector: 'Cozinha quente',
    revisions: { create: {
      revisionNumber: 1, status: RevisionStatus.APPROVED, yieldWeight: 3.6, yieldUnit: Unit.KG,
      standardPortion: 150, portionUnit: Unit.G, plannedPortions: 24, createdBy: chef.id, approvedBy: chef.id,
      approvedAt, validFrom: approvedAt, changeReason: 'Versão inicial (exemplo dos documentos)',
      items: { create: [{ sortOrder: 0, kind: SheetItemKind.INGREDIENT, ingredientId: chicken.id, base: MeasurementBase.PC, quantity: 3.6, unit: Unit.KG, fc: 1.1, fco: 0.72 }] },
      steps: { create: [{ sortOrder: 0, procedure: 'Cozinhar, resfriar e desfiar', controlPoint: 'Temperatura interna', criterion: '≥ 74 °C' }] },
      allergens: { create: [] },
    } },
  },
});
```

- [ ] **Step 4: Rodar o seed duas vezes e conferir**

```bash
npx prisma db seed && npx prisma db seed
docker compose exec -T db psql -U gercoz -d gercoz -tAc 'SELECT count(*) FROM "TechnicalSheet";'
docker compose exec -T db psql -U gercoz -d gercoz -tAc 'SELECT count(*) FROM "Restaurant";'
```
Expected: `1` e `4` depois das duas execuções (idempotente).

- [ ] **Step 5: Rodar as suítes**

```bash
npm test && npm run build
```
Expected: todas as suítes verdes; build limpo.

- [ ] **Step 6: Commit**

```bash
git add prisma/seed.ts
git commit -m "feat(seed): add CHEF user and approved protein technical sheet"
```

---

## Verificação final da fase 1A

```bash
npm test
npm run test:e2e
npm run build
npx prisma migrate deploy
```

Smoke com curl (servidor em `node dist/src/main.js` — `start:prod` está quebrado por motivo pré-existente):

1. login `admin@demo.com`/`admin123` → `partialToken`;
2. `select-empresa` no Restaurante Demo;
3. `GET /technical-sheets` → a ficha `PROT-001` com `latestRevision.status = APPROVED`;
4. `POST /technical-sheets/calculate` com `{ "revisionId": "<id da revisão>" }` → `costComplete: true`, `costPerPortion: 3`, `purchaseNeeds[0].quantity: 5.5`;
5. `GET /technical-sheets/<id>/revisions/<revisionId>/export` → CSV com `Ficha;PROT-001`;
6. `PATCH` na revisão aprovada → 409;
7. `POST /technical-sheets/<id>/revisions` → nova revisão `DRAFT` n.º 2 copiada.
