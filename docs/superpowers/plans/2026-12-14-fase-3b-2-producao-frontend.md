# Produção 3B-2 (operação da bancada) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Completar a bancada `/producao/[id]` com consumo, controles do diário, fechamento e correção auditada, sobre os endpoints já entregues pela fase 3A.

**Architecture:** Só frontend (`gercoz-frontend`). A bancada continua uma página única com seções empilhadas; cada seção nova é um componente próprio montado na página. Regras puras e payloads ficam em `src/lib/production.ts`; as mutações em `src/hooks/use-production.ts`; os componentes recebem o `ProductionOrderDetail` e invalidam `['production']` via hooks. Nenhum total é recalculado no cliente.

**Tech Stack:** Next.js (App Router), React, TypeScript, TanStack Query, Jest + Testing Library, componentes shadcn/base-ui do repo.

**Spec:** `gercoz-backend/docs/superpowers/specs/2026-12-12-fase-3b-producao-frontend-design.md` §5 e §7; autoridade maior em `gercoz-backend/docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` ("Frontend", "Produção", "Regras e casos de borda", "Testes").

## Global Constraints

- Lote `CLOSED` não aceita `PATCH`; a UI não mostra "editar planejamento" fora de `PLANNED`.
- Ações por estado: iniciar só `PLANNED`; cancelar em `PLANNED`/`IN_PROGRESS`; fechar só `IN_PROGRESS`; corrigir só `CLOSED` e somente ADMIN. Se o servidor recusar, exibir a mensagem dele.
- Consumo não move estoque e a tela não promete isso.
- Preço ausente nunca aparece como zero; custo incompleto é visível.
- Datas: `measuredAt` é instante exato (`datetime-local` → ISO); exibição em pt-BR.
- Alvos de toque ≥ 44 px (`h-11`), `inputMode="decimal"` nos numéricos, nada dependente de hover, responsivo para tablet.
- Nenhuma dependência de runtime nova; `package.json` e `package-lock.json` intocados.
- Toda mensagem de erro vem do backend via `extractApiError`, em pt-BR.
- Testes focados usam `--runTestsByPath` porque `(admin)` no caminho é interpretado como regex pelo Jest.
- Gates do frontend: `npm test` e `npm run build` verdes ao fim de cada task.

## Decisões do plano

- **Rejeitadas sem porções reais:** a UI bloqueia "porções rejeitadas > 0" quando `actualPortions` está vazio, com "Informe as porções reais para registrar rejeitadas". O backend aceitaria, mas sem porções reais o número não tem denominador. Custo se errado: o usuário precisa informar porções reais para registrar rejeitadas.
- **Limpar origem/observação no consumo:** `buildConsumptionUpdateInput` envia `sourceLot` e `notes` sempre (string vazia quando apagados), porque o `PATCH` do backend só altera campos presentes. Custo se errado: campos opcionais não podem ser apagados pela UI.
- **Controle sem unidade implícita:** o formulário exige unidade textual (ex.: `°C`, `min`, `kg`, `pH`); não inventa unidade a partir do tipo. Custo se errado: um toque a mais por controle.

## Review Focus

1. Consumo em unidade incompatível (massa↔volume, `UN` vs `G`): o backend responde 400 e a UI deve mostrar a mensagem no formulário, preservando o que foi digitado. Teste na Task 3.
2. Fechamento só com peso e rejeitadas preenchidas: sem porções reais o número de rejeitadas não tem base; a UI bloqueia e pede as porções reais. Teste na Task 5.
3. Controle com apenas um limite (`limitMin` sem `limitMax`, ou o inverso) e valores negativos (temperatura): `isOutOfLimits` compara só o lado presente e aceita negativos. Testes nas Tasks 1 e 4.
4. 409 por versão obsoleta ao fechar/corrigir: a mensagem do backend aparece, o detalhe recarrega e o diálogo continua aberto sem perder os valores digitados. Testes nas Tasks 5 e 6.
5. Edição de consumo apagando origem/observação: salvar deve limpar os campos (envia string vazia), não manter o valor antigo silenciosamente. Teste na Task 3.

---

## File Structure

- `src/types/production.ts` — tipos de payload e de formulário das operações; amplia `ProductionAction`.
- `src/lib/production.ts` — matriz de ações, rótulos, `isOutOfLimits`, validações e montagem de payloads.
- `src/lib/production.test.ts` — testes puros das regras acima.
- `src/hooks/use-production.ts` — mutações de consumo, controle, fechamento e correção.
- `src/hooks/use-production.test.tsx` — testes das mutações.
- `src/app/(admin)/producao/[id]/components/consumption-section.tsx` — lista + formulário + edição/remoção de consumo.
- `src/app/(admin)/producao/[id]/components/controls-section.tsx` — lista cronológica + formulário de controle.
- `src/app/(admin)/producao/[id]/components/close-dialog.tsx` — diálogo de fechamento com confirmação.
- `src/app/(admin)/producao/[id]/components/correct-dialog.tsx` — diálogo de correção auditada (ADMIN).
- `src/app/(admin)/producao/[id]/page.tsx` — integra seções e ações de `close`/`correct`.
- Testes ao lado de cada componente; a página testa a matriz de ações e a montagem das seções.

---

### Task 1: Tipos e regras puras de operação

**Files:**
- Modify: `src/types/production.ts`
- Modify: `src/lib/production.ts`
- Test: `src/lib/production.test.ts`

**Interfaces:**
- Consumes: `Unit`, `LeftoverPolicy`, `ControlType` já existentes.
- Produces:
  - `ProductionAction = 'edit-plan' | 'start' | 'cancel' | 'export' | 'close' | 'correct'`
  - `ConsumptionInput`, `ConsumptionUpdateInput`, `ControlInput`, `CloseProductionOrderInput`, `CorrectProductionOrderInput`
  - `ConsumptionValues`, `ControlValues`, `CloseValues`, `CorrectValues`
  - `allowedActions(status, role)` passa a devolver `close` em `IN_PROGRESS` e `correct` em `CLOSED` para ADMIN.
  - `leftoverPolicyLabel(policy): string`
  - `isOutOfLimits(control: Pick<ProductionControlDetail, 'value' | 'limitMin' | 'limitMax'>): boolean`
  - `validateConsumption(values): { ingredientId?: string; quantity?: string }`
  - `buildConsumptionInput(values): ConsumptionInput`
  - `buildConsumptionUpdateInput(values): ConsumptionUpdateInput`
  - `validateControl(values): Partial<Record<'type' | 'measuredAt' | 'value' | 'unit' | 'limitMax', string>>`
  - `buildControlInput(values): ControlInput`
  - `CloseErrors = Partial<Record<'general' | 'actualWeight' | 'actualPortions' | 'rejectedPortions' | 'leftoverWeight' | 'packagingCost' | 'otherCosts', string>>`
  - `validateClose(values): CloseErrors`
  - `buildCloseInput(values): CloseProductionOrderInput`
  - `validateCorrect(values): CloseErrors & { batches?: string }`
  - `buildCorrectInput(order: Pick<ProductionOrderDetail, 'version'>, values: CorrectValues): CorrectProductionOrderInput`

- [ ] **Step 1: Write the failing tests**

Antes de anexar os blocos abaixo, remova o teste existente `não oferece corrigir nesta fase` de `src/lib/production.test.ts` (ele afirma `allowedActions('CLOSED', 'ADMIN') === ['export']`, o comportamento que esta task substitui). Mantenha os demais testes do `describe('allowedActions')` (`PLANNED` e `COOK`/`CASHIER`).

Append to `src/lib/production.test.ts` and extend the import list at the top:

```ts
import {
  allowedActions, buildCloseInput, buildConsumptionInput,
  buildConsumptionUpdateInput, buildControlInput, buildCorrectInput,
  formatAttainment, formatDeviation, isOutOfLimits, leftoverPolicyLabel,
  productionStatusLabel, productionStatusVariant, suggestedLotCode,
  validateClose, validateConsumption, validateControl, validateCorrect,
} from './production';

describe('allowedActions (operação)', () => {
  it('oferece fechar em IN_PROGRESS', () => {
    expect(allowedActions('IN_PROGRESS', 'ADMIN')).toEqual([
      'close', 'cancel', 'export',
    ]);
    expect(allowedActions('IN_PROGRESS', 'CHEF')).toEqual([
      'close', 'cancel', 'export',
    ]);
  });

  it('oferece corrigir em CLOSED somente para ADMIN', () => {
    expect(allowedActions('CLOSED', 'ADMIN')).toEqual(['export', 'correct']);
    expect(allowedActions('CLOSED', 'CHEF')).toEqual(['export']);
  });

  it('mantém cancelado apenas com exportação', () => {
    expect(allowedActions('CANCELLED', 'ADMIN')).toEqual(['export']);
  });
});

describe('leftoverPolicyLabel', () => {
  it('traduz a política de sobra', () => {
    expect(leftoverPolicyLabel('ALL_TO_PORTIONS')).toBe('Tudo em porções');
    expect(leftoverPolicyLabel('LEFTOVER_SEPARATE')).toBe('Sobra separada');
    expect(leftoverPolicyLabel('DISCOUNT_FROM_COST')).toBe('Descontar do custo');
  });
});

describe('isOutOfLimits', () => {
  it('compara só o limite presente e aceita o valor no limite', () => {
    expect(isOutOfLimits({ value: 9, limitMin: 2, limitMax: 8 })).toBe(true);
    expect(isOutOfLimits({ value: 1, limitMin: 2, limitMax: 8 })).toBe(true);
    expect(isOutOfLimits({ value: 2, limitMin: 2, limitMax: 8 })).toBe(false);
    expect(isOutOfLimits({ value: 8, limitMin: 2, limitMax: 8 })).toBe(false);
    expect(isOutOfLimits({ value: 5, limitMin: 2, limitMax: null })).toBe(false);
    expect(isOutOfLimits({ value: -18, limitMin: null, limitMax: -10 })).toBe(true);
  });
});

describe('consumo', () => {
  const values = {
    ingredientId: 'ing-1', quantity: '1,5', unit: 'KG' as const,
    sourceLot: '', notes: '',
  };

  it('exige insumo e quantidade positiva', () => {
    expect(
      validateConsumption({ ...values, ingredientId: '', quantity: '0' }),
    ).toEqual({
      ingredientId: 'Escolha o insumo',
      quantity: 'Informe a quantidade (maior que zero)',
    });
  });

  it('converte vírgula e omite opcionais vazios', () => {
    expect(
      buildConsumptionInput({ ...values, sourceLot: ' L1 ', notes: ' ' }),
    ).toEqual({
      ingredientId: 'ing-1', quantity: 1.5, unit: 'KG', sourceLot: 'L1',
    });
  });

  it('envia os campos editáveis e limpa os apagados', () => {
    expect(
      buildConsumptionUpdateInput({
        ...values, quantity: '2', sourceLot: '', notes: '',
      }),
    ).toEqual({ quantity: 2, unit: 'KG', sourceLot: '', notes: '' });
  });
});

describe('controle', () => {
  const values = {
    type: 'TEMPERATURE' as const, measuredAt: '2026-12-14T10:30', value: '4',
    unit: '°C', limitMin: '2', limitMax: '8', popRef: '', operator: '',
    action: '', notes: '',
  };

  it('exige data, valor e unidade', () => {
    expect(
      validateControl({ ...values, measuredAt: '', value: '', unit: '' }),
    ).toEqual({
      measuredAt: 'Informe a data e hora',
      value: 'Informe o valor',
      unit: 'Informe a unidade',
    });
  });

  it('bloqueia mínimo maior que o máximo', () => {
    expect(validateControl({ ...values, limitMin: '9', limitMax: '8' })).toEqual({
      limitMax: 'Limite mínimo não pode exceder o máximo',
    });
  });

  it('converte data local em ISO e omite opcionais vazios', () => {
    expect(buildControlInput(values)).toEqual({
      type: 'TEMPERATURE',
      measuredAt: new Date('2026-12-14T10:30').toISOString(),
      value: 4, unit: '°C', limitMin: 2, limitMax: 8,
    });
  });

  it('inclui referência, operador, ação e observação preenchidos', () => {
    expect(
      buildControlInput({
        ...values, popRef: ' POP-1 ', operator: 'Ana',
        action: 'Resfriar', notes: ' ok ',
      }),
    ).toMatchObject({
      popRef: 'POP-1', operator: 'Ana', action: 'Resfriar', notes: 'ok',
    });
  });
});

describe('fechamento', () => {
  const values = {
    actualWeight: '3', actualPortions: '22', rejectedPortions: '1',
    leftoverWeight: '0,2', leftoverDestination: 'Equipe',
    packagingCost: '1,5', otherCosts: '', notes: '',
  };

  it('exige peso ou porções reais', () => {
    expect(
      validateClose({ ...values, actualWeight: '', actualPortions: '' }).general,
    ).toBe('Informe o peso ou as porções reais');
  });

  it('bloqueia rejeitadas acima das reais', () => {
    expect(
      validateClose({ ...values, rejectedPortions: '23' }).rejectedPortions,
    ).toBe('Porções rejeitadas não podem exceder as realizadas');
  });

  it('exige porções reais antes de registrar rejeitadas', () => {
    expect(
      validateClose({
        ...values, actualPortions: '', rejectedPortions: '1',
      }).rejectedPortions,
    ).toBe('Informe as porções reais para registrar rejeitadas');
  });

  it('recusa quantidades e custos negativos', () => {
    expect(
      validateClose({
        ...values, actualWeight: '-1', leftoverWeight: '-1',
        packagingCost: '-1',
      }),
    ).toEqual({
      actualWeight: 'Peso real deve ser maior que zero',
      leftoverWeight: 'Sobra deve ser maior ou igual a zero',
      packagingCost: 'Valor deve ser maior ou igual a zero',
    });
  });

  it('converte números e envia só campos preenchidos', () => {
    expect(buildCloseInput({ ...values, otherCosts: '', notes: ' ' })).toEqual({
      actualWeight: 3, actualPortions: 22, rejectedPortions: 1,
      leftoverWeight: 0.2, leftoverDestination: 'Equipe', packagingCost: 1.5,
    });
  });
});

describe('correção auditada', () => {
  const values = {
    actualWeight: '3', actualPortions: '22', rejectedPortions: '0',
    leftoverWeight: '', leftoverDestination: '', packagingCost: '',
    otherCosts: '', notes: '', equipment: '', program: '', gn: '',
    batches: '', shift: '', team: '',
  };

  it('reaproveita as regras do fechamento e valida bateladas', () => {
    expect(
      validateCorrect({
        ...values, actualWeight: '', actualPortions: '', batches: '0',
      }),
    ).toEqual({
      general: 'Informe o peso ou as porções reais',
      batches: 'Bateladas devem ser um inteiro maior que zero',
    });
  });

  it('inclui a versão e os campos de produção preenchidos', () => {
    expect(
      buildCorrectInput({ version: 4 }, {
        ...values, actualWeight: '3,2', equipment: 'Forno 1', program: 'P1',
        gn: 'GN1', batches: '2', shift: 'Noite', team: 'Equipe A',
      }),
    ).toMatchObject({
      version: 4, actualWeight: 3.2, equipment: 'Forno 1', program: 'P1',
      gn: 'GN1', batches: 2, shift: 'Noite', team: 'Equipe A',
    });
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx jest --runTestsByPath src/lib/production.test.ts`
Expected: FAIL — the new functions are not exported.

- [ ] **Step 3: Extend `src/types/production.ts`**

Change `ProductionAction` to include `'close' | 'correct'`. Append:

```ts
export interface ConsumptionInput {
  ingredientId: string;
  quantity: number;
  unit: Unit;
  sourceLot?: string;
  notes?: string;
}

export interface ConsumptionUpdateInput {
  quantity?: number;
  unit?: Unit;
  sourceLot?: string;
  notes?: string;
}

export interface ControlInput {
  type: ControlType;
  measuredAt: string; // ISO
  value: number;
  unit: string;
  limitMin?: number;
  limitMax?: number;
  popRef?: string;
  operator?: string;
  action?: string;
  notes?: string;
}

export interface CloseProductionOrderInput {
  actualWeight?: number;
  actualPortions?: number;
  rejectedPortions?: number;
  leftoverWeight?: number;
  leftoverDestination?: string;
  packagingCost?: number;
  otherCosts?: number;
  notes?: string;
}

export interface CorrectProductionOrderInput extends CloseProductionOrderInput {
  version: number;
  equipment?: string;
  program?: string;
  gn?: string;
  batches?: number;
  shift?: string;
  team?: string;
}

export interface ConsumptionValues {
  ingredientId: string;
  quantity: string;
  unit: Unit;
  sourceLot: string;
  notes: string;
}

export interface ControlValues {
  type: ControlType;
  measuredAt: string; // datetime-local
  value: string;
  unit: string;
  limitMin: string;
  limitMax: string;
  popRef: string;
  operator: string;
  action: string;
  notes: string;
}

export interface CloseValues {
  actualWeight: string;
  actualPortions: string;
  rejectedPortions: string;
  leftoverWeight: string;
  leftoverDestination: string;
  packagingCost: string;
  otherCosts: string;
  notes: string;
}

export interface CorrectValues extends CloseValues {
  equipment: string;
  program: string;
  gn: string;
  batches: string;
  shift: string;
  team: string;
}
```

- [ ] **Step 4: Implement the rules in `src/lib/production.ts`**

Add `LeftoverPolicy` and `ProductionControlDetail` to the type imports, then:

```ts
export const leftoverPolicyLabel = (policy: LeftoverPolicy): string => {
  switch (policy) {
    case 'ALL_TO_PORTIONS': return 'Tudo em porções';
    case 'LEFTOVER_SEPARATE': return 'Sobra separada';
    case 'DISCOUNT_FROM_COST': return 'Descontar do custo';
  }
};

export const isOutOfLimits = (
  control: Pick<ProductionControlDetail, 'value' | 'limitMin' | 'limitMax'>,
): boolean =>
  (control.limitMin !== null && control.value < control.limitMin) ||
  (control.limitMax !== null && control.value > control.limitMax);
```

In `allowedActions`, replace the `IN_PROGRESS`, `CLOSED` and `CANCELLED` branches:

```ts
case 'IN_PROGRESS':
  return ['close', 'cancel', 'export'];
case 'CLOSED':
  return role === 'ADMIN' ? ['export', 'correct'] : ['export'];
case 'CANCELLED':
  return ['export'];
```

Add the validators/builders (use the exact error strings in the tests). Key points:
`validateConsumption` — ingredient required, `parseDecimal(quantity)` must be > 0.
`buildConsumptionInput` — parse quantity; include `sourceLot`/`notes` only when trimmed non-empty.
`buildConsumptionUpdateInput` — always include `quantity`, `unit`, `sourceLot` (trimmed, possibly `''`) and `notes` (trimmed, possibly `''`).
`validateControl` — `measuredAt` non-empty; `value` parseable (negatives allowed); `unit` trimmed non-empty; if both limits parse and `min > max`, set `limitMax`.
`buildControlInput` — `measuredAt: dateTimeLocalToIso(values.measuredAt.trim())`; include numeric limits and trimmed optional strings only when non-empty.
`validateClose` — `CloseErrors`; use an internal `parseInteger` (non-empty + `Number.isInteger`) for portions/batches. Set `general` when both `actualWeight` and `actualPortions` are empty; weight must be > 0; portions integer ≥ 0; rejected integer ≥ 0, and if `actualPortions` is empty when rejected > 0 set the "Informe as porções reais…" error, otherwise if rejected > actualPortions set the "não podem exceder" error; leftover/costs ≥ 0.
`buildCloseInput` — include only numeric fields that parse and trimmed `leftoverDestination`/`notes`.
`validateCorrect` — `{ ...validateClose(values) }`, then if `batches` non-empty and not a positive integer set `batches: 'Bateladas devem ser um inteiro maior que zero'`.
`buildCorrectInput` — `{ version: order.version, ...buildCloseInput(values) }` plus trimmed `equipment`, `program`, `gn`, `shift`, `team` and integer `batches` when present.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx jest --runTestsByPath src/lib/production.test.ts`
Expected: PASS, all suites green.

- [ ] **Step 6: Commit**

```bash
git add src/types/production.ts src/lib/production.ts src/lib/production.test.ts
git commit -m "feat(producao): add bench operation rules and payloads"
```

---

### Task 2: Hooks de operação

**Files:**
- Modify: `src/hooks/use-production.ts`
- Test: `src/hooks/use-production.test.tsx`

**Interfaces:**
- Consumes: `ConsumptionInput`, `ConsumptionUpdateInput`, `ControlInput`, `CloseProductionOrderInput`, `CorrectProductionOrderInput` from Task 1.
- Produces:
  - `useAddConsumption()` → `POST /production/orders/:id/consumptions`
  - `useUpdateConsumption()` → `PATCH /production/orders/:id/consumptions/:consumptionId`
  - `useRemoveConsumption()` → `DELETE /production/orders/:id/consumptions/:consumptionId`
  - `useAddControl()` → `POST /production/orders/:id/controls`
  - `useCloseProductionOrder()` → `POST /production/orders/:id/close`
  - `useCorrectProductionOrder()` → `POST /production/orders/:id/correct`
  - All invalidate `['production']` on success.

- [ ] **Step 1: Write the failing tests**

In `src/hooks/use-production.test.tsx`, add the new hooks to the import and `delete: jest.fn()` to the `api` mock. Append:

```ts
it('registra, edita e remove consumo', async () => {
  (api.post as jest.Mock).mockResolvedValue({ data: {} });
  (api.patch as jest.Mock).mockResolvedValue({ data: {} });
  (api.delete as jest.Mock).mockResolvedValue({ data: {} });

  const add = renderHook(() => useAddConsumption(), { wrapper });
  await act(() =>
    add.result.current.mutateAsync({
      id: 'o1', ingredientId: 'ing-1', quantity: 1.5, unit: 'KG',
    }),
  );
  expect(api.post).toHaveBeenCalledWith('/production/orders/o1/consumptions', {
    ingredientId: 'ing-1', quantity: 1.5, unit: 'KG',
  });

  const update = renderHook(() => useUpdateConsumption(), { wrapper });
  await act(() =>
    update.result.current.mutateAsync({
      id: 'o1', consumptionId: 'c1', quantity: 2, unit: 'KG',
    }),
  );
  expect(api.patch).toHaveBeenCalledWith(
    '/production/orders/o1/consumptions/c1',
    { quantity: 2, unit: 'KG' },
  );

  const remove = renderHook(() => useRemoveConsumption(), { wrapper });
  await act(() =>
    remove.result.current.mutateAsync({ id: 'o1', consumptionId: 'c1' }),
  );
  expect(api.delete).toHaveBeenCalledWith(
    '/production/orders/o1/consumptions/c1',
  );
});

it('registra controle, fecha e corrige', async () => {
  (api.post as jest.Mock).mockResolvedValue({ data: {} });

  const addControl = renderHook(() => useAddControl(), { wrapper });
  await act(() =>
    addControl.result.current.mutateAsync({
      id: 'o1', type: 'TEMPERATURE',
      measuredAt: '2026-12-14T10:30:00.000Z', value: 4, unit: '°C',
    }),
  );
  expect(api.post).toHaveBeenCalledWith('/production/orders/o1/controls', {
    type: 'TEMPERATURE', measuredAt: '2026-12-14T10:30:00.000Z',
    value: 4, unit: '°C',
  });

  const close = renderHook(() => useCloseProductionOrder(), { wrapper });
  await act(() => close.result.current.mutateAsync({ id: 'o1', actualWeight: 3 }));
  expect(api.post).toHaveBeenCalledWith('/production/orders/o1/close', {
    actualWeight: 3,
  });

  const correct = renderHook(() => useCorrectProductionOrder(), { wrapper });
  await act(() =>
    correct.result.current.mutateAsync({
      id: 'o1', version: 4, actualWeight: 3.2,
    }),
  );
  expect(api.post).toHaveBeenCalledWith('/production/orders/o1/correct', {
    version: 4, actualWeight: 3.2,
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx jest --runTestsByPath src/hooks/use-production.test.tsx`
Expected: FAIL — the hooks are not exported.

- [ ] **Step 3: Implement the six mutations**

In `src/hooks/use-production.ts`, import the new payload types and add each mutation in the existing pattern (`useMutation` + `invalidateProduction(qc)` on success). The mutation variable always includes `id`, destructured out before the body:

```ts
export const useAddConsumption = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: ConsumptionInput & { id: string }) =>
      api.post(`/production/orders/${id}/consumptions`, input).then((r) => r.data),
    onSuccess: () => invalidateProduction(qc),
  });
};
```

Use the same shape for `useAddControl` (`/controls`), `useCloseProductionOrder` (`/close`, `CloseProductionOrderInput`) and `useCorrectProductionOrder` (`/correct`, `CorrectProductionOrderInput`). For `useUpdateConsumption`, the variable is `ConsumptionUpdateInput & { id: string; consumptionId: string }` and the URL is `/production/orders/${id}/consumptions/${consumptionId}`. For `useRemoveConsumption`, `mutationFn: ({ id, consumptionId }: { id: string; consumptionId: string }) => api.delete(...)`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx jest --runTestsByPath src/hooks/use-production.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-production.ts src/hooks/use-production.test.tsx
git commit -m "feat(producao): add bench operation hooks"
```

---

### Task 3: Seção de consumo

**Files:**
- Create: `src/app/(admin)/producao/[id]/components/consumption-section.tsx`
- Test: `src/app/(admin)/producao/[id]/components/consumption-section.test.tsx`

**Interfaces:**
- Consumes: `ProductionOrderDetail`, `ConsumptionValues`; `useAddConsumption`, `useUpdateConsumption`, `useRemoveConsumption`; `IngredientSelect`; `buildConsumptionInput`, `buildConsumptionUpdateInput`, `validateConsumption`; `extractApiError`, `isConflictError`; `formatBRL`, `formatQuantity`, `formatDate`.
- Produces: default export `ConsumptionSection({ order, onConflict }: { order: ProductionOrderDetail; onConflict?: () => void })`.
  - Lista sempre visível; formulário de inclusão, botões de editar/remover e diálogos só quando `order.status === 'IN_PROGRESS'`.
  - Botões de linha com nome acessível `Editar <ingrediente>` e `Remover <ingrediente>`.
  - Texto `Preço ausente` quando `priceMissing`; nunca exibe preço ausente como `0`.
  - Erros 400 do backend no formulário; 409 chama `onConflict`.

- [ ] **Step 1: Write the failing test**

Create `consumption-section.test.tsx`:

```tsx
import userEvent from '@testing-library/user-event';
import { render, screen, within } from '@testing-library/react';
import ConsumptionSection from './consumption-section';
import {
  useAddConsumption, useUpdateConsumption, useRemoveConsumption,
} from '@/hooks/use-production';
import { useIngredients } from '@/hooks/use-ingredients';
import type { ProductionOrderDetail } from '@/types/production';

jest.mock('@/hooks/use-production', () => ({
  useAddConsumption: jest.fn(),
  useUpdateConsumption: jest.fn(),
  useRemoveConsumption: jest.fn(),
}));
jest.mock('@/hooks/use-ingredients', () => ({ useIngredients: jest.fn() }));

const mockAdd = jest.fn();
const mockUpdate = jest.fn();
const mockRemove = jest.fn();

const baseOrder: ProductionOrderDetail = {
  id: 'o1', restaurantId: 'r1', code: 'LOTE-1', status: 'IN_PROGRESS',
  sheetRevisionId: 'rev-1', plannedWeight: 3.6, plannedPortions: 24,
  actualWeight: null, actualPortions: null, rejectedPortions: null,
  leftoverWeight: null, leftoverDestination: null, packagingCost: null,
  otherCosts: null, equipment: null, program: null, gn: null, batches: null,
  shift: null, team: null, startAt: null, endAt: null, notes: null, version: 2,
  createdBy: 'u1', closedBy: null, closedAt: null,
  createdAt: '2026-12-09T08:00:00.000Z', updatedAt: '2026-12-09T08:00:00.000Z',
  sheet: { id: 'sh1', code: 'PROT-001', name: 'Peito de frango desfiado' },
  revision: {
    id: 'rev-1', revisionNumber: 1, status: 'APPROVED', yieldWeight: 3.6,
    yieldUnit: 'KG', standardPortion: 150, portionUnit: 'G',
    plannedPortions: 24, leftoverPolicy: 'ALL_TO_PORTIONS',
    approvedAt: '2026-12-01T00:00:00.000Z',
  },
  consumptions: [{
    id: 'c1', ingredientId: 'ing-1', ingredientName: 'Peito de frango',
    ingredientUnit: 'KG', sourceLot: 'L1', quantity: 1.5, unit: 'KG',
    quantityInIngredientUnit: 1.5, unitPrice: 20,
    priceValidFrom: '2026-12-01T00:00:00.000Z', priceMissing: false,
    lineCost: 30, notes: 'Resfriado',
  }],
  controls: [],
  summary: {
    plannedWeight: 3.6, plannedPortions: 24, actualWeight: null,
    actualPortions: null, rejectedPortions: null, conformingPortions: null,
    adherence: null, deviationPortions: null, leftoverWeight: null,
    leftoverValue: 0, costTotal: 30, costComplete: true, missingPrices: [],
    costPerPortion: null,
  },
};

beforeEach(() => {
  jest.clearAllMocks();
  (useIngredients as jest.Mock).mockReturnValue({
    data: [{ id: 'ing-1', name: 'Peito de frango', unit: 'KG' }],
  });
  (useAddConsumption as jest.Mock).mockReturnValue({
    mutateAsync: mockAdd, isPending: false,
  });
  (useUpdateConsumption as jest.Mock).mockReturnValue({
    mutateAsync: mockUpdate, isPending: false,
  });
  (useRemoveConsumption as jest.Mock).mockReturnValue({
    mutateAsync: mockRemove, isPending: false,
  });
});

describe('ConsumptionSection', () => {
  it('lista consumo com preço snapshot, custo e preço ausente', () => {
    const order = {
      ...baseOrder,
      consumptions: [
        ...baseOrder.consumptions,
        {
          ...baseOrder.consumptions[0], id: 'c2', ingredientId: 'ing-2',
          ingredientName: 'Farinha', unitPrice: null, priceValidFrom: null,
          priceMissing: true, lineCost: null,
        },
      ],
    };
    render(<ConsumptionSection order={order} />);
    expect(screen.getByText('Peito de frango')).toBeInTheDocument();
    expect(screen.getByText('R$ 30,00')).toBeInTheDocument();
    expect(screen.getByText('Preço ausente')).toBeInTheDocument();
  });

  it('registra consumo convertendo vírgula e omitindo opcionais vazios', async () => {
    const user = userEvent.setup();
    render(<ConsumptionSection order={baseOrder} />);
    await user.click(screen.getByRole('combobox', { name: 'Insumo consumido' }));
    await user.click(await screen.findByRole('option', { name: 'Peito de frango' }));
    await user.type(screen.getByLabelText('Quantidade'), '1,5');
    await user.type(screen.getByLabelText('Lote de origem'), 'L1');
    await user.click(screen.getByRole('button', { name: 'Registrar consumo' }));
    expect(mockAdd).toHaveBeenCalledWith({
      id: 'o1', ingredientId: 'ing-1', quantity: 1.5, unit: 'G',
      sourceLot: 'L1',
    });
  });

  it('mostra o 400 de conversão do backend e preserva os valores', async () => {
    mockAdd.mockRejectedValue({
      response: {
        data: { message: 'Conversão de massa para volume não suportada' },
        status: 400,
      },
    });
    const user = userEvent.setup();
    render(<ConsumptionSection order={baseOrder} />);
    await user.click(screen.getByRole('combobox', { name: 'Insumo consumido' }));
    await user.click(await screen.findByRole('option', { name: 'Peito de frango' }));
    await user.type(screen.getByLabelText('Quantidade'), '0,5');
    await user.click(screen.getByRole('button', { name: 'Registrar consumo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Conversão de massa para volume não suportada',
    );
    expect(screen.getByLabelText('Quantidade')).toHaveValue('0,5');
  });

  it('edita consumo e limpa a origem apagada', async () => {
    const user = userEvent.setup();
    render(<ConsumptionSection order={baseOrder} />);
    await user.click(
      screen.getByRole('button', { name: 'Editar Peito de frango' }),
    );
    const dialog = screen.getByRole('dialog');
    await user.clear(within(dialog).getByLabelText('Quantidade'));
    await user.type(within(dialog).getByLabelText('Quantidade'), '2');
    await user.clear(within(dialog).getByLabelText('Lote de origem'));
    await user.click(
      within(dialog).getByRole('button', { name: 'Salvar consumo' }),
    );
    expect(mockUpdate).toHaveBeenCalledWith({
      id: 'o1', consumptionId: 'c1', quantity: 2, unit: 'KG',
      sourceLot: '', notes: 'Resfriado',
    });
  });

  it('remove consumo com confirmação', async () => {
    const user = userEvent.setup();
    render(<ConsumptionSection order={baseOrder} />);
    await user.click(
      screen.getByRole('button', { name: 'Remover Peito de frango' }),
    );
    await user.click(screen.getByRole('button', { name: 'Remover' }));
    expect(mockRemove).toHaveBeenCalledWith({
      id: 'o1', consumptionId: 'c1',
    });
  });

  it('não oferece escrita fora de IN_PROGRESS', () => {
    render(
      <ConsumptionSection order={{ ...baseOrder, status: 'CLOSED' }} />,
    );
    expect(screen.getByText('Peito de frango')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Registrar consumo' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Editar Peito de frango' }),
    ).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/consumption-section.test.tsx"`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `consumption-section.tsx`**

Build a `'use client'` component with:
- `const [values, setValues] = useState<ConsumptionValues>({ ingredientId: '', quantity: '', unit: 'G', sourceLot: '', notes: '' })`.
- Local `UNIT_OPTIONS: { value: Unit; label: string }[]` = `G/g`, `KG/kg`, `ML/ml`, `L/l`, `UN/un`.
- List in a `Table` (Ingrediente, Quantidade, Preço, Custo, Origem, Observação, Ações). Quantity displays `formatQuantity(c.quantity, c.unit)`; price displays `formatBRL(c.unitPrice)` plus `formatDate(c.priceValidFrom)` and a `Preço ausente` badge when `c.priceMissing`; cost displays `formatBRL(c.lineCost)`. Empty state `Nenhum consumo registrado.`
- Add form (only `order.status === 'IN_PROGRESS'`): `IngredientSelect` with `ariaLabel="Insumo consumido"`, `Field` labels `Quantidade`, `Unidade` (Select aria-label `Unidade`), `Lote de origem`, `Observação`; submit button `Registrar consumo`.
- `handleAdd`: run `validateConsumption`; if errors, set and return; else `add.mutateAsync({ id: order.id, ...buildConsumptionInput(values) })`; on success reset the form; on error `setAddError(extractApiError(error))` and `if (isConflictError(error)) onConflict?.()`.
- Edit state `editing: ProductionConsumptionDetail | null` with a `Dialog` (labels same, prefilled via a local `toDecimalInput`), save button `Salvar consumo`, calls `buildConsumptionUpdateInput`, closes on success, shows error and calls `onConflict` on 409.
- Remove state `removing` + `ConfirmDialog` title `Remover consumo?`, description `O consumo de <nome> será removido.`, `confirmLabel="Remover"`, calls `remove.mutateAsync`, shows error.
- Section heading `Consumo`; form errors under the fields (`role="alert"` for API errors).

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/consumption-section.test.tsx"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/[id]/components/consumption-section.tsx" "src/app/(admin)/producao/[id]/components/consumption-section.test.tsx"
git commit -m "feat(producao): add consumption section"
```

---

### Task 4: Seção de controles do diário

**Files:**
- Create: `src/app/(admin)/producao/[id]/components/controls-section.tsx`
- Test: `src/app/(admin)/producao/[id]/components/controls-section.test.tsx`

**Interfaces:**
- Consumes: `ProductionOrderDetail`, `ControlValues`; `useAddControl`; `buildControlInput`, `validateControl`, `isOutOfLimits`, `controlTypeLabel`; `extractApiError`, `isConflictError`; `formatDateTime`.
- Produces: default export `ControlsSection({ order, onConflict })`.
  - Lista cronológica em `<ol>`/`<li>` (backend já ordena por `measuredAt`).
  - Marca `Fora dos limites` quando `isOutOfLimits(control)`.
  - Formulário só quando `order.status === 'IN_PROGRESS'`.

- [ ] **Step 1: Write the failing test**

Create `controls-section.test.tsx` with the same `baseOrder` fixture as Task 3 but `status: 'IN_PROGRESS'`, `consumptions: []`, and two controls. Use local-time `Date` construction so the displayed clock is deterministic in any timezone:

```tsx
import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen } from '@testing-library/react';
import ControlsSection from './controls-section';
import { useAddControl } from '@/hooks/use-production';
import type { ProductionOrderDetail } from '@/types/production';

jest.mock('@/hooks/use-production', () => ({ useAddControl: jest.fn() }));

const mockAdd = jest.fn();
// ... baseOrder fixture igual à Task 3, com:
// status: 'IN_PROGRESS', consumptions: [], controls:
controls: [
  {
    id: 'ct1', orderId: 'o1', stepId: null, type: 'TEMPERATURE',
    measuredAt: new Date(2026, 11, 14, 10, 30).toISOString(),
    value: 4, unit: '°C', limitMin: 2, limitMax: 8, popRef: 'POP-1',
    operator: 'Ana', action: null, notes: null,
  },
  {
    id: 'ct2', orderId: 'o1', stepId: null, type: 'TEMPERATURE',
    measuredAt: new Date(2026, 11, 14, 11, 0).toISOString(),
    value: 12, unit: '°C', limitMin: 2, limitMax: 8, popRef: null,
    operator: null, action: null, notes: null,
  },
],
```

In `beforeEach`, set `(useAddControl as jest.Mock).mockReturnValue({ mutateAsync: mockAdd, isPending: false })`.

Tests:

```tsx
it('lista em ordem cronológica e marca fora dos limites', () => {
  render(<ControlsSection order={baseOrder} />);
  const items = screen.getAllByRole('listitem');
  expect(items[0]).toHaveTextContent('10:30');
  expect(items[1]).toHaveTextContent('11:00');
  expect(screen.getByText('Fora dos limites')).toBeInTheDocument();
});

it('registra controle convertendo datetime-local em ISO', async () => {
  const user = userEvent.setup();
  render(<ControlsSection order={baseOrder} />);
  fireEvent.change(screen.getByLabelText('Data e hora'), {
    target: { value: '2026-12-14T10:30' },
  });
  await user.type(screen.getByLabelText('Valor'), '4');
  await user.type(screen.getByLabelText('Unidade'), '°C');
  await user.type(screen.getByLabelText('Limite mínimo'), '2');
  await user.type(screen.getByLabelText('Limite máximo'), '8');
  await user.click(screen.getByRole('button', { name: 'Registrar controle' }));
  expect(mockAdd).toHaveBeenCalledWith({
    id: 'o1', type: 'TEMPERATURE',
    measuredAt: new Date('2026-12-14T10:30').toISOString(),
    value: 4, unit: '°C', limitMin: 2, limitMax: 8,
  });
});

it('bloqueia mínimo maior que o máximo sem chamar a API', async () => {
  const user = userEvent.setup();
  render(<ControlsSection order={baseOrder} />);
  fireEvent.change(screen.getByLabelText('Data e hora'), {
    target: { value: '2026-12-14T10:30' },
  });
  await user.type(screen.getByLabelText('Valor'), '4');
  await user.type(screen.getByLabelText('Unidade'), '°C');
  await user.type(screen.getByLabelText('Limite mínimo'), '9');
  await user.type(screen.getByLabelText('Limite máximo'), '8');
  await user.click(screen.getByRole('button', { name: 'Registrar controle' }));
  expect(
    screen.getByText('Limite mínimo não pode exceder o máximo'),
  ).toBeInTheDocument();
  expect(mockAdd).not.toHaveBeenCalled();
});

it('não oferece formulário fora de IN_PROGRESS', () => {
  render(<ControlsSection order={{ ...baseOrder, status: 'CLOSED' }} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  expect(
    screen.queryByRole('button', { name: 'Registrar controle' }),
  ).not.toBeInTheDocument();
});
```

The test file also mocks `@/hooks/use-production` with `useAddControl: jest.fn()` and sets `mockAdd`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/controls-section.test.tsx"`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `controls-section.tsx`**

`'use client'`. Initial `ControlValues`: `{ type: 'TEMPERATURE', measuredAt: '', value: '', unit: '', limitMin: '', limitMax: '', popRef: '', operator: '', action: '', notes: '' }`. Type select `aria-label="Tipo de controle"` with items from `ControlType` labels via `controlTypeLabel`. Inputs: `Data e hora` (`type="datetime-local"`), `Valor` (`inputMode="decimal"`), `Unidade`, `Limite mínimo`/`Limite máximo` (`inputMode="decimal"`), `Referência POP`, `Operador`, `Ação`, `Observação`. Button `Registrar controle`.
`handleSubmit`: `validateControl`; display field errors; else `useAddControl().mutateAsync({ id: order.id, ...buildControlInput(values) })`; on success reset; on error `extractApiError` + `onConflict` on 409.
List renders each control with `formatDateTime`, `controlTypeLabel(type)`, `value unit`, `limitMin–limitMax` when present, `popRef`, `operator`, `action`, `notes`; when `isOutOfLimits(c)` add a red `Fora dos limites` badge. Empty state `Nenhum controle registrado.`

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/controls-section.test.tsx"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/[id]/components/controls-section.tsx" "src/app/(admin)/producao/[id]/components/controls-section.test.tsx"
git commit -m "feat(producao): add diary controls section"
```

---

### Task 5: Diálogo de fechamento

**Files:**
- Create: `src/app/(admin)/producao/[id]/components/close-dialog.tsx`
- Test: `src/app/(admin)/producao/[id]/components/close-dialog.test.tsx`

**Interfaces:**
- Consumes: `ProductionOrderDetail`, `CloseValues`; `useCloseProductionOrder`; `buildCloseInput`, `validateClose`; `extractApiError`, `isConflictError`; `ConfirmDialog`, `Dialog` primitives.
- Produces: default export `CloseDialog({ order, open, onOpenChange, onConflict })`.
  - Campos: peso real, porções reais, rejeitadas, sobra, destino, custo de embalagem, outros custos, observações.
  - Botão `Fechar lote` valida e abre `ConfirmDialog` com título `Fechar lote?`, descrição `O lote não poderá mais receber consumo.`, `confirmLabel="Fechar"`.
  - 409 mostra a mensagem e chama `onConflict`; o diálogo não fecha.

- [ ] **Step 1: Write the failing test**

Create `close-dialog.test.tsx` with a `CLOSED`-ready fixture but `status: 'IN_PROGRESS'` (reuse the Task 3 `baseOrder` shape; consumptions/controls empty). Mock `@/hooks/use-production` with `useCloseProductionOrder`. Tests:

```tsx
it('exige peso ou porções reais', async () => {
  const user = userEvent.setup();
  render(<CloseDialog order={order} open onOpenChange={jest.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Fechar lote' }));
  expect(
    screen.getByText('Informe o peso ou as porções reais'),
  ).toBeInTheDocument();
  expect(mockClose).not.toHaveBeenCalled();
});

it('bloqueia rejeitadas acima das realizadas', async () => {
  const user = userEvent.setup();
  render(<CloseDialog order={order} open onOpenChange={jest.fn()} />);
  await user.type(screen.getByLabelText('Porções reais'), '22');
  await user.type(screen.getByLabelText('Porções rejeitadas'), '23');
  await user.click(screen.getByRole('button', { name: 'Fechar lote' }));
  expect(
    screen.getByText('Porções rejeitadas não podem exceder as realizadas'),
  ).toBeInTheDocument();
  expect(mockClose).not.toHaveBeenCalled();
});

it('confirma e envia o fechamento', async () => {
  const user = userEvent.setup();
  render(<CloseDialog order={order} open onOpenChange={jest.fn()} />);
  await user.type(screen.getByLabelText('Peso real'), '3');
  await user.type(screen.getByLabelText('Porções reais'), '22');
  await user.type(screen.getByLabelText('Porções rejeitadas'), '1');
  await user.type(screen.getByLabelText('Sobra'), '0,2');
  await user.type(screen.getByLabelText('Destino da sobra'), 'Equipe');
  await user.type(screen.getByLabelText('Custo de embalagem'), '1,5');
  await user.click(screen.getByRole('button', { name: 'Fechar lote' }));
  await user.click(screen.getByRole('button', { name: 'Fechar' }));
  expect(mockClose).toHaveBeenCalledWith({
    id: 'o1', actualWeight: 3, actualPortions: 22, rejectedPortions: 1,
    leftoverWeight: 0.2, leftoverDestination: 'Equipe', packagingCost: 1.5,
  });
});

it('em 409 mantém o diálogo e recarrega', async () => {
  mockClose.mockRejectedValue({
    response: {
      data: { message: 'Só é possível fechar um lote em andamento' },
      status: 409,
    },
  });
  const onConflict = jest.fn();
  const onOpenChange = jest.fn();
  const user = userEvent.setup();
  render(
    <CloseDialog
      order={order}
      open
      onOpenChange={onOpenChange}
      onConflict={onConflict}
    />,
  );
  await user.type(screen.getByLabelText('Peso real'), '3');
  await user.click(screen.getByRole('button', { name: 'Fechar lote' }));
  await user.click(screen.getByRole('button', { name: 'Fechar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Só é possível fechar um lote em andamento',
  );
  expect(onConflict).toHaveBeenCalled();
  expect(onOpenChange).not.toHaveBeenCalledWith(false);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/close-dialog.test.tsx"`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `close-dialog.tsx`**

`'use client'`. Initial values from `order` using a local `toDecimalInput`. `Dialog` with fields and `Button` named `Fechar lote`. On click: `validateClose`; if errors, store; else `setConfirmOpen(true)`. Render `ConfirmDialog` as a sibling with the copy above; `onConfirm` calls `close.mutateAsync({ id: order.id, ...buildCloseInput(values) })`, closes on success, shows `extractApiError` in `error`, calls `onConflict?.()` on 409 and keeps both dialogs open. Reset values/errors when `open` turns true (`useEffect`).

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/close-dialog.test.tsx"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/[id]/components/close-dialog.tsx" "src/app/(admin)/producao/[id]/components/close-dialog.test.tsx"
git commit -m "feat(producao): add close lot dialog"
```

---

### Task 6: Diálogo de correção auditada

**Files:**
- Create: `src/app/(admin)/producao/[id]/components/correct-dialog.tsx`
- Test: `src/app/(admin)/producao/[id]/components/correct-dialog.test.tsx`

**Interfaces:**
- Consumes: `ProductionOrderDetail`, `CorrectValues`; `useCorrectProductionOrder`; `buildCorrectInput`, `validateCorrect`; `extractApiError`, `isConflictError`.
- Produces: default export `CorrectDialog({ order, open, onOpenChange, onConflict })`.
  - Pré-preenche todos os campos do lote (fechamento + produção).
  - Aviso `A correção mantém o lote fechado e grava a auditoria (antes/depois).`
  - Botão `Salvar correção`; envia `version` corrente.
  - 409 mostra a mensagem, chama `onConflict` e mantém o diálogo aberto.

- [ ] **Step 1: Write the failing test**

Create `correct-dialog.test.tsx` with a `CLOSED` fixture (`version: 4`, `actualWeight: 3`, `actualPortions: 22`, `equipment: 'Forno 1'`). Mock `useCorrectProductionOrder`. Tests:

```tsx
it('pré-preenche os valores do lote fechado', () => {
  render(<CorrectDialog order={order} open onOpenChange={jest.fn()} />);
  expect(screen.getByLabelText('Peso real')).toHaveValue('3');
  expect(screen.getByLabelText('Equipamento')).toHaveValue('Forno 1');
  expect(
    screen.getByText(/mantém o lote fechado e grava a auditoria/i),
  ).toBeInTheDocument();
});

it('envia a versão corrente e os campos alterados', async () => {
  const user = userEvent.setup();
  render(<CorrectDialog order={order} open onOpenChange={jest.fn()} />);
  await user.clear(screen.getByLabelText('Peso real'));
  await user.type(screen.getByLabelText('Peso real'), '3,2');
  await user.click(screen.getByRole('button', { name: 'Salvar correção' }));
  expect(mockCorrect).toHaveBeenCalledWith(
    expect.objectContaining({ id: 'o1', version: 4, actualWeight: 3.2 }),
  );
});

it('em 409 recarrega e mantém o diálogo', async () => {
  mockCorrect.mockRejectedValue({
    response: {
      data: { message: 'Lote alterado por outro usuário' }, status: 409,
    },
  });
  const onConflict = jest.fn();
  const onOpenChange = jest.fn();
  const user = userEvent.setup();
  render(
    <CorrectDialog
      order={order}
      open
      onOpenChange={onOpenChange}
      onConflict={onConflict}
    />,
  );
  await user.click(screen.getByRole('button', { name: 'Salvar correção' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Lote alterado por outro usuário',
  );
  expect(onConflict).toHaveBeenCalled();
  expect(onOpenChange).not.toHaveBeenCalledWith(false);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/correct-dialog.test.tsx"`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `correct-dialog.tsx`**

`'use client'`. `Dialog` with the same close fields plus `Equipamento`, `Programa`, `GN`, `Bateladas` (`inputMode="numeric"`), `Turno`, `Equipe`, and a `role="status"` warning with the audit copy. Initial values from `order`. On `Salvar correção`: `validateCorrect`; on errors display; else `correct.mutateAsync({ id: order.id, ...buildCorrectInput(order, values) })`; success closes; on error `extractApiError`, `isConflictError` → `onConflict?.()`, keep open. Reset on `open`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/correct-dialog.test.tsx"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/[id]/components/correct-dialog.tsx" "src/app/(admin)/producao/[id]/components/correct-dialog.test.tsx"
git commit -m "feat(producao): add audited correction dialog"
```

---

### Task 7: Integrar operação e ações na bancada

**Files:**
- Modify: `src/app/(admin)/producao/[id]/page.tsx`
- Test: `src/app/(admin)/producao/[id]/page.test.tsx`

**Interfaces:**
- Consumes: `ConsumptionSection`, `ControlsSection`, `CloseDialog`, `CorrectDialog`; `leftoverPolicyLabel`; `allowedActions` from Task 1.
- Produces: página da bancada com:
  - Ações `Fechar lote` (quando `actions.includes('close')`) e `Corrigir lote` (quando `actions.includes('correct')`).
  - Seções `Consumo` e `Controles do diário` abaixo do resumo, recebendo `order` e `onConflict={refetch}`.
  - Cabeçalho com `Destino da sobra` e `Política de sobra`.

- [ ] **Step 1: Update the failing page tests**

In `page.test.tsx`, add mocks for the new children next to the planning dialog:

```tsx
jest.mock('./components/consumption-section', () => ({
  __esModule: true,
  default: () => <div data-testid="consumption" />,
}));
jest.mock('./components/controls-section', () => ({
  __esModule: true,
  default: () => <div data-testid="controls" />,
}));
jest.mock('./components/close-dialog', () => ({
  __esModule: true,
  default: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="fechar" /> : null,
}));
jest.mock('./components/correct-dialog', () => ({
  __esModule: true,
  default: ({ open }: { open: boolean }) =>
    open ? <div role="dialog" aria-label="corrigir" /> : null,
}));
```

Replace `em CLOSED só oferece exportar` with:

```tsx
it('em CLOSED ADMIN oferece exportar e corrigir', () => {
  (useProductionOrder as jest.Mock).mockReturnValue({
    data: { ...detail, status: 'CLOSED' }, isLoading: false,
  });
  render(<ProducaoDetalhePage />);
  expect(
    screen.getByRole('button', { name: 'Exportar CSV' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Corrigir lote' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Editar planejamento' }),
  ).not.toBeInTheDocument();
});

it('em CLOSED CHEF não vê corrigir', () => {
  (useAuth as jest.Mock).mockReturnValue({ user: { role: 'CHEF' } });
  (useProductionOrder as jest.Mock).mockReturnValue({
    data: { ...detail, status: 'CLOSED' }, isLoading: false,
  });
  render(<ProducaoDetalhePage />);
  expect(
    screen.queryByRole('button', { name: 'Corrigir lote' }),
  ).not.toBeInTheDocument();
});

it('em IN_PROGRESS oferece fechar e cancelar', () => {
  (useProductionOrder as jest.Mock).mockReturnValue({
    data: { ...detail, status: 'IN_PROGRESS' }, isLoading: false,
  });
  render(<ProducaoDetalhePage />);
  expect(
    screen.getByRole('button', { name: 'Fechar lote' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Cancelar lote' }),
  ).toBeInTheDocument();
});

it('monta as seções de consumo e controles', () => {
  render(<ProducaoDetalhePage />);
  expect(screen.getByTestId('consumption')).toBeInTheDocument();
  expect(screen.getByTestId('controls')).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/page.test.tsx"`
Expected: FAIL on the new buttons/sections.

- [ ] **Step 3: Wire `page.tsx`**

- Import `leftoverPolicyLabel`, the two sections and the two dialogs.
- Add `closeOpen` and `correctOpen` state.
- After the export button, render `Fechar lote` when `actions.includes('close')` and `Corrigir lote` when `actions.includes('correct')`.
- Add `<ConsumptionSection order={order} onConflict={refetch} />` and `<ControlsSection order={order} onConflict={refetch} />` after the `Resumo` section.
- In the summary grid add `Destino da sobra` (`order.leftoverDestination ?? '—'`) and `Política de sobra` (`leftoverPolicyLabel(order.revision.leftoverPolicy)`).
- Render `<CloseDialog order={order} open={closeOpen} onOpenChange={setCloseOpen} onConflict={refetch} />` and `<CorrectDialog order={order} open={correctOpen} onOpenChange={setCorrectOpen} onConflict={refetch} />`.

- [ ] **Step 4: Run the page tests, then the whole suite**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/page.test.tsx"`
Expected: PASS.

Run: `npm test`
Expected: all suites pass (baseline 50 suites / 275 tests plus the new files).

Run: `npm run build`
Expected: build clean.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/producao/[id]/page.tsx" "src/app/(admin)/producao/[id]/page.test.tsx"
git commit -m "feat(producao): wire bench operations and status actions"
```

---

## Self-Review

**Spec coverage:**
- §5.1 Consumo (criar, editar, remover, preço snapshot, preço ausente, revalidação, 400 de conversão) → Tasks 1–3.
- §5.2 Controles (criar, listar cronológico, destaque fora dos limites, mínimo > máximo) → Tasks 1, 2 e 4.
- §5.3 Fechamento (peso/porções, rejeitadas, sobra/destino, custos, confirmação, resumo pós-fechar) → Tasks 1, 2, 5 e 7.
- §5.4 Correção (ADMIN, `version`, aviso de auditoria, 409) → Tasks 1, 2, 6 e 7.
- §7 regras (ações por estado, preço ausente, custo incompleto, datas, toque, dependências, erros) → Global Constraints + Task 7.
- §8 testes (lib, páginas/componentes com hooks mockados) → Tasks 1–7.

**Step scan:** cada passo tem uma ação verificável; os testes carregam os valores exatos e as mensagens de erro; a implementação dá assinaturas e valores, não corpos inteiros, exceto onde o algoritmo não é determinado pela assinatura (validadores e builders).

**Type consistency:** `ConsumptionInput`, `ControlInput`, `CloseProductionOrderInput` e `CorrectProductionOrderInput` são definidos na Task 1 e consumidos nas Tasks 2–7; os nomes dos hooks e componentes são usados exatamente como produzidos; `ProductionAction` inclui `close`/`correct` antes de a página usá-los.

**Review Focus:** cada um dos cinco riscos tem um teste no task dono indicado.

**Proportion:** o plano decide contratos, valores e testes; não transcreve os componentes.
