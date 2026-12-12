# Produção (Fase 3B-1 — Frontend) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar `/producao` (lista), `/producao/novo` (criação com prévia de compra), a bancada de leitura `/producao/[id]`
com planejamento, ciclo de vida e export CSV, e o card "Produção" em `/modulos`.

**Architecture:** Duas tasks de backend mínimo no `gercoz-backend` (override de meta no `calculate` e endpoint leve de
revisões aprovadas) e seis tasks de frontend no `gercoz-frontend`. O frontend segue o padrão existente: tipos em
`src/types`, React Query em `src/hooks`, regras puras em `src/lib` (testadas sem React) e páginas em
`src/app/(admin)/producao/**`. A bancada é uma página única com seções empilhadas; 3B-2 adiciona consumo,
controles, fechamento e correção.

**Tech Stack:** NestJS 11 + Prisma 7 (backend), Next 14 App Router, React 18, React Query 5, axios, Base UI,
Tailwind, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-12-fase-3b-producao-frontend-design.md`, lida junto com
`docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` (seções "Frontend",
"Produção", "Regras e casos de borda" e "Testes"). Em conflito, a spec mestre vence.

**Repositórios:** `gercoz-backend` para as Tasks 1–2; `gercoz-frontend` para as Tasks 3–8. Todos os comandos
(`npm test`, `npx tsc --noEmit`, `npm run build`, commits) rodam no repositório da task.

## Global Constraints

- Escopo 3B-1: lista, criação, bancada de leitura/planejamento/ciclo/export e card. Consumo, controles,
  fechamento e correção são 3B-2 e **não** entram.
- Nenhuma query envia `restaurantId`; o isolamento é do servidor.
- A API devolve `Decimal` já convertido em `number`; nunca chamar `Number()` de novo nem tratar como string.
- Nenhum total de lote é recalculado no cliente: aderência, desvio, conformes, sobra e custo por porção vêm de
  `summary`; o frontend só formata.
- Preço ausente nunca vira zero; custo incompleto é visível.
- Mensagens de erro sempre via `extractApiError` (pt-BR), nunca engolidas.
- Datas: período da lista usa início/fim do dia local (`dateInputToStartOfDayIso`/`dateInputToEndOfDayIso`);
  exibição com `formatDateTime`/`formatDate`.
- Alvos de toque ≥ 44 px (`h-11`/`h-12`), `inputMode="decimal"` nos numéricos, nada dependente de hover,
  responsivo para tablet.
- Nenhuma dependência de runtime nova; `package.json`/`package-lock.json` intocados.
- Não tocar em telas de produto/cardápio nem em código da fase 3A além dos dois pontos do backend abaixo.
- Gates frontend: `npm test` e `npm run build`; `npm run lint` com código 0 (warnings pré-existentes tolerados).
  Baseline: 44 suítes / 234 testes.
- Gates backend: `npx jest src/technical-sheets`, `npm test`, `npx tsc --noEmit`. Baseline: 32 suítes / 338 testes.

## Review Focus

1. **Meta por peso ignorada quando a revisão tem `plannedPortions`.** O alvo precisa vir do override, não do
   campo da revisão. Teste na Task 1 (portions, weight e ambos).
2. **Período da lista deslocando o dia por fuso.** `toISOString()` de uma data crua muda o dia; os helpers de
   início/fim do dia local são obrigatórios. Teste na Task 5.
3. **Código idempotente duplicando lote.** Criar com `code` existente deve abrir o lote devolvido, sem segunda
   criação nem erro. Teste na Task 6.
4. **409 de versão perdendo o formulário de planejamento.** Em conflito, mostrar a mensagem do backend,
   recarregar o detalhe e manter o diálogo aberto. Teste na Task 7.
5. **Ação oferecida fora do estado/papel.** Iniciar só em `PLANNED`, cancelar em `PLANNED`/`IN_PROGRESS`, exportar
   em todos; COOK não vê escrita. Teste na Task 3 e na Task 7.
6. **Custo incompleto silencioso.** `costComplete: false` precisa aparecer na bancada. Teste na Task 7.

---

## File Structure

**Backend**
- Modify `src/technical-sheets/dto/calculate.dto.ts` — meta opcional.
- Modify `src/technical-sheets/technical-sheets.types.ts` — `TargetOverride`, `ApprovedRevisionSummary`.
- Modify `src/technical-sheets/technical-sheets.totals.ts` — `computeTotals(revision, target?)`.
- Modify `src/technical-sheets/technical-sheets.service.ts` — `calculate` repassa a meta; `findApprovedRevisions`.
- Modify `src/technical-sheets/technical-sheets.controller.ts` — rota `GET revisions/approved`.
- Modify `src/technical-sheets/technical-sheets.totals.spec.ts` — testes da meta.
- Create `src/technical-sheets/technical-sheets.controller.spec.ts` — permissões da rota nova.
- Modify `src/technical-sheets/technical-sheets.service.spec.ts` — teste de `findApprovedRevisions`.

**Frontend**
- Create `src/types/production.ts` — contrato da API.
- Create `src/lib/production.ts` + `src/lib/production.test.ts` — rótulos, ações, payloads, formatação.
- Create `src/hooks/use-production.ts` + `src/hooks/use-production.test.tsx` — queries e mutações.
- Create `src/app/(admin)/producao/page.tsx` + `page.test.tsx` — lista.
- Create `src/app/(admin)/producao/novo/page.tsx` + `components/new-lot-form.tsx` + `components/new-lot-form.test.tsx`.
- Create `src/app/(admin)/producao/[id]/page.tsx` + `components/planning-dialog.tsx` +
  `components/planning-dialog.test.tsx` + `page.test.tsx`.
- Modify `src/app/modulos/page.tsx` + `page.test.tsx` — card "Produção".

---

### Task 1: Meta de cálculo no backend

**Files:**
- Modify: `src/technical-sheets/dto/calculate.dto.ts`
- Modify: `src/technical-sheets/technical-sheets.types.ts`
- Modify: `src/technical-sheets/technical-sheets.totals.ts`
- Modify: `src/technical-sheets/technical-sheets.service.ts`
- Test: `src/technical-sheets/technical-sheets.totals.spec.ts`

**Interfaces:**
- Produces: `TargetOverride { plannedPortions?: number; plannedWeight?: number }` em
  `technical-sheets.types.ts`.
- Produces: `computeTotals(revision: TotalsRevision, target?: TargetOverride): SheetTotals`.
- Produces: `CalculateDto` com `plannedPortions?: number` e `plannedWeight?: number`.
- Consumes: `resolveTargetUseful`, `calculate`, `CalculationError` existentes.

- [ ] **Step 1: Escrever os testes que falham**

Em `technical-sheets.totals.spec.ts`, dentro de `describe('calculate', ...)`, adicionar um
`describe('meta de cálculo', ...)` usando uma revisão PB com `yieldWeight: 3.6`, `standardPortion: 150`,
`portionUnit: G`, `plannedPortions: 24`, item PB `3.6 KG` de insumo a `20/KG` (a mesma fixtura de insumo já
usada no arquivo). Casos e asserções:

```ts
it('usa a meta em porções no lugar do planejado da revisão', async () => {
  const totals = computeTotals(revision, { plannedPortions: 12 });
  expect(totals.targetUseful).toBeCloseTo(1.8, 10);
  expect(totals.scale).toBeCloseTo(0.5, 10);
  expect(totals.plannedPortions).toBe(12);
  expect(totals.costTotal).toBeCloseTo(36, 10);
  expect(totals.costPerPortion).toBeCloseTo(3, 10);
  expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(1.8, 10);
});

it('usa a meta em peso mesmo quando a revisão tem porções planejadas', async () => {
  const totals = computeTotals(revision, { plannedWeight: 1.8 });
  expect(totals.targetUseful).toBeCloseTo(1.8, 10);
  expect(totals.scale).toBeCloseTo(0.5, 10);
  expect(totals.yieldWeight).toBe(3.6);
  expect(totals.costTotal).toBeCloseTo(36, 10);
  expect(totals.costPerPortion).toBeNull();
  expect(totals.purchaseNeeds[0].quantity).toBeCloseTo(1.8, 10);
});

it('recusa meta em porções quando a revisão não tem porção padrão', () => {
  const semPorcao = baseRevision({
    yieldWeight: 3.6,
    standardPortion: null,
    plannedPortions: 24,
    items: [ingredientItem({ base: MeasurementBase.PB, quantity: 3.6, unit: Unit.KG, ingredient: chicken })],
  });
  expect(() => computeTotals(semPorcao, { plannedPortions: 12 })).toThrow(
    new CalculationError('Porção padrão é obrigatória para meta em porções'),
  );
});

it('recusa porções e peso juntos na prévia do serviço', async () => {
  await expect(
    service.calculate(
      { revision: revisionDto, plannedPortions: 12, plannedWeight: 1.8 },
      'rest-1',
    ),
  ).rejects.toThrow(
    new BadRequestException('Informe porções ou peso, mas não ambos'),
  );
});
```

`revisionDto` é o `RevisionContentDto` com os mesmos valores da revisão acima (`plannedPortions: 24`,
`standardPortion: 150`, `yieldWeight: 3.6`, item `{ kind: INGREDIENT, ingredientId: 'ing-1',
base: PB, quantity: 3.6, unit: KG }`), com o insumo resolvido pelo mock já existente.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/technical-sheets/technical-sheets.totals.spec.ts -t "meta de cálculo"`
Expected: FAIL — `computeTotals` aceita só um argumento / meta ignorada.

- [ ] **Step 3: Implementar**

1. Em `technical-sheets.types.ts`:

```ts
export interface TargetOverride {
  plannedPortions?: number;
  plannedWeight?: number;
}
```

2. Em `technical-sheets.totals.ts`, `computeTotals(revision, target?: TargetOverride)`:
   - `resolveTargetUseful(revision, target)`:
     - `target?.plannedPortions !== undefined` → exige `standardPortion !== null`, senão
       `CalculationError('Porção padrão é obrigatória para meta em porções')`; retorna
       `convertQuantity(plannedPortions * standardPortion, portionUnit, yieldUnit)`.
     - senão `target?.plannedWeight !== undefined` → retorna `plannedWeight` (já na `yieldUnit`).
     - senão o comportamento atual.
   - `const effectivePortions = target?.plannedPortions ?? (target?.plannedWeight !== undefined ? null : revision.plannedPortions)`.
   - `costPerPortion` usa `effectivePortions`; `plannedPortions` no retorno é `effectivePortions`.
   - `leftover`, `yieldWeight`, `missingPrices` e `costTotal` continuam como hoje.
3. Em `calculate.dto.ts`, adicionar os dois campos opcionais com `@ToNumber()`/validação
   (`@IsInt() @Min(1)` para porções; `@IsNumber() @IsPositive()` para peso).
4. Em `technical-sheets.service.ts`, `calculate` rejeita os dois juntos com
   `BadRequestException('Informe porções ou peso, mas não ambos')` **antes** de carregar a revisão e chama
   `computeTotals(totalsRevision, { plannedPortions: dto.plannedPortions, plannedWeight: dto.plannedWeight })`.

- [ ] **Step 4: Rodar os testes**

Run: `npx jest src/technical-sheets/technical-sheets.totals.spec.ts`
Expected: PASS.
Run: `npm test && npx tsc --noEmit`
Expected: 32+ suítes verdes, tsc limpo.

- [ ] **Step 5: Commit**

```bash
git add src/technical-sheets
git commit -m "feat(technical-sheets): allow target override in sheet preview"
```

---

### Task 2: Endpoint de revisões aprovadas

**Files:**
- Modify: `src/technical-sheets/technical-sheets.types.ts`
- Modify: `src/technical-sheets/technical-sheets.service.ts`
- Modify: `src/technical-sheets/technical-sheets.controller.ts`
- Modify: `src/technical-sheets/technical-sheets.service.spec.ts`
- Create: `src/technical-sheets/technical-sheets.controller.spec.ts`

**Interfaces:**
- Produces: `ApprovedRevisionSummary`:

```ts
export interface ApprovedRevisionSummary {
  id: string;
  revisionNumber: number;
  sheetId: string;
  sheet: { id: string; code: string; name: string };
  yieldWeight: number | null;
  yieldUnit: Unit;
  standardPortion: number | null;
  portionUnit: Unit;
  plannedPortions: number | null;
  leftoverPolicy: LeftoverPolicy;
  approvedAt: Date | null;
}
```

- Produces: `TechnicalSheetsService.findApprovedRevisions(restaurantId: string): Promise<ApprovedRevisionSummary[]>`.
- Produces: `GET /technical-sheets/revisions/approved` (ADMIN/CHEF, herdado do `@Roles` da classe).

- [ ] **Step 1: Escrever os testes que falham**

Em `technical-sheets.service.spec.ts`, adicionar `findMany: jest.fn()` ao mock
`technicalSheetRevision` existente e escrever:

```ts
describe('findApprovedRevisions', () => {
  it('lista revisões aprovadas e não supersedidas do restaurante', async () => {
    mockPrisma.technicalSheetRevision.findMany.mockResolvedValue([
      {
        id: 'rev-1', revisionNumber: 1, sheetId: 'sheet-1',
        sheet: { id: 'sheet-1', code: 'PROT-001', name: 'Peito de frango' },
        yieldWeight: 3.6, yieldUnit: 'KG', standardPortion: 150, portionUnit: 'G',
        plannedPortions: 24, leftoverPolicy: 'ALL_TO_PORTIONS', approvedAt: new Date('2026-12-12'),
      },
    ]);

    const rows = await service.findApprovedRevisions('rest-1');

    expect(mockPrisma.technicalSheetRevision.findMany).toHaveBeenCalledWith({
      where: { status: 'APPROVED', supersededAt: null, sheet: { restaurantId: 'rest-1' } },
      select: {
        id: true, revisionNumber: true, sheetId: true,
        sheet: { select: { id: true, code: true, name: true } },
        yieldWeight: true, yieldUnit: true, standardPortion: true, portionUnit: true,
        plannedPortions: true, leftoverPolicy: true, approvedAt: true,
      },
      orderBy: [{ sheet: { name: 'asc' } }, { revisionNumber: 'desc' }],
    });
    expect(rows[0].id).toBe('rev-1');
  });

  it('devolve lista vazia quando não há revisão aprovada', async () => {
    mockPrisma.technicalSheetRevision.findMany.mockResolvedValue([]);
    await expect(service.findApprovedRevisions('rest-1')).resolves.toEqual([]);
  });
});
```

Em `technical-sheets.controller.spec.ts` (novo):

```ts
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { TechnicalSheetsController } from './technical-sheets.controller';

it('expõe a rota apenas para ADMIN e CHEF', () => {
  expect(Reflect.getMetadata(ROLES_KEY, TechnicalSheetsController)).toEqual([
    'ADMIN',
    'CHEF',
  ]);
  expect(
    typeof TechnicalSheetsController.prototype.findApprovedRevisions,
  ).toBe('function');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/technical-sheets -t "findApprovedRevisions|rota apenas"` e
`npx tsc --noEmit`
Expected: FAIL — método/rota inexistentes.

- [ ] **Step 3: Implementar**

1. Tipo `ApprovedRevisionSummary` em `technical-sheets.types.ts`.
2. `findApprovedRevisions` no service com o `findMany` do teste; `yieldWeight`/`standardPortion` convertidos por
   `this.numberOrNull(...)` (o select devolve `Decimal`), `approvedAt` permanece `Date` (interceptor converte).
3. Rota no controller, **antes** de `@Get(':id')`:

```ts
@Get('revisions/approved')
async findApprovedRevisions(@CurrentUser() user: { restaurantId: string }) {
  return this.technicalSheetsService.findApprovedRevisions(user.restaurantId);
}
```

- [ ] **Step 4: Rodar os testes**

Run: `npx jest src/technical-sheets && npx tsc --noEmit`
Expected: PASS e tsc limpo.
Run: `npm test`
Expected: todas as suítes verdes.

- [ ] **Step 5: Commit**

```bash
git add src/technical-sheets
git commit -m "feat(technical-sheets): list approved revisions for lot planning"
```

---

### Task 3: Tipos e regras puras de produção

**Files:**
- Create: `src/types/production.ts`
- Create: `src/lib/production.ts`
- Test: `src/lib/production.test.ts`

**Interfaces:**
- Consumes: `Unit`, `LeftoverPolicy` de `@/types/technical-sheet`; `RevisionStatus` também.
- Produces: todos os tipos de `@/types/production` usados pelas Tasks 4–8.
- Produces: `productionStatusLabel`, `productionStatusVariant`, `controlTypeLabel`, `allowedActions`,
  `suggestedLotCode`, `validateNewLot`, `buildCreateInput`, `buildPlanningInput`, `formatAttainment`,
  `formatDeviation`.

- [ ] **Step 1: Escrever os testes que falham**

`src/lib/production.test.ts`:

```ts
import {
  allowedActions, buildCreateInput, buildPlanningInput, formatAttainment,
  formatDeviation, productionStatusLabel, productionStatusVariant,
  suggestedLotCode, validateNewLot,
} from './production';

describe('rótulos e variantes', () => {
  it('traduz os status', () => {
    expect(productionStatusLabel('PLANNED')).toBe('Planejado');
    expect(productionStatusLabel('IN_PROGRESS')).toBe('Em andamento');
    expect(productionStatusLabel('CLOSED')).toBe('Fechado');
    expect(productionStatusLabel('CANCELLED')).toBe('Cancelado');
  });

  it('mapeia variantes de badge', () => {
    expect(productionStatusVariant('PLANNED')).toBe('secondary');
    expect(productionStatusVariant('IN_PROGRESS')).toBe('default');
    expect(productionStatusVariant('CLOSED')).toBe('outline');
    expect(productionStatusVariant('CANCELLED')).toBe('destructive');
  });
});

describe('allowedActions', () => {
  it('oferece ciclo completo em PLANNED para ADMIN', () => {
    expect(allowedActions('PLANNED', 'ADMIN')).toEqual([
      'edit-plan', 'start', 'cancel', 'export',
    ]);
  });

  it('não oferece corrigir nesta fase', () => {
    expect(allowedActions('CLOSED', 'ADMIN')).toEqual(['export']);
  });

  it('mantém COOK somente leitura', () => {
    expect(allowedActions('PLANNED', 'COOK')).toEqual(['export']);
    expect(allowedActions('IN_PROGRESS', 'CASHIER')).toEqual(['export']);
  });
});

describe('suggestedLotCode', () => {
  it('gera LOTE-AAAAMMDD-HHMM no horário local', () => {
    expect(suggestedLotCode(new Date(2026, 11, 12, 14, 5))).toBe(
      'LOTE-20261212-1405',
    );
  });
});

describe('validateNewLot', () => {
  const base = {
    code: 'LOTE-1', sheetRevisionId: 'rev-1', targetMode: 'portions' as const,
    portions: '24', weight: '', notes: '', team: '', shift: '',
  };

  it('exige código, revisão e meta válida', () => {
    expect(
      validateNewLot({
        ...base, code: '  ', sheetRevisionId: '', portions: '0',
      }),
    ).toEqual({
      code: 'Informe o código do lote',
      sheetRevisionId: 'Escolha a revisão aprovada',
      portions: 'Informe as porções (inteiro maior que zero)',
    });
  });

  it('valida o peso quando a meta é por peso', () => {
    expect(
      validateNewLot({ ...base, targetMode: 'weight', weight: '0' }),
    ).toEqual({ weight: 'Informe o peso (maior que zero)' });
  });
});

describe('buildCreateInput', () => {
  const values = {
    code: '  LOTE-1 ', sheetRevisionId: 'rev-1', portions: '24', weight: '3,6',
    notes: '  ', team: 'Equipe A', shift: '',
  };

  it('envia só porções no modo porções', () => {
    expect(buildCreateInput({ ...values, targetMode: 'portions' })).toEqual({
      code: 'LOTE-1', sheetRevisionId: 'rev-1', plannedPortions: 24,
      team: 'Equipe A',
    });
  });

  it('envia só peso no modo por peso', () => {
    expect(buildCreateInput({ ...values, targetMode: 'weight' })).toEqual({
      code: 'LOTE-1', sheetRevisionId: 'rev-1', plannedWeight: 3.6,
      team: 'Equipe A',
    });
  });
});

describe('buildPlanningInput', () => {
  const detail = {
    id: 'o1', code: 'LOTE-1', status: 'PLANNED' as const, version: 3,
    plannedWeight: 3.6, plannedPortions: 24, packagingCost: null,
    otherCosts: null, equipment: null, program: null, gn: null,
    batches: null, shift: null, team: null, startAt: null, notes: null,
  };

  it('inclui a versão e omite campos vazios', () => {
    expect(
      buildPlanningInput(detail, {
        plannedPortions: '30', plannedWeight: '', packagingCost: '1,5',
        otherCosts: '', equipment: '', program: '', gn: '', batches: '',
        shift: 'Noite', team: '', startAt: '', notes: '',
      }),
    ).toEqual({
      version: 3, plannedPortions: 30, packagingCost: 1.5, shift: 'Noite',
    });
  });
});

describe('formatação do resumo', () => {
  it('mostra aderência em porcentagem pt-BR', () => {
    expect(formatAttainment(22 / 24)).toBe('91,7%');
    expect(formatAttainment(null)).toBe('—');
  });

  it('mostra desvio com sinal explícito', () => {
    expect(formatDeviation(-2)).toBe('-2');
    expect(formatDeviation(1)).toBe('+1');
    expect(formatDeviation(0)).toBe('0');
    expect(formatDeviation(null)).toBe('—');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/lib/production.test.ts`
Expected: FAIL — módulo inexistente.

- [ ] **Step 3: Implementar**

`src/types/production.ts` com:

- `ProductionStatus`, `ControlType`, `ProductionRole`, `ProductionAction`.
- `LotSummary` espelhando o backend (campos da seção 3.1 da spec).
- `ProductionOrderSheet`, `ProductionOrderRevision`, `ProductionConsumptionDetail`,
  `ProductionControlDetail`, `ProductionOrderDetail` (arrays `consumptions`/`controls` incluídos),
  `ApprovedRevisionOption`, `ProductionPreview`/`ProductionPreviewInput`,
  `CreateProductionOrderInput`, `UpdateProductionOrderInput`, `NewLotValues`, `PlanningValues`.

`src/lib/production.ts`:

- `productionStatusLabel`, `productionStatusVariant`, `controlTypeLabel` (Temperatura, Tempo, Peso, pH,
  Sensorial, Outro).
- `allowedActions(status, role)` com a matriz: `PLANNED → [edit-plan, start, cancel, export]`;
  `IN_PROGRESS → [cancel, export]`; `CLOSED`/`CANCELLED → [export]`; papéis diferentes de ADMIN/CHEF recebem
  `[export]`. (3B-2 acrescenta `close` em `IN_PROGRESS` e `correct` em `CLOSED` para ADMIN.)
- `suggestedLotCode(now)` com `getFullYear/getMonth/getDate/getHours/getMinutes`.
- `validateNewLot(values)` devolvendo `Partial<Record<'code'|'sheetRevisionId'|'portions'|'weight', string>>`.
- `buildCreateInput(values)` usando `parseDecimal` de `@/lib/number`, omitindo strings vazias e o campo de meta
  que não foi escolhido.
- `buildPlanningInput(detail, values)` com `version: detail.version`; campos numéricos e opcionais vazios são
  omitidos do payload (não limpam o valor existente); `startAt` preenchido vira `dateTimeLocalToIso`.
- `formatAttainment` com `Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 })` e
  `formatDeviation` com sinal explícito.

- [ ] **Step 4: Rodar os testes**

Run: `npx jest src/lib/production.test.ts`
Expected: PASS.
Run: `npx tsc --noEmit`
Expected: limpo.

- [ ] **Step 5: Commit**

```bash
git add src/types/production.ts src/lib/production.ts src/lib/production.test.ts
git commit -m "feat(producao): add production types and pure rules"
```

---

### Task 4: Hooks de produção

**Files:**
- Create: `src/hooks/use-production.ts`
- Test: `src/hooks/use-production.test.tsx`

**Interfaces:**
- Consumes: tipos e `api`/`downloadBlob` existentes.
- Produces: `useProductionOrders(filters)`, `useProductionOrder(id)`, `useApprovedRevisions()`,
  `useCalculateProductionPreview()`, `useCreateProductionOrder()`, `useUpdateProductionOrder()`,
  `useStartProductionOrder()`, `useCancelProductionOrder()`, `useExportProductionOrderCsv()`.

- [ ] **Step 1: Escrever os testes que falham**

`src/hooks/use-production.test.tsx`, no padrão de `use-yields.test.tsx` (wrapper com `QueryClient`,
`jest.mock('@/lib/api')`, `jest.mock('@/lib/download')`). Casos e asserções:

```ts
it('lista lotes com filtros', async () => {
  renderHook(() => useProductionOrders({ status: 'IN_PROGRESS', from: 'a', to: 'b' }), { wrapper });
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/production/orders', {
    params: { status: 'IN_PROGRESS', from: 'a', to: 'b' },
  }));
});

it('carrega o detalhe por id', async () => {
  renderHook(() => useProductionOrder('o1'), { wrapper });
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/production/orders/o1'));
});

it('lista revisões aprovadas', async () => {
  renderHook(() => useApprovedRevisions(), { wrapper });
  await waitFor(() =>
    expect(api.get).toHaveBeenCalledWith('/technical-sheets/revisions/approved'));
});

it('calcula a prévia com a meta', async () => {
  const { result } = renderHook(() => useCalculateProductionPreview(), { wrapper });
  await act(() =>
    result.current.mutateAsync({ revisionId: 'rev-1', plannedPortions: 30 }));
  expect(api.post).toHaveBeenCalledWith('/technical-sheets/calculate', {
    revisionId: 'rev-1', plannedPortions: 30,
  });
});

it('cria, planeja, inicia e cancela', async () => {
  const create = renderHook(() => useCreateProductionOrder(), { wrapper });
  await act(() => create.result.current.mutateAsync({ code: 'L1', sheetRevisionId: 'rev-1' }));
  expect(api.post).toHaveBeenCalledWith('/production/orders', { code: 'L1', sheetRevisionId: 'rev-1' });

  const update = renderHook(() => useUpdateProductionOrder(), { wrapper });
  await act(() => update.result.current.mutateAsync({ id: 'o1', version: 3, plannedPortions: 30 }));
  expect(api.patch).toHaveBeenCalledWith('/production/orders/o1', { version: 3, plannedPortions: 30 });

  const start = renderHook(() => useStartProductionOrder(), { wrapper });
  await act(() => start.result.current.mutateAsync('o1'));
  expect(api.post).toHaveBeenCalledWith('/production/orders/o1/start');

  const cancel = renderHook(() => useCancelProductionOrder(), { wrapper });
  await act(() => cancel.result.current.mutateAsync('o1'));
  expect(api.post).toHaveBeenCalledWith('/production/orders/o1/cancel');
});

it('exporta CSV do lote', async () => {
  const blob = new Blob(['x']);
  (api.get as jest.Mock).mockResolvedValueOnce({ data: blob });
  const { result } = renderHook(() => useExportProductionOrderCsv(), { wrapper });
  await act(() => result.current.mutateAsync({ id: 'o1', code: 'LOTE-1' }));
  expect(api.get).toHaveBeenCalledWith('/production/orders/o1/export', {
    params: { format: 'csv' }, responseType: 'blob',
  });
  expect(downloadBlob).toHaveBeenCalledWith(blob, 'lote-LOTE-1.csv');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/hooks/use-production.test.tsx`
Expected: FAIL — hook inexistente.

- [ ] **Step 3: Implementar**

- `queryKey` de lista `['production', 'orders', params]`; detalhe `['production', 'orders', id]`.
- Revisões aprovadas: `['technical-sheets', 'approved-revisions']`.
- Todas as mutações invalidam `['production']` em `onSuccess`; export não invalida.
- `useUpdateProductionOrder` recebe `({ id, ...input })` e faz `patch` no path do id.
- Export chama `downloadBlob(r.data, `lote-${code}.csv`)`.

- [ ] **Step 4: Rodar os testes**

Run: `npx jest src/hooks/use-production.test.tsx && npx tsc --noEmit`
Expected: PASS e tsc limpo.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-production.ts src/hooks/use-production.test.tsx
git commit -m "feat(producao): add production data hooks"
```

---

### Task 5: Página de lista `/producao`

**Files:**
- Create: `src/app/(admin)/producao/page.tsx`
- Test: `src/app/(admin)/producao/page.test.tsx`

**Interfaces:**
- Consumes: `useProductionOrders`, `useExportProductionOrderCsv`, `productionStatusLabel`,
  `productionStatusVariant`, `dateInputToStartOfDayIso`, `dateInputToEndOfDayIso`, `formatQuantity`,
  `formatDateTime`, `extractApiError`.
- Produces: rota `/producao`; navegação para `/producao/novo` e `/producao/[id]`.

- [ ] **Step 1: Escrever os testes que falham**

`page.test.tsx` mockando `next/navigation`, `@/hooks/use-production` e usando duas ordens de fixtura: uma
`IN_PROGRESS` com planejado `3,6 kg`/24 porções e realizado `3 kg`/22 porções, e uma `CLOSED` com código
`LOTE-2` (o realizado diferente evita texto duplicado nas asserções):

```ts
it('mostra os lotes com status, planejado e realizado', () => {
  render(<ProducaoPage />);
  expect(screen.getByText('LOTE-1')).toBeInTheDocument();
  expect(screen.getByText('Em andamento')).toBeInTheDocument();
  expect(screen.getByText('PROT-001')).toBeInTheDocument();
  expect(screen.getByText('3,6 kg')).toBeInTheDocument();
});

it('abre o detalhe ao clicar em Abrir', async () => {
  const user = userEvent.setup();
  render(<ProducaoPage />);
  await user.click(screen.getByRole('button', { name: 'Abrir LOTE-1' }));
  expect(mockPush).toHaveBeenCalledWith('/producao/o1');
});

it('filtra por status e período no dia local', async () => {
  const user = userEvent.setup();
  render(<ProducaoPage />);
  await user.click(screen.getByRole('combobox', { name: 'Status' }));
  await user.click(await screen.findByRole('option', { name: 'Fechado' }));
  fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-12-01' } });
  expect(useProductionOrders).toHaveBeenLastCalledWith({
    status: 'CLOSED',
    from: dateInputToStartOfDayIso('2026-12-01'),
    to: undefined,
  });
});

it('exporta o CSV da linha', async () => {
  const user = userEvent.setup();
  render(<ProducaoPage />);
  await user.click(screen.getByRole('button', { name: 'CSV LOTE-1' }));
  expect(mockExport).toHaveBeenCalledWith({ id: 'o1', code: 'LOTE-1' });
});

it('mostra estado vazio', () => {
  (useProductionOrders as jest.Mock).mockReturnValue({ data: [], isLoading: false });
  render(<ProducaoPage />);
  expect(screen.getByText('Nenhum lote encontrado')).toBeInTheDocument();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/app/\(admin\)/producao/page.test.tsx`
Expected: FAIL — página inexistente.

- [ ] **Step 3: Implementar**

- `'use client'`, `p-6`, título "Produção" e subtítulo "Lotes e diário de produção".
- Botão "Novo lote" `h-11` → `router.push('/producao/novo')`.
- Filtros: `Select` de status com `aria-label="Status"`; dois `Input type="date"` com labels "De" e "Até";
  `Input` de busca com `aria-label="Buscar por código"` filtrando no cliente.
- `Table` com colunas Código, Ficha, Status, Planejado, Realizado, Criado em, Ações.
  - Planejado: `formatQuantity(order.plannedWeight, order.revision.yieldUnit)` e
    `${order.plannedPortions ?? '—'} porções`.
  - Realizado: idem com `actualWeight`/`actualPortions`.
  - Status: `Badge variant={productionStatusVariant(...)}` com o rótulo.
  - Ações: `Button` "Abrir {code}" e "CSV {code}" (ambos `h-11`), com `aria-label` explícito para os testes.
- `isLoading` → "Carregando..."; erro → `extractApiError`; vazio → "Nenhum lote encontrado".

- [ ] **Step 4: Rodar os testes**

Run: `npx jest src/app/\(admin\)/producao/page.test.tsx && npx tsc --noEmit`
Expected: PASS e tsc limpo.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/page.tsx" "src/app/(admin)/producao/page.test.tsx"
git commit -m "feat(producao): add lot list page"
```

---

### Task 6: Página `/producao/novo`

**Files:**
- Create: `src/app/(admin)/producao/novo/page.tsx`
- Create: `src/app/(admin)/producao/novo/components/new-lot-form.tsx`
- Test: `src/app/(admin)/producao/novo/components/new-lot-form.test.tsx`

**Interfaces:**
- Consumes: `useApprovedRevisions`, `useCalculateProductionPreview`, `useCreateProductionOrder`,
  `validateNewLot`, `buildCreateInput`, `suggestedLotCode`, `parseDecimal`, `extractApiError`.
- Produces: criação que navega para `/producao/{id}`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
const revisions = [{
  id: 'rev-1', revisionNumber: 1, sheetId: 'sheet-1',
  sheet: { id: 'sheet-1', code: 'PROT-001', name: 'Peito de frango' },
  yieldWeight: 3.6, yieldUnit: 'KG', standardPortion: 150, portionUnit: 'G',
  plannedPortions: 24, leftoverPolicy: 'ALL_TO_PORTIONS', approvedAt: '2026-12-12T00:00:00.000Z',
}];

it('valida código e meta antes de criar', async () => {
  const user = userEvent.setup();
  render(<NewLotForm />);
  await user.clear(screen.getByLabelText('Código do lote'));
  await user.click(screen.getByRole('button', { name: 'Criar lote' }));
  expect(await screen.findByText('Informe o código do lote')).toBeInTheDocument();
  expect(screen.getByText('Escolha a revisão aprovada')).toBeInTheDocument();
  expect(mockCreate).not.toHaveBeenCalled();
});

it('calcula a prévia de compra com a meta em porções', async () => {
  mockPreview.mockResolvedValue({
    targetUseful: 4.5, scale: 1.25, purchaseNeeds: [
      { ingredientId: 'ing-1', ingredientName: 'Farinha', quantity: 2.5, unit: 'KG' },
    ], missingPrices: [], costTotal: 10, costComplete: true, costPerPortion: 0.4,
  });
  const user = userEvent.setup();
  render(<NewLotForm />);
  await selectRevision(user);
  await user.clear(screen.getByLabelText('Porções'));
  await user.type(screen.getByLabelText('Porções'), '30');
  await user.click(screen.getByRole('button', { name: 'Calcular necessidade de compra' }));
  expect(mockPreview).toHaveBeenCalledWith({ revisionId: 'rev-1', plannedPortions: 30 });
  expect(await screen.findByText('Farinha')).toBeInTheDocument();
  expect(screen.getByText('2,5 kg')).toBeInTheDocument();
});

it('cria o lote e navega para a bancada', async () => {
  mockCreate.mockResolvedValue({ id: 'o1' });
  const user = userEvent.setup();
  render(<NewLotForm />);
  await selectRevision(user);
  await user.clear(screen.getByLabelText('Porções'));
  await user.type(screen.getByLabelText('Porções'), '30');
  await user.click(screen.getByRole('button', { name: 'Criar lote' }));
  expect(mockCreate).toHaveBeenCalledWith({
    code: expect.stringMatching(/^LOTE-\d{8}-\d{4}$/),
    sheetRevisionId: 'rev-1',
    plannedPortions: 30,
  });
  expect(mockPush).toHaveBeenCalledWith('/producao/o1');
});

it('mostra a mensagem do backend quando a criação falha', async () => {
  mockCreate.mockRejectedValue({
    response: { data: { message: 'Revisão não aprovada' } },
  });
  const user = userEvent.setup();
  render(<NewLotForm />);
  await selectRevision(user);
  await user.type(screen.getByLabelText('Porções'), '30');
  await user.click(screen.getByRole('button', { name: 'Criar lote' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Revisão não aprovada');
});
```

`selectRevision` clica no combobox "Revisão aprovada" e na opção
`PROT-001 · Peito de frango — rev. 1`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/app/\(admin\)/producao/novo`
Expected: FAIL — componente inexistente.

- [ ] **Step 3: Implementar**

- `page.tsx`: `'use client'`, título "Novo lote", link "← Produção" e `<NewLotForm />`.
- `new-lot-form.tsx`:
  - Código pré-preenchido por `suggestedLotCode(new Date())` (label "Código do lote").
  - Select "Revisão aprovada" com opções `${sheet.code} · ${sheet.name} — rev. ${revisionNumber}`.
  - Modo de meta com dois botões/rádio "Porções" e "Peso"; mostra o campo correspondente
    (`aria-label`/label "Porções" e "Peso (kg)" usando `revision.yieldUnit` no rótulo).
  - Quando há revisão selecionada, mostra rendimento e porções da revisão.
  - Botão "Calcular necessidade de compra" (`h-11`) chama a prévia; tabela com insumo, quantidade
    (`formatQuantity`) e aviso "Insumos sem preço: N" quando `missingPrices.length > 0`.
  - Campos opcionais: equipe, turno, observações.
  - "Criar lote" valida com `validateNewLot`, monta com `buildCreateInput`, chama `mutateAsync`, e navega.
  - Erro da API em `<p role="alert">` via `extractApiError`.

- [ ] **Step 4: Rodar os testes**

Run: `npx jest src/app/\(admin\)/producao/novo && npx tsc --noEmit`
Expected: PASS e tsc limpo.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/novo"
git commit -m "feat(producao): add new lot page with purchase preview"
```

---

### Task 7: Bancada `/producao/[id]`

**Files:**
- Create: `src/app/(admin)/producao/[id]/page.tsx`
- Create: `src/app/(admin)/producao/[id]/components/planning-dialog.tsx`
- Test: `src/app/(admin)/producao/[id]/components/planning-dialog.test.tsx`
- Test: `src/app/(admin)/producao/[id]/page.test.tsx`

**Interfaces:**
- Consumes: `useProductionOrder`, `useUpdateProductionOrder`, `useStartProductionOrder`,
  `useCancelProductionOrder`, `useExportProductionOrderCsv`, `useAuth`, `allowedActions`,
  `productionStatusLabel`, `productionStatusVariant`, `formatAttainment`, `formatDeviation`,
  `formatQuantity`, `formatDateTime`, `buildPlanningInput`, `extractApiError`, `ConfirmDialog`.
- Produces: bancada de leitura com planejamento, iniciar, cancelar e export.

- [ ] **Step 1: Escrever os testes que falham**

`planning-dialog.test.tsx`:

```ts
it('em 409 mantém o diálogo aberto e avisa', async () => {
  mockUpdate.mockRejectedValue({
    response: { data: { message: 'Lote alterado por outro usuário' }, status: 409 },
  });
  const onOpenChange = jest.fn();
  const user = userEvent.setup();
  render(<PlanningDialog order={detail} open onOpenChange={onOpenChange} />);
  await user.click(screen.getByRole('button', { name: 'Salvar planejamento' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Lote alterado por outro usuário',
  );
  expect(onOpenChange).not.toHaveBeenCalledWith(false);
});

it('envia a versão corrente e os campos preenchidos', async () => {
  const user = userEvent.setup();
  render(<PlanningDialog order={detail} open onOpenChange={jest.fn()} />);
  await user.clear(screen.getByLabelText('Porções planejadas'));
  await user.type(screen.getByLabelText('Porções planejadas'), '30');
  await user.type(screen.getByLabelText('Custo de embalagem'), '1,5');
  await user.click(screen.getByRole('button', { name: 'Salvar planejamento' }));
  expect(mockUpdate).toHaveBeenCalledWith({
    id: 'o1', version: 3, plannedPortions: 30, packagingCost: 1.5,
  });
});
```

`page.test.tsx` (mock `next/navigation` com `useParams` → `{ id: 'o1' }`, `useAuth` com papel configurável):

```ts
it('mostra resumo, aviso de custo incompleto e ações de PLANNED', () => {
  render(<ProducaoDetalhePage />);
  expect(screen.getByText('LOTE-1')).toBeInTheDocument();
  expect(screen.getByText('91,7%')).toBeInTheDocument();
  expect(screen.getByText('-2')).toBeInTheDocument();
  expect(screen.getByText(/Custo incompleto/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Editar planejamento' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Iniciar' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Cancelar lote' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
});

it('em CLOSED só oferece exportar', () => {
  (useProductionOrder as jest.Mock).mockReturnValue({
    data: { ...detail, status: 'CLOSED' }, isLoading: false,
  });
  render(<ProducaoDetalhePage />);
  expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Iniciar' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Editar planejamento' })).not.toBeInTheDocument();
});

it('COOK não vê ações de escrita', () => {
  (useAuth as jest.Mock).mockReturnValue({ user: { role: 'COOK' } });
  render(<ProducaoDetalhePage />);
  expect(screen.queryByRole('button', { name: 'Iniciar' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeInTheDocument();
});

it('em 409 mostra a mensagem e recarrega o detalhe', async () => {
  mockStart.mockRejectedValue({
    response: { data: { message: 'Lote alterado por outro usuário' }, status: 409 },
  });
  const user = userEvent.setup();
  render(<ProducaoDetalhePage />);
  await user.click(screen.getByRole('button', { name: 'Iniciar' }));
  await user.click(screen.getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Lote alterado por outro usuário');
  expect(mockRefetch).toHaveBeenCalled();
});

it('abre o diálogo de planejamento', async () => {
  const user = userEvent.setup();
  render(<ProducaoDetalhePage />);
  await user.click(screen.getByRole('button', { name: 'Editar planejamento' }));
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/app/\(admin\)/producao/\[id\]`
Expected: FAIL — página/componente inexistentes.

- [ ] **Step 3: Implementar**

- `page.tsx`: `useParams`, `useProductionOrder(id)`, `useAuth()`; `isLoading` e "Lote não encontrado".
  - Cabeçalho: código, ficha/revisão, `Badge` de status, datas, `formatQuantity` de planejado/realizado,
    porções, aderência (`formatAttainment`), desvio (`formatDeviation`), conformes, custo total
    (`formatBRL`), custo por porção, sobra/destino.
  - `!summary.costComplete` → `<p role="status">Custo incompleto — há insumos sem preço.</p>`.
  - Ações filtradas por `allowedActions(order.status, user.role)`: botões `h-11` "Editar planejamento",
    "Iniciar", "Cancelar lote", "Exportar CSV".
  - Iniciar/Cancelar usam `ConfirmDialog`; erro em `<p role="alert">`; em erro com `status === 409`,
    chamar `refetch()` e manter o diálogo aberto. `<PlanningDialog ... onConflict={() => refetch()} />`.
  - Export chama `mutateAsync({ id, code })`.
- `planning-dialog.tsx`: diálogo com os campos já definidos na Task 3 (`PlanningValues`), pré-preenchidos a
  partir da ordem, `inputMode="decimal"` nos numéricos, botão "Salvar planejamento" chamando
  `buildPlanningInput(order, values)` e `useUpdateProductionOrder`. Erro em `<p role="alert">` e o diálogo
  permanece aberto; em erro com `status === 409`, chama `onConflict()` (a página passa `refetch`).

- [ ] **Step 4: Rodar os testes**

Run: `npx jest src/app/\(admin\)/producao/\[id\] && npx tsc --noEmit`
Expected: PASS e tsc limpo.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/[id]"
git commit -m "feat(producao): add production bench page"
```

---

### Task 8: Card "Produção" em `/modulos`

**Files:**
- Modify: `src/app/modulos/page.tsx`
- Test: `src/app/modulos/page.test.tsx`

**Interfaces:**
- Consumes: `MODULE_CONFIG` existente.
- Produces: card `{ title: 'Produção', subtitle: 'Lotes e diário', icon: '🍲', href: '/producao' }`.

- [ ] **Step 1: Escrever os testes que falham**

Adicionar ao `page.test.tsx` (importar `cleanup` de `@testing-library/react`):

```ts
it('mostra o card Produção para ADMIN e navega para /producao', () => {
  renderWithRole('ADMIN');
  expect(screen.getByText('Produção')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Produção'));
  expect(mockPush).toHaveBeenCalledWith('/producao');
});

it('mostra o card Produção para CHEF', () => {
  renderWithRole('CHEF');
  expect(screen.getByText('Produção')).toBeInTheDocument();
});

it('não mostra Produção para COOK nem CASHIER', () => {
  renderWithRole('COOK');
  expect(screen.queryByText('Produção')).not.toBeInTheDocument();
  cleanup();
  renderWithRole('CASHIER');
  expect(screen.queryByText('Produção')).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/app/modulos/page.test.tsx`
Expected: FAIL — card ausente.

- [ ] **Step 3: Implementar**

Adicionar o card ao final de `MODULE_CONFIG.ADMIN` e `MODULE_CONFIG.CHEF`.

- [ ] **Step 4: Rodar a suíte completa e o build**

Run: `npm test && npm run build`
Expected: todas as suítes verdes; build limpo (inclui typecheck e lint do Next).

- [ ] **Step 5: Commit**

```bash
git add src/app/modulos/page.tsx src/app/modulos/page.test.tsx
git commit -m "feat(modulos): add producao card for admin and chef"
```

---

## Self-Review

- **Cobertura da spec:** lista (T5), criação e prévia (T1, T6), bancada de leitura/planejamento/ciclo/export
  (T7), card (T8), tipos/hooks/lib (T3, T4), backend mínimo (T1, T2). Consumo/controles/fechamento/correção
  ficam para o plano 3B-2, como decidido.
- **Dependências:** T4 depende dos tipos de T3; T5–T7 dependem de T3/T4; T6 depende de T1/T2; T7 depende de T3
  e T4. Nenhuma task usa interface que outra não produza.
- **Review Focus:** cada linha tem teste na task dona do código (meta → T1; fuso → T5; idempotência → T6;
  409 → T7; ações → T3/T7; custo incompleto → T7).
- **Fora de escopo confirmado:** sem consumo/controles/fechamento/correção, sem desvios, sem seed, sem
  movimentação de estoque.
