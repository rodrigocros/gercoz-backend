# Rendimento (Fase 2A — Backend) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar no backend os fatores de rendimento (FC, FCo, global) com origem, homologação e vigência, os ensaios AF-R07 (PB/PL/PC, agregado ΣPC/ΣPL e fator `MEASURED`) e o congelamento do FC/FCo do fator aprovado na revisão da ficha, sem alterar revisões já aprovadas nem lotes.

**Architecture:** Um módulo Nest `yields` (controller + service + DTOs) e funções puras de agregação em `src/yields/yields.calculation.ts`, reaproveitando `fc`, `fco` e `globalYield` de `technical-sheets/calculation/factors.ts`. O `TechnicalSheetsService` ganha um resolvedor de fatores usado ao gravar rascunho e na prévia `calculate`, e a aprovação revalida status/vigência antes de congelar. O schema Prisma ganha `YieldFactor`, `YieldTrial`, os enums `FactorKind`/`FactorStatus` e as referências de fator em `SheetItem`.

**Tech Stack:** NestJS 11, Prisma 7 + Postgres 16 (`Decimal(10,6)` para fator, `Decimal(12,4)` para massa), class-validator/class-transformer, Jest.

**Spec:** `docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` (seções “Rendimento”, “Cálculo”, “API”, “Regras e casos de borda”, “Testes”; decisões 4, 5, 17, 25 e 26).

## Global Constraints

- Toda query de domínio é escopada por `restaurantId`; acesso a registro de outro restaurante responde **404**, inclusive em `factorId`, `ingredientId` e `sheetRevisionId` recebidos no corpo.
- Endpoints de rendimento exigem `@Roles(UserRole.ADMIN, UserRole.CHEF)`; `COOK` e `CASHIER` não acessam.
- Fator só é aplicado a item se `status = APPROVED` e vigente (`validFrom` nulo ou ≤ agora, `validTo` nulo ou ≥ agora). `REFERENCE` e `MEASURED` nunca entram como homologados.
- FC/FCo ficam congelados na revisão aprovada. Mudar, desativar ou aprovar outro fator depois não altera revisão aprovada nem lote.
- `SheetItem.fc`/`fco` são `Decimal(10,6)`; `YieldFactor.value` é `Decimal(10,6)`; massa/volume de ensaio é `Decimal(12,4)`.
- A API devolve JSON número (o `DecimalInterceptor` global converte); DTOs novos aceitam vírgula decimal via `@ToNumber()`.
- FCo > 1 é válido (absorção de água); nada de clampar em 1.
- Cálculo interno em `number` com precisão cheia; arredondamento só na exibição.
- Denominador zero, quantidade ≤ 0 e unidade incompatível → **400**; conflito de estado → **409**.
- Massa↔volume continua **400**; não há densidade neste ciclo.
- Nenhuma dependência de runtime nova; não mexer em telas/produtos nem em `package-lock.json`.
- Ensaios AF-R07 são comparáveis por insumo + método + equipamento + ponto de pesagem; homologação de fator vindo de ensaio exige ao menos 3 lotes.

### Rulings desta fase (registrar no ledger ao executar)

1. **`SheetItem` ganha `fcoFactorId` além de `factorId`.** Um `YieldFactor` tem um único `value` (FC **ou** FCo), então congelar os dois valores exige duas referências. Sem `fcoFactorId`, a proveniência do FCo se perde. Custo se errado: uma coluna nullable a mais.
2. **`factorSource` usa `FACTOR | MANUAL | MIXED`.** FC/FCo explícitos no payload são honrados e marcados `MANUAL`, mesmo existindo fator aprovado; a frase do spec “valor manual só quando não existe fator aprovado” é lida como regra de preenchimento automático, não proibição. Motivo: a UI da 1B já permite FC/FCo manuais e sobrescrever entrada do usuário silenciosamente seria perda de dado.
3. **Fator `GLOBAL` não preenche `fc`/`fco` de item.** Um valor global não determina os dois fatores; `GLOBAL` serve para relatório/homologação. Itens usam fatores `FC` e `FCO`.
4. **Auto-seleção = aprovado mais recente.** Entre fatores `APPROVED` vigentes do mesmo insumo e tipo, vence o `approvedAt` mais recente. Especificidade por corte/método/equipamento/ponto só vale quando o cliente escolhe explicitamente `factorId`/`fcoFactorId`, porque `SheetItem` não carrega esses critérios.
5. **Homologação de fator de ensaio exige `sampleSize >= 3`.** Fatores manuais/`REFERENCE` sem `sampleSize` podem ser aprovados por decisão humana. A aprovação sempre grava `approvedBy` e `approvedAt`.
6. **`YieldTrial` não tem unidade no modelo.** PB/PL/PC são gravados na mesma unidade informada pelo operador (a UI 2B usará kg); o cálculo é adimensional.
7. **Aprovar não sobrescreve fatores aprovados anteriores.** Múltiplos `APPROVED` coexistem; a resolução escolhe o mais recente e cada item guarda o id usado.
8. **Fator referenciado por item é revalidado na aprovação da revisão.** Se foi desativado ou venceu entre o rascunho e a aprovação, a aprovação responde 400 e nada é congelado.

## Review Focus

1. **Fator desativado/vencido depois do rascunho:** aprovar a revisão deve responder 400 e não congelar fator inválido. Teste na Task 7.
2. **Acesso cruzado via `factorId`, `ingredientId` ou `sheetRevisionId`:** deve responder 404, nunca vazar nome/valor de outro restaurante. Testes nas Tasks 3–5.
3. **Item PL/PC sem fator nem manual:** não inventar 1,0; `fc`/`fco` ficam nulos e a aprovação recusa com mensagem. Teste na Task 6.
4. **FCo > 1:** ensaio com absorção deve produzir fator > 1 e ser aceito/usado sem clamp. Teste na Task 2.
5. **`REFERENCE` não homologado:** não pode ser aplicado automaticamente a item nem entrar em prévia como se fosse aprovado. Testes nas Tasks 3 e 6.
6. **Ensaio com `pl = 0`:** deve responder 400 e não persistir `Infinity`/`NaN`. Teste na Task 4.

---

### Task 1: Schema Prisma, enums e migração

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_yield_factors/migration.sql` (gerado)
- Test: nenhum arquivo novo — verificação por migrate + suíte existente.

**Interfaces:**
- Consumes: schema atual com `Restaurant`, `Ingredient`, `TechnicalSheetRevision`, `SheetItem`.
- Produces (para as Tasks 2–7):
  - `enum FactorKind { FC FCO GLOBAL }`
  - `enum FactorStatus { REFERENCE MEASURED APPROVED INACTIVE }`
  - `model YieldFactor`, `model YieldTrial` exatamente com os campos do spec.
  - `SheetItem.factorId`, `SheetItem.fcoFactorId`, `SheetItem.factorSource`, relações `factor` e `fcoFactor`.

- [ ] **Step 1: Adicionar os enums**

Em `prisma/schema.prisma`, após `enum LeftoverPolicy`, adicionar:

```prisma
enum FactorKind {
  FC
  FCO
  GLOBAL
}

enum FactorStatus {
  REFERENCE
  MEASURED
  APPROVED
  INACTIVE
}
```

- [ ] **Step 2: Adicionar os models `YieldFactor` e `YieldTrial`**

Copiar os campos do spec (seção “Rendimento”), com estas relações:

```prisma
model YieldFactor {
  id             String       @id @default(cuid())
  restaurantId   String
  ingredientId   String?
  kind           FactorKind
  cut            String?
  method         String?
  equipment      String?
  weighingPoint  String?
  value          Decimal      @db.Decimal(10, 6)
  source         String?
  sourceRef      String?
  status         FactorStatus @default(REFERENCE)
  sampleSize     Int?
  validFrom      DateTime?    @db.Timestamptz(3)
  validTo        DateTime?    @db.Timestamptz(3)
  createdBy      String
  approvedBy     String?
  approvedAt     DateTime?    @db.Timestamptz(3)
  notes          String?
  createdAt      DateTime     @default(now()) @db.Timestamptz(3)

  restaurant    Restaurant  @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  ingredient    Ingredient? @relation(fields: [ingredientId], references: [id])
  trials        YieldTrial[]
  sheetItems    SheetItem[] @relation("FactorOfItem")
  fcoSheetItems SheetItem[] @relation("FcoFactorOfItem")

  @@index([restaurantId, ingredientId, method])
  @@index([restaurantId, status])
}

model YieldTrial {
  id              String    @id @default(cuid())
  restaurantId    String
  sheetRevisionId String?
  ingredientId    String?
  factorId        String?
  lotCode         String?
  performedAt     DateTime  @db.Timestamptz(3)
  operator        String?
  method          String?
  equipment       String?
  weighingPoint   String?
  pb              Decimal   @db.Decimal(12, 4)
  pl              Decimal   @db.Decimal(12, 4)
  pc              Decimal   @db.Decimal(12, 4)
  trimmings       Decimal?  @db.Decimal(12, 4)
  broth           Decimal?  @db.Decimal(12, 4)
  fc              Decimal?  @db.Decimal(10, 6)
  fco             Decimal?  @db.Decimal(10, 6)
  globalYield     Decimal?  @db.Decimal(10, 6)
  notes           String?
  createdAt       DateTime  @default(now()) @db.Timestamptz(3)

  restaurant    Restaurant              @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  sheetRevision TechnicalSheetRevision? @relation(fields: [sheetRevisionId], references: [id])
  factor        YieldFactor?            @relation(fields: [factorId], references: [id])

  @@index([restaurantId, lotCode])
  @@index([restaurantId, ingredientId, performedAt])
}
```

- [ ] **Step 3: Adicionar os campos de fator em `SheetItem` e as relações inversas**

Em `SheetItem`, após `fco`, adicionar:

```prisma
  factorId            String?
  fcoFactorId         String?
  factorSource        String?
```

E, junto às relações existentes:

```prisma
  factor    YieldFactor? @relation("FactorOfItem", fields: [factorId], references: [id])
  fcoFactor YieldFactor? @relation("FcoFactorOfItem", fields: [fcoFactorId], references: [id])
```

Adicionar as listas inversas:
- `Restaurant`: `yieldFactors YieldFactor[]` e `yieldTrials YieldTrial[]`
- `Ingredient`: `yieldFactors YieldFactor[]`
- `TechnicalSheetRevision`: `yieldTrials YieldTrial[]`

- [ ] **Step 4: Gerar e aplicar a migração**

Run: `npm run db:up && npx prisma migrate dev --name yield_factors && npx prisma generate`
Expected: migration criada e aplicada sem erro; `prisma generate` sem erro.

- [ ] **Step 5: Rodar as suítes para provar que o schema não quebrou nada**

Run: `npm test`
Expected: PASS — nenhuma suíte existente quebra (os mocks de Prisma não dependem do schema).

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(yields): add factor and trial schema"
```

---

### Task 2: Cálculo puro de ensaios e agregação AF-R07

**Files:**
- Create: `src/yields/yields.calculation.ts`
- Test: `src/yields/yields.calculation.spec.ts`

**Interfaces:**
- Consumes: `fc`, `fco`, `globalYield` de `../technical-sheets/calculation/factors`; `CalculationError` de `../technical-sheets/calculation/units`; `FactorKind` de `@prisma/client`.
- Produces (para as Tasks 3–5):
  ```ts
  export interface TrialMeasurements { pb: number; pl: number; pc: number }
  export interface TrialFactors { fc: number; fco: number; globalYield: number }
  export interface AggregatedTrials {
    count: number;
    totalPb: number;
    totalPl: number;
    totalPc: number;
    fc: number | null;
    fco: number | null;
    globalYield: number | null;
    minFco: number | null;
    maxFco: number | null;
  }
  export function computeTrialFactors(m: TrialMeasurements): TrialFactors
  export function aggregateTrials(trials: TrialMeasurements[]): AggregatedTrials
  export function factorValueForKind(kind: FactorKind, aggregate: AggregatedTrials): number
  ```

- [ ] **Step 1: Escrever os testes que falham**

`src/yields/yields.calculation.spec.ts`:

```ts
import { FactorKind } from '@prisma/client';
import { CalculationError } from '../technical-sheets/calculation/units';
import {
  aggregateTrials,
  computeTrialFactors,
  factorValueForKind,
} from './yields.calculation';

const trials = [
  { pb: 5.5, pl: 5, pc: 3.6 },
  { pb: 5.4, pl: 5, pc: 3.5 },
  { pb: 5.6, pl: 5.1, pc: 3.6 },
];

describe('yields.calculation', () => {
  it('calcula FC, FCo e rendimento global de um ensaio', () => {
    const result = computeTrialFactors({ pb: 5.5, pl: 5, pc: 3.6 });
    expect(result.fc).toBeCloseTo(1.1, 10);
    expect(result.fco).toBeCloseTo(0.72, 10);
    expect(result.globalYield).toBeCloseTo(3.6 / 5.5, 10);
  });

  it('aceita FCo maior que 1 (absorção)', () => {
    const result = computeTrialFactors({ pb: 1, pl: 1, pc: 1.2 });
    expect(result.fco).toBeCloseTo(1.2, 10);
  });

  it('recusa ensaio com PL zero', () => {
    expect(() => computeTrialFactors({ pb: 1, pl: 0, pc: 1 })).toThrow(
      CalculationError,
    );
  });

  it('agrega três ensaios por ΣPC/ΣPL com mínimo e máximo de FCo', () => {
    const result = aggregateTrials(trials);

    expect(result.count).toBe(3);
    expect(result.totalPb).toBeCloseTo(16.5, 10);
    expect(result.totalPl).toBeCloseTo(15.1, 10);
    expect(result.totalPc).toBeCloseTo(10.7, 10);
    expect(result.fc).toBeCloseTo(16.5 / 15.1, 10);
    expect(result.fco).toBeCloseTo(10.7 / 15.1, 10);
    expect(result.globalYield).toBeCloseTo(10.7 / 16.5, 10);
    expect(result.minFco).toBeCloseTo(3.5 / 5, 10);
    expect(result.maxFco).toBeCloseTo(3.6 / 5, 10);
  });

  it('devolve agregação vazia (sem NaN) quando não há ensaios', () => {
    expect(aggregateTrials([])).toEqual({
      count: 0,
      totalPb: 0,
      totalPl: 0,
      totalPc: 0,
      fc: null,
      fco: null,
      globalYield: null,
      minFco: null,
      maxFco: null,
    });
  });

  it('escolhe o valor do fator conforme o tipo', () => {
    const aggregate = aggregateTrials(trials);
    expect(factorValueForKind(FactorKind.FC, aggregate)).toBeCloseTo(
      16.5 / 15.1,
      10,
    );
    expect(factorValueForKind(FactorKind.FCO, aggregate)).toBeCloseTo(
      10.7 / 15.1,
      10,
    );
    expect(factorValueForKind(FactorKind.GLOBAL, aggregate)).toBeCloseTo(
      10.7 / 16.5,
      10,
    );
  });

  it('recusa criar valor de fator a partir de agregação vazia', () => {
    expect(() =>
      factorValueForKind(FactorKind.FCO, aggregateTrials([])),
    ).toThrow(CalculationError);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- yields.calculation`
Expected: FAIL — `Cannot find module './yields.calculation'`.

- [ ] **Step 3: Implementar `src/yields/yields.calculation.ts`**

Reusar `fc`, `fco` e `globalYield` de `technical-sheets/calculation/factors.ts` (não duplicar fórmulas). `computeTrialFactors` apenas delega. `aggregateTrials` soma os três totais e, se `count > 0`, calcula `fc = totalPb / totalPl`, `fco = totalPc / totalPl`, `globalYield = totalPc / totalPb`, `minFco`/`maxFco` sobre `fco(t.pc, t.pl)` de cada ensaio; se `count === 0`, devolve o objeto vazio acima. `factorValueForKind` devolve `aggregate.fc`/`fco`/`globalYield` e lança `CalculationError('Sem ensaios para calcular o fator')` quando o valor é `null`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- yields.calculation`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yields/yields.calculation.ts src/yields/yields.calculation.spec.ts
git commit -m "feat(yields): add trial aggregation calculation"
```

---

### Task 3: Módulo `yields` — CRUD e homologação de fatores

**Files:**
- Create: `src/yields/dto/create-yield-factor.dto.ts`
- Create: `src/yields/dto/update-yield-factor.dto.ts`
- Create: `src/yields/yields.service.ts`
- Create: `src/yields/yields.controller.ts`
- Create: `src/yields/yields.module.ts`
- Create: `src/yields/yields.service.spec.ts`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `PrismaService`; `CurrentUser`; `Roles`/`RolesGuard`; `FactorKind`, `FactorStatus` de `@prisma/client`; `ToNumber`.
- Produces (para as Tasks 4–5 e para a 2B):
  ```ts
  findFactors(query: { ingredientId?: string; status?: FactorStatus }, restaurantId: string)
  createFactor(dto: CreateYieldFactorDto, userId: string, restaurantId: string)
  updateFactor(id: string, dto: UpdateYieldFactorDto, restaurantId: string)
  approveFactor(id: string, userId: string, restaurantId: string)
  deactivateFactor(id: string, restaurantId: string)
  ```
  DTO `CreateYieldFactorDto`: `{ ingredientId?, kind, cut?, method?, equipment?, weighingPoint?, value, source?, sourceRef?, sampleSize?, validFrom?, validTo?, notes? }`; status não é aceito na criação (nasce `REFERENCE`). `value` é obrigatório e precisa ser **maior que zero** (`@IsPositive`); FCo > 1 continua válido, então nada de teto em 1.

- [ ] **Step 1: Escrever os testes que falham**

`src/yields/yields.service.spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { FactorKind, FactorStatus } from '@prisma/client';
import { YieldsService } from './yields.service';
import { PrismaService } from '../common/prisma.service';

const factorFixture = {
  id: 'factor-1',
  restaurantId: 'rest-1',
  ingredientId: 'ing-1',
  kind: FactorKind.FCO,
  cut: null,
  method: 'Cozimento',
  equipment: null,
  weighingPoint: 'PC',
  value: 0.72,
  source: 'AF-R07',
  sourceRef: 'L-1',
  status: FactorStatus.REFERENCE,
  sampleSize: null,
  validFrom: null,
  validTo: null,
  createdBy: 'user-1',
  approvedBy: null,
  approvedAt: null,
  notes: null,
  createdAt: new Date('2026-02-01'),
};

const mockPrisma = {
  ingredient: { findFirst: jest.fn() },
  yieldFactor: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
};

describe('YieldsService — fatores', () => {
  let service: YieldsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [YieldsService, { provide: PrismaService, useValue: mockPrisma }],
    }).compile();
    service = module.get<YieldsService>(YieldsService);
  });

  it('lista fatores escopados ao restaurante e filtrados', async () => {
    mockPrisma.yieldFactor.findMany.mockResolvedValue([factorFixture]);

    await service.findFactors(
      { ingredientId: 'ing-1', status: FactorStatus.APPROVED },
      'rest-1',
    );

    expect(mockPrisma.yieldFactor.findMany).toHaveBeenCalledWith({
      where: { restaurantId: 'rest-1', ingredientId: 'ing-1', status: FactorStatus.APPROVED },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('cria fator como REFERENCE com restaurante e autor do chamador', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1', restaurantId: 'rest-1' });
    mockPrisma.yieldFactor.create.mockResolvedValue(factorFixture);

    await service.createFactor(
      {
        ingredientId: 'ing-1',
        kind: FactorKind.FCO,
        method: 'Cozimento',
        weighingPoint: 'PC',
        value: 0.72,
        source: 'AF-R07',
      },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.ingredient.findFirst).toHaveBeenCalledWith({
      where: { id: 'ing-1', restaurantId: 'rest-1' },
    });
    expect(mockPrisma.yieldFactor.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        createdBy: 'user-1',
        status: FactorStatus.REFERENCE,
        kind: FactorKind.FCO,
        ingredientId: 'ing-1',
        value: 0.72,
      }),
    });
  });

  it('recusa fator para insumo de outro restaurante', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue(null);

    await expect(
      service.createFactor(
        { ingredientId: 'ing-2', kind: FactorKind.FC, value: 1.1 },
        'user-1',
        'rest-2',
      ),
    ).rejects.toThrow(NotFoundException);
    expect(mockPrisma.yieldFactor.create).not.toHaveBeenCalled();
  });

  it('recusa editar fator aprovado', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.APPROVED,
    });

    await expect(
      service.updateFactor('factor-1', { value: 0.8 }, 'rest-1'),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.yieldFactor.update).not.toHaveBeenCalled();
  });

  it('aprova fator gravando autor e data', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue(factorFixture);
    mockPrisma.yieldFactor.update.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.APPROVED,
    });

    await service.approveFactor('factor-1', 'user-2', 'rest-1');

    expect(mockPrisma.yieldFactor.update).toHaveBeenCalledWith({
      where: { id: 'factor-1' },
      data: {
        status: FactorStatus.APPROVED,
        approvedBy: 'user-2',
        approvedAt: expect.any(Date),
      },
    });
  });

  it('recusa homologar fator de ensaio com menos de 3 lotes', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.MEASURED,
      sampleSize: 2,
    });

    await expect(
      service.approveFactor('factor-1', 'user-2', 'rest-1'),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.yieldFactor.update).not.toHaveBeenCalled();
  });

  it('desativa fator com escopo de restaurante e 404 quando não existe', async () => {
    mockPrisma.yieldFactor.findFirst.mockResolvedValue(factorFixture);
    mockPrisma.yieldFactor.update.mockResolvedValue({
      ...factorFixture,
      status: FactorStatus.INACTIVE,
    });

    await service.deactivateFactor('factor-1', 'rest-1');
    expect(mockPrisma.yieldFactor.update).toHaveBeenCalledWith({
      where: { id: 'factor-1' },
      data: { status: FactorStatus.INACTIVE },
    });

    mockPrisma.yieldFactor.findFirst.mockResolvedValue(null);
    await expect(
      service.deactivateFactor('factor-x', 'rest-1'),
    ).rejects.toThrow(NotFoundException);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- yields.service`
Expected: FAIL — módulo/serviço não existe.

- [ ] **Step 3: Implementar DTOs, service, controller e module**

DTO de criação com os validadores do bloco “Interfaces”; `update-yield-factor.dto.ts` usa `PartialType` de `@nestjs/mapped-types` (mas a validação de status fica no service). Service:
- `findFactors`: `where` com `restaurantId` + filtros opcionais, `orderBy: { createdAt: 'desc' }`.
- `createFactor`: se `ingredientId`, verificar `ingredient.findFirst({ where: { id, restaurantId } })` → 404; `create` com `restaurantId`, `createdBy`, `status: REFERENCE`, defaults nulos e `validFrom`/`validTo` convertidos para `Date`.
- `updateFactor`: `findFirst({ where: { id, restaurantId } })` → 404; `APPROVED`/`INACTIVE` → 409 (`Fator aprovado não pode ser editado` / `Fator inativo não pode ser editado`); se mudar `ingredientId`, validar insumo; `update`.
- `approveFactor`: `findFirst` scoped → 404; `INACTIVE` → 409; `sampleSize != null && sampleSize < 3` → 400 `Ensaio AF-R07 exige ao menos 3 lotes comparáveis`; `update` com `status: APPROVED`, `approvedBy`, `approvedAt: new Date()`.
- `deactivateFactor`: `findFirst` scoped → 404; `update` para `INACTIVE`.
- Controller `@Controller('yields')` com `@UseGuards(RolesGuard)` e `@Roles(ADMIN, CHEF)`: `GET /yields/factors`, `POST /yields/factors` (201), `PATCH /yields/factors/:id`, `POST /yields/factors/:id/approve` (200), `DELETE /yields/factors/:id` (204). `@CurrentUser()` fornece `userId`/`restaurantId`.
- Registrar `YieldsModule` em `src/app.module.ts`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- yields.service && npm test -- technical-sheets`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yields src/app.module.ts
git commit -m "feat(yields): add factor CRUD and approval"
```

---

### Task 4: Ensaios de rendimento (registro, listagem e detalhe)

**Files:**
- Create: `src/yields/dto/create-yield-trial.dto.ts`
- Modify: `src/yields/yields.service.ts`
- Modify: `src/yields/yields.controller.ts`
- Modify: `src/yields/yields.service.spec.ts`

**Interfaces:**
- Consumes: `computeTrialFactors` (Task 2); `PrismaService`; `ToNumber`.
- Produces (para a Task 5 e para a 2B):
  ```ts
  createTrial(dto: CreateYieldTrialDto, restaurantId: string)
  findTrials(query: { sheetRevisionId?: string; ingredientId?: string }, restaurantId: string)
  findTrial(id: string, restaurantId: string)
  ```
  DTO: `{ sheetRevisionId?, ingredientId?, factorId?, lotCode?, performedAt, operator?, method?, equipment?, weighingPoint?, pb, pl, pc, trimmings?, broth?, notes? }`. O servidor calcula e grava `fc`, `fco` e `globalYield`. `pb`, `pl` e `pc` são obrigatórios e **maiores que zero** (`@ToNumber() @IsNumber() @IsPositive()`), inclusive `pc`: peso final zero/negativo não é ensaio válido.

- [ ] **Step 1: Escrever os testes que falham (append ao spec)**

```ts
const trialFixture = {
  id: 'trial-1',
  restaurantId: 'rest-1',
  sheetRevisionId: 'rev-1',
  ingredientId: 'ing-1',
  factorId: null,
  lotCode: 'L-1',
  performedAt: new Date('2026-02-01'),
  operator: 'Chef',
  method: 'Cozimento',
  equipment: 'Forno',
  weighingPoint: 'PC',
  pb: 5.5,
  pl: 5,
  pc: 3.6,
  trimmings: null,
  broth: null,
  fc: 1.1,
  fco: 0.72,
  globalYield: 3.6 / 5.5,
  notes: null,
  createdAt: new Date('2026-02-01'),
};

describe('YieldsService — ensaios', () => {
  it('registra ensaio calculando FC, FCo e rendimento global', async () => {
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({ id: 'rev-1' });
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.create.mockResolvedValue(trialFixture);

    await service.createTrial(
      {
        sheetRevisionId: 'rev-1',
        ingredientId: 'ing-1',
        lotCode: 'L-1',
        performedAt: '2026-02-01',
        operator: 'Chef',
        method: 'Cozimento',
        equipment: 'Forno',
        weighingPoint: 'PC',
        pb: 5.5,
        pl: 5,
        pc: 3.6,
      },
      'rest-1',
    );

    expect(mockPrisma.yieldTrial.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        sheetRevisionId: 'rev-1',
        ingredientId: 'ing-1',
        performedAt: new Date('2026-02-01'),
        pb: 5.5,
        pl: 5,
        pc: 3.6,
        fc: 1.1,
        fco: 0.72,
        globalYield: expect.closeTo(3.6 / 5.5, 10),
      }),
    });
  });

  it('recusa ensaio com PL zero antes de gravar', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });

    await expect(
      service.createTrial(
        { ingredientId: 'ing-1', performedAt: '2026-02-01', pb: 1, pl: 0, pc: 1 },
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.yieldTrial.create).not.toHaveBeenCalled();
  });

  it('recusa revisão de outro restaurante com 404', async () => {
    mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue(null);

    await expect(
      service.createTrial(
        { sheetRevisionId: 'rev-x', performedAt: '2026-02-01', pb: 1, pl: 1, pc: 1 },
        'rest-2',
      ),
    ).rejects.toThrow(NotFoundException);
    expect(mockPrisma.yieldTrial.create).not.toHaveBeenCalled();
  });

  it('lista ensaios escopados ao restaurante', async () => {
    mockPrisma.yieldTrial.findMany.mockResolvedValue([trialFixture]);

    await service.findTrials({ ingredientId: 'ing-1' }, 'rest-1');

    expect(mockPrisma.yieldTrial.findMany).toHaveBeenCalledWith({
      where: { restaurantId: 'rest-1', ingredientId: 'ing-1' },
      orderBy: { performedAt: 'desc' },
    });
  });

  it('detalhe de ensaio de outro restaurante responde 404', async () => {
    mockPrisma.yieldTrial.findFirst.mockResolvedValue(null);

    await expect(service.findTrial('trial-1', 'rest-2')).rejects.toThrow(
      NotFoundException,
    );
  });
});
```

O mock Prisma do spec passa a incluir `technicalSheetRevision: { findFirst: jest.fn() }` e `yieldTrial: { findMany, findFirst, create }`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- yields.service`
Expected: FAIL — `createTrial` não existe.

- [ ] **Step 3: Implementar DTO, service e rotas**

Service:
- `createTrial`: se `sheetRevisionId`, verificar `technicalSheetRevision.findFirst({ where: { id, sheet: { restaurantId } } })` → 404 `Revisão não encontrada`; se `ingredientId`, verificar insumo scoped → 404 `Insumo não encontrado`; se `factorId`, verificar fator scoped → 404 `Fator não encontrado`; validar `pb/pl/pc` chamando `computeTrialFactors` dentro de `try/catch` que converte `CalculationError` em 400; `create` com `performedAt: new Date(dto.performedAt)`, decimais crus e `fc/fco/globalYield` calculados; opcionais `?? null`.
- `findTrials`: `findMany` com `restaurantId` + filtros, `orderBy: { performedAt: 'desc' }`.
- `findTrial`: `findFirst({ where: { id, restaurantId } })` → 404.
Controller: `GET /yields/trials`, `POST /yields/trials` (201), `GET /yields/trials/:id`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- yields.service`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yields
git commit -m "feat(yields): add yield trial registration"
```

---

### Task 5: Agregado AF-R07 e fator `MEASURED` a partir de ensaios

**Files:**
- Create: `src/yields/dto/aggregate-trials.dto.ts`
- Create: `src/yields/dto/create-factor-from-trials.dto.ts`
- Modify: `src/yields/yields.service.ts`
- Modify: `src/yields/yields.controller.ts`
- Modify: `src/yields/yields.service.spec.ts`

**Interfaces:**
- Consumes: `aggregateTrials`, `factorValueForKind` (Task 2); `findTrials`-style query.
- Produces (para a 2B):
  ```ts
  aggregateTrials(dto: AggregateTrialsDto, restaurantId: string): Promise<AggregatedTrials>
  createFactorFromTrials(dto: CreateFactorFromTrialsDto, userId: string, restaurantId: string)
  ```
  `AggregateTrialsDto`: `{ ingredientId, method?, equipment?, weighingPoint?, performedFrom?, performedTo? }`.
  `CreateFactorFromTrialsDto`: `{ kind, ingredientId, cut?, method?, equipment?, weighingPoint?, performedFrom?, performedTo?, source?, sourceRef?, validFrom?, validTo?, notes? }`.

- [ ] **Step 1: Escrever os testes que falham (append ao spec)**

```ts
describe('YieldsService — AF-R07', () => {
  it('agrega ΣPC/ΣPL por insumo e critérios', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([
      { pb: 5.5, pl: 5, pc: 3.6 },
      { pb: 5.4, pl: 5, pc: 3.5 },
      { pb: 5.6, pl: 5.1, pc: 3.6 },
    ]);

    const result = await service.aggregateTrials(
      { ingredientId: 'ing-1', method: 'Cozimento' },
      'rest-1',
    );

    expect(mockPrisma.yieldTrial.findMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        method: 'Cozimento',
      },
      orderBy: { performedAt: 'asc' },
    });
    expect(result.count).toBe(3);
    expect(result.fco).toBeCloseTo(10.7 / 15.1, 10);
    expect(result.minFco).toBeCloseTo(0.7, 10);
    expect(result.maxFco).toBeCloseTo(0.72, 10);
  });

  it('cria fator MEASURED com sampleSize igual ao número de ensaios', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([
      { pb: 5.5, pl: 5, pc: 3.6 },
      { pb: 5.4, pl: 5, pc: 3.5 },
      { pb: 5.6, pl: 5.1, pc: 3.6 },
    ]);
    mockPrisma.yieldFactor.create.mockResolvedValue({ id: 'factor-new' });

    await service.createFactorFromTrials(
      {
        kind: FactorKind.FCO,
        ingredientId: 'ing-1',
        method: 'Cozimento',
        performedFrom: '2026-02-01',
        performedTo: '2026-02-28',
      },
      'user-1',
      'rest-1',
    );

    expect(mockPrisma.yieldFactor.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        restaurantId: 'rest-1',
        createdBy: 'user-1',
        status: FactorStatus.MEASURED,
        kind: FactorKind.FCO,
        ingredientId: 'ing-1',
        sampleSize: 3,
        source: 'AF-R07',
        value: expect.closeTo(10.7 / 15.1, 10),
      }),
    });
  });

  it('recusa criar fator sem nenhum ensaio comparável', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([]);

    await expect(
      service.createFactorFromTrials(
        { kind: FactorKind.FCO, ingredientId: 'ing-1' },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(BadRequestException);
    expect(mockPrisma.yieldFactor.create).not.toHaveBeenCalled();
  });

  it('aplica o período na consulta dos ensaios', async () => {
    mockPrisma.ingredient.findFirst.mockResolvedValue({ id: 'ing-1' });
    mockPrisma.yieldTrial.findMany.mockResolvedValue([]);

    await service.aggregateTrials(
      {
        ingredientId: 'ing-1',
        performedFrom: '2026-02-01',
        performedTo: '2026-02-28',
      },
      'rest-1',
    );

    expect(mockPrisma.yieldTrial.findMany).toHaveBeenCalledWith({
      where: {
        restaurantId: 'rest-1',
        ingredientId: 'ing-1',
        performedAt: {
          gte: new Date('2026-02-01'),
          lte: new Date('2026-02-28'),
        },
      },
      orderBy: { performedAt: 'asc' },
    });
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- yields.service`
Expected: FAIL — métodos não existem.

- [ ] **Step 3: Implementar DTOs, service e rotas**

Service:
- `aggregateTrials`: validar insumo scoped (404); montar `where` (`restaurantId`, `ingredientId`, `method`, `equipment`, `weighingPoint`, `performedAt` com `gte`/`lte`); `yieldTrial.findMany` com `orderBy: { performedAt: 'asc' }`; mapear `pb/pl/pc` para `Number`; retornar `aggregateTrials(...)` (função pura). Lista vazia devolve agregação vazia, nunca erro.
- `createFactorFromTrials`: mesma consulta; se `count === 0` → 400 `Nenhum ensaio encontrado para os critérios`; `value = factorValueForKind(dto.kind, aggregate)`; `create` com `status: MEASURED`, `sampleSize: aggregate.count`, `source: dto.source ?? 'AF-R07'`, defaults nulos, `createdBy`, `restaurantId`.
Controller: `POST /yields/trials/aggregate` (200) e `POST /yields/factors/from-trials` (201). Declarar ambas antes das rotas `:id` correspondentes, se necessário.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- yields`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/yields
git commit -m "feat(yields): add AF-R07 aggregation and measured factor"
```

---

### Task 6: Snapshot de fatores no rascunho e na prévia de cálculo

**Files:**
- Modify: `src/technical-sheets/dto/revision-content.dto.ts`
- Modify: `src/technical-sheets/technical-sheets.service.ts`
- Modify: `src/technical-sheets/technical-sheets.revisions.spec.ts`
- Modify: `src/technical-sheets/technical-sheets.totals.spec.ts`

**Interfaces:**
- Consumes: `FactorKind`, `FactorStatus`; `SheetItemDto`.
- Produces (para a Task 7 e para a 2B):
  - `SheetItemDto.factorId?: string` e `SheetItemDto.fcoFactorId?: string` (ids de fatores `FC` e `FCO` escolhidos explicitamente).
  - `private resolveItemFactors(db: Prisma.TransactionClient, item: SheetItemDto, restaurantId: string): Promise<{ fc: number | null; fco: number | null; factorId: string | null; fcoFactorId: string | null; factorSource: 'FACTOR' | 'MANUAL' | 'MIXED' | null }>`
  - `revisionDetailInclude.items.include` passa a incluir `factor: true` e `fcoFactor: true`.

- [ ] **Step 1: Escrever os testes que falham**

Em `technical-sheets.revisions.spec.ts` (o mock Prisma ganha `yieldFactor: { findFirst: jest.fn(), findMany: jest.fn() }`):

```ts
it('preenche FC e FCo de fatores aprovados vigentes do insumo', async () => {
  mockPrisma.technicalSheetRevision.findFirst
    .mockResolvedValueOnce(draftFixture)
    .mockResolvedValueOnce(detailedRevision);
  mockPrisma.ingredient.findFirst.mockResolvedValue({
    id: 'ing-1',
    restaurantId: 'rest-1',
    unit: Unit.KG,
    costPrice: 5.5,
  });
  mockPrisma.yieldFactor.findFirst
    .mockResolvedValueOnce({
      id: 'factor-fc',
      restaurantId: 'rest-1',
      ingredientId: 'ing-1',
      kind: FactorKind.FC,
      value: 1.1,
      status: FactorStatus.APPROVED,
      validFrom: null,
      validTo: null,
    })
    .mockResolvedValueOnce({
      id: 'factor-fco',
      restaurantId: 'rest-1',
      ingredientId: 'ing-1',
      kind: FactorKind.FCO,
      value: 0.72,
      status: FactorStatus.APPROVED,
      validFrom: null,
      validTo: null,
    });

  await service.updateRevision(
    'sheet-1',
    'rev-1',
    {
      items: [
        {
          kind: SheetItemKind.INGREDIENT,
          ingredientId: 'ing-1',
          base: MeasurementBase.PC,
          quantity: 1,
          unit: Unit.KG,
        },
      ],
    },
    'rest-1',
  );

  const data = mockPrisma.sheetItem.createMany.mock.calls[0][0].data;
  expect(data[0]).toEqual(
    expect.objectContaining({
      fc: 1.1,
      fco: 0.72,
      factorId: 'factor-fc',
      fcoFactorId: 'factor-fco',
      factorSource: 'FACTOR',
    }),
  );
});

it('preserva FC/FCo manuais e não consulta fator', async () => {
  mockPrisma.technicalSheetRevision.findFirst
    .mockResolvedValueOnce(draftFixture)
    .mockResolvedValueOnce(detailedRevision);
  mockPrisma.ingredient.findFirst.mockResolvedValue({
    id: 'ing-1',
    restaurantId: 'rest-1',
    unit: Unit.KG,
    costPrice: 5.5,
  });

  await service.updateRevision(
    'sheet-1',
    'rev-1',
    {
      items: [
        {
          kind: SheetItemKind.INGREDIENT,
          ingredientId: 'ing-1',
          base: MeasurementBase.PC,
          quantity: 1,
          unit: Unit.KG,
          fc: 1.2,
          fco: 0.8,
        },
      ],
    },
    'rest-1',
  );

  expect(mockPrisma.yieldFactor.findFirst).not.toHaveBeenCalled();
  const data = mockPrisma.sheetItem.createMany.mock.calls[0][0].data;
  expect(data[0]).toEqual(
    expect.objectContaining({
      fc: 1.2,
      fco: 0.8,
      factorId: null,
      fcoFactorId: null,
      factorSource: 'MANUAL',
    }),
  );
});

it('não inventa fator para item sem fator aprovado', async () => {
  mockPrisma.technicalSheetRevision.findFirst
    .mockResolvedValueOnce(draftFixture)
    .mockResolvedValueOnce(detailedRevision);
  mockPrisma.ingredient.findFirst.mockResolvedValue({
    id: 'ing-1',
    restaurantId: 'rest-1',
    unit: Unit.KG,
    costPrice: 5.5,
  });
  mockPrisma.yieldFactor.findFirst.mockResolvedValue(null);

  await service.updateRevision(
    'sheet-1',
    'rev-1',
    {
      items: [
        {
          kind: SheetItemKind.INGREDIENT,
          ingredientId: 'ing-1',
          base: MeasurementBase.PL,
          quantity: 1,
          unit: Unit.KG,
        },
      ],
    },
    'rest-1',
  );

  const data = mockPrisma.sheetItem.createMany.mock.calls[0][0].data;
  expect(data[0]).toEqual(
    expect.objectContaining({ fc: null, fco: null, factorId: null, factorSource: null }),
  );
});

it('recusa fator explícito de tipo diferente do campo', async () => {
  mockPrisma.technicalSheetRevision.findFirst.mockResolvedValueOnce(draftFixture);
  mockPrisma.ingredient.findFirst.mockResolvedValue({
    id: 'ing-1',
    restaurantId: 'rest-1',
    unit: Unit.KG,
    costPrice: 5.5,
  });
  mockPrisma.yieldFactor.findFirst.mockResolvedValue({
    id: 'factor-fco',
    restaurantId: 'rest-1',
    ingredientId: 'ing-1',
    kind: FactorKind.FCO,
    value: 0.72,
    status: FactorStatus.APPROVED,
    validFrom: null,
    validTo: null,
  });

  await expect(
    service.updateRevision(
      'sheet-1',
      'rev-1',
      {
        items: [
          {
            kind: SheetItemKind.INGREDIENT,
            ingredientId: 'ing-1',
            base: MeasurementBase.PL,
            quantity: 1,
            unit: Unit.KG,
            factorId: 'factor-fco',
          },
        ],
      },
      'rest-1',
    ),
  ).rejects.toThrow(BadRequestException);
});
```

Em `technical-sheets.totals.spec.ts`, um teste de prévia:

```ts
it('resolve fatores aprovados na prévia de conteúdo sem FC/FCo', async () => {
  mockPrisma.ingredient.findFirst.mockResolvedValue({
    id: 'ing-1',
    restaurantId: 'rest-1',
    name: 'Frango',
    unit: Unit.KG,
    costPrice: 5.5,
  });
  mockPrisma.yieldFactor.findFirst
    .mockResolvedValueOnce({ id: 'f-fc', kind: FactorKind.FC, value: 1.1, status: FactorStatus.APPROVED, ingredientId: 'ing-1', validFrom: null, validTo: null })
    .mockResolvedValueOnce({ id: 'f-fco', kind: FactorKind.FCO, value: 0.72, status: FactorStatus.APPROVED, ingredientId: 'ing-1', validFrom: null, validTo: null });

  const result = await service.calculate(
    {
      revision: {
        yieldWeight: 3.6,
        yieldUnit: Unit.KG,
        standardPortion: 150,
        portionUnit: Unit.G,
        plannedPortions: 24,
        items: [
          {
            kind: SheetItemKind.INGREDIENT,
            ingredientId: 'ing-1',
            base: MeasurementBase.PC,
            quantity: 3.6,
            unit: Unit.KG,
          },
        ],
      },
    },
    'rest-1',
  );

  expect(result.costTotal).toBeCloseTo(19.8, 6);
  expect(result.purchaseNeeds[0].quantity).toBeCloseTo(5.5, 6);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- technical-sheets.revisions technical-sheets.totals`
Expected: FAIL — `factorId`/`fcoFactorId` não existem no DTO e fatores não são resolvidos.

- [ ] **Step 3: Implementar a resolução e usá-la nos dois caminhos**

- Em `revision-content.dto.ts`, adicionar `@IsOptional() @IsString() factorId?: string;` e `@IsOptional() @IsString() fcoFactorId?: string;` em `SheetItemDto`.
- Em `buildSheetItem`, substituir o uso direto de `item.fc`/`item.fco` pela chamada a `resolveItemFactors(tx, item, restaurantId)` e gravar `fc`, `fco`, `factorId`, `fcoFactorId`, `factorSource`. Manter as validações de unidade/insumo existentes.
- Em `resolveItemFactors`:
  - Item sem insumo (subreceita) → devolve `fc/fco` do payload, ids nulos, `factorSource` `MANUAL` se algum valor veio, senão `null`.
  - Buscar fator automático apenas para os campos relevantes à base: `PB` nenhum, `PL` só `fc`, `PC` `fc` e `fco`. Valores manuais do payload continuam honrados em qualquer base.
  - Para cada campo `fc`/`fco`: se o payload trouxe valor, é manual; senão buscar fator:
    - explícito (`factorId` para FC, `fcoFactorId` para FCO): carregar scoped; se não existe → 404; se `status !== APPROVED` → 400 `Fator precisa estar aprovado`; se fora da vigência → 400 `Fator fora de vigência`; se `kind` não corresponde ao campo → 400 `Tipo de fator incompatível`; se `ingredientId` preenchido e diferente do item → 400 `Fator não pertence ao insumo`.
    - automático: `findFirst` com `restaurantId`, `ingredientId`, `status: APPROVED`, `kind` correspondente, janela de vigência (`validFrom` nulo ou ≤ agora; `validTo` nulo ou ≥ agora), `orderBy: [{ approvedAt: 'desc' }, { createdAt: 'desc' }]`.
  - `factorSource`: ambos de fator → `FACTOR`; ambos manuais → `MANUAL`; misto → `MIXED`; nenhum valor → `null`.
  - Resolver os dois campos **em sequência** (primeiro `fc`, depois `fco`), nunca em paralelo: os testes enfileiram mocks na ordem FC/FCO com `mockResolvedValueOnce`.
- Em `totalsFromContent`, chamar `resolveItemFactors(this.prisma as Prisma.TransactionClient, item, restaurantId)` para itens `INGREDIENT` e usar `fc`/`fco` resolvidos no `TotalsItem`. Converte `CalculationError` em 400 como já faz `calculate`.
- Em `revisionDetailInclude`, adicionar `factor: true` e `fcoFactor: true` no include de `items`.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- technical-sheets`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/technical-sheets
git commit -m "feat(sheets): resolve approved yield factors in drafts"
```

---

### Task 7: Congelamento na aprovação e cópia de revisão

**Files:**
- Modify: `src/technical-sheets/technical-sheets.service.ts`
- Modify: `src/technical-sheets/technical-sheets.approval.spec.ts`
- Modify: `src/technical-sheets/technical-sheets.revisions.spec.ts`

**Interfaces:**
- Consumes: `SheetItem.factorId`/`fcoFactorId`/`factorSource` (Task 6); `FactorStatus`.
- Produces: `private assertFactorsFrozen(items, restaurantId, tx): Promise<void>` chamado por `approveRevision` antes de atualizar o status.

- [ ] **Step 1: Escrever os testes que falham**

Em `technical-sheets.revisions.spec.ts`, no teste de `createRevision`, estender o `itemFixture` com `factorId: 'factor-fc', fcoFactorId: 'factor-fco', factorSource: 'FACTOR'` e adicionar ao expect:

```ts
expect(data.items.create[0]).toEqual(
  expect.objectContaining({
    factorId: 'factor-fc',
    fcoFactorId: 'factor-fco',
    factorSource: 'FACTOR',
  }),
);
```

Em `technical-sheets.approval.spec.ts` (mock ganha `yieldFactor: { findMany: jest.fn() }`):

```ts
it('recusa aprovar revisão cujo fator foi desativado depois do rascunho', async () => {
  mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
    ...inReviewRevision,
    items: [{ ...pcItemFixture, factorId: 'factor-fc', fcoFactorId: 'factor-fco', factorSource: 'FACTOR' }],
  });
  mockPrisma.yieldFactor.findMany.mockResolvedValue([
    {
      id: 'factor-fc',
      restaurantId: 'rest-1',
      status: FactorStatus.INACTIVE,
      validFrom: null,
      validTo: null,
    },
  ]);

  await expect(
    service.approveRevision('sheet-1', 'rev-2', 'user-1', 'rest-1'),
  ).rejects.toThrow(BadRequestException);

  expect(mockPrisma.technicalSheetRevision.update).not.toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ status: RevisionStatus.APPROVED }) }),
  );
});

it('aprova revisão com fatores aprovados e vigentes', async () => {
  mockPrisma.technicalSheetRevision.findFirst.mockResolvedValue({
    ...inReviewRevision,
    items: [{ ...pcItemFixture, factorId: 'factor-fc', fcoFactorId: 'factor-fco', factorSource: 'FACTOR' }],
  });
  mockPrisma.yieldFactor.findMany.mockResolvedValue([
    { id: 'factor-fc', restaurantId: 'rest-1', status: FactorStatus.APPROVED, validFrom: null, validTo: null },
    { id: 'factor-fco', restaurantId: 'rest-1', status: FactorStatus.APPROVED, validFrom: null, validTo: null },
  ]);

  await service.approveRevision('sheet-1', 'rev-2', 'user-1', 'rest-1');

  expect(mockPrisma.technicalSheetRevision.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: 'rev-2' },
      data: expect.objectContaining({ status: RevisionStatus.APPROVED }),
    }),
  );
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- technical-sheets.approval technical-sheets.revisions`
Expected: FAIL — fatores não são copiados nem validados.

- [ ] **Step 3: Implementar**

- `createRevision` passa a copiar `factorId`, `fcoFactorId` e `factorSource` de cada item.
- Em `approveRevision`, após `assertApprovable` e `assertNoCycles`, chamar `assertFactorsFrozen(revision.items, restaurantId, tx)`:
  - coletar ids não nulos de `factorId`/`fcoFactorId`;
  - se vazio, retornar;
  - `yieldFactor.findMany({ where: { id: { in: ids }, restaurantId } })`;
  - para cada id referenciado: se não estiver no resultado, ou `status !== APPROVED`, ou fora da janela de vigência (`validFrom` > agora ou `validTo` < agora) → `BadRequestException('Fator do item não está aprovado ou vigente')`.
- Não recalcular `fc`/`fco` na aprovação: o snapshot gravado no rascunho é o que congela; a validação garante que ele ainda era homologado no momento do congelamento.

- [ ] **Step 4: Rodar e ver passar**

Run: `npm test -- technical-sheets`
Expected: PASS.

- [ ] **Step 5: Verificação final da fase**

Run: `npm test && npm run build && npm run lint`
Expected: PASS. `lint` pode reescrever formatação (`--fix`), então revisar o diff antes do commit.

- [ ] **Step 6: Commit**

```bash
git add src/technical-sheets
git commit -m "feat(sheets): freeze yield factors on approval"
```

---

## Self-Review

- **Cobertura do spec:** fatores com origem/status/vigência/aprovação humana (Tasks 1, 3); ensaio AF-R07 com PB/PL/PC e agregado ΣPC/ΣPL por insumo + método + equipamento + ponto (Tasks 2, 4, 5); fator `MEASURED` a partir da coleta (Task 5); FC/FCo congelados na revisão aprovada e mudança de fator não reescreve histórico (Tasks 6, 7); `REFERENCE` nunca aplicado como homologado (Tasks 3, 6); FCo > 1 aceito (Task 2); tenant isolation em todas as rotas (Tasks 3–5). **Fora desta fase, por decisão de escopo:** UI `/rendimento`, editor escolhendo fator e seed final (fase 2B/5), lote e desvio (fases 3–4).
- **Tipos:** `AggregatedTrials` definido na Task 2 e consumido nas Tasks 3–5; `factorId`/`fcoFactorId` definidos na Task 6 e usados na 7; `factorSource` com os mesmos três valores em ambas.
- **Review Focus:** cada linha tem teste na task dona (1→7, 2→3/5, 3→6, 4→2, 5→3/6, 6→4).
- **Proporção:** o plano descreve assinaturas e testes; os corpos ficam para o implementador, exceto as regras de resolução/aprovação que o spec não fixa.
