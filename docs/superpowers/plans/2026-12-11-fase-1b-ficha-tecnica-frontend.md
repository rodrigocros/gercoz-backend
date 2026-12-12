# Ficha Técnica — Fase 1B (Frontend) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar no `gercoz-frontend` o fluxo completo de ficha técnica: lista, criação (do zero ou copiando uma ficha), editor de rascunho com totais ao vivo, e detalhe com envio, aprovação, nova revisão e exportação CSV.

**Architecture:** Rotas em `src/app/(admin)/fichas/**` (o layout `(admin)` já dá o link "← Módulos" e é acessível a CHEF). Toda leitura/escrita passa por hooks React Query em `src/hooks`, no padrão dos hooks existentes. A matemática nunca roda no cliente: o rodapé do editor chama `POST /technical-sheets/calculate` com o rascunho (debounce de 400 ms, última resposta vence) e o detalhe chama a mesma rota com `revisionId`. Tipos de domínio espelham o JSON do backend em `src/types/technical-sheet.ts`.

**Tech Stack:** Next 14 (App Router, client components), React 18, React Query 5, axios, react-hook-form + zod, Base UI (via `src/components/ui`), Tailwind, Jest + Testing Library.

**Spec:** `gercoz-backend/docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` (seções "Frontend", "Regras e casos de borda", "Testes"), lida junto com este plano.

**Repositório de trabalho:** `gercoz-frontend` (repo próprio). Este plano mora no `gercoz-backend` porque o spec mora lá, igual ao plano de fornecedores. O backend da fase 1A já está em `main`; este plano **não altera backend**. Todos os comandos (`npm test`, `npm run build`, commits) rodam em `gercoz-frontend/`.

**Duas lacunas do spec que o front não fecha sem mudar o backend** (decisão tomada, não improvisar):

- O spec pede a coluna "responsável" na lista. A API devolve só `createdBy`/`approvedBy` como ids de usuário (`GET /users` é ADMIN-only e não há include de nome nas revisões). A lista mostra **"Aprovada em"** (data de `approvedAt`) no lugar do nome. Expor o nome exigiria alterar o backend — fora do 1B.
- O spec cita FC/FCo "herdado ou manual". Fator de rendimento é fase 2 (não existe no modelo). No 1B os campos são **somente manuais**, com placeholder do valor sugerido; nenhuma herança automática.

## Global Constraints

- Escopo 1B é só `/fichas`. Cards "Produção" e "Desvios" do spec chegam com as fases 3–4; em `/modulos` entra apenas "Fichas Técnicas".
- Nenhuma query envia `restaurantId`: o isolamento é do servidor (`@CurrentUser`). O front nunca aceita `restaurantId` como parâmetro de tela.
- Revisão aprovada não aceita `PATCH`: a API responde `409`; a tela é somente leitura e oferece "Criar nova revisão".
- Subreceita só referencia revisão `APPROVED` do mesmo restaurante; o select só lista essas. Revisão aprovada substituída (`supersededAt`) continua selecionável (o `subrecipeRevisionId` aponta para ela para sempre).
- Preço ausente deixa o custo incompleto e visível (`costComplete: false`, `missingPrices`); nunca renderizar `R$ 0,00` como se fosse custo fechado, e não bloquear a edição.
- Massa↔volume e par de unidades incompatível vêm como `400`; a mensagem do backend é exibida, nunca engolida.
- Arredondamento só na exibição (`Intl`/`toLocaleString`); nenhum total é recalculado no cliente.
- Alvos de toque ≥ 44 px, sem ação dependente de hover, `inputMode="decimal"` nos campos numéricos.
- Rótulo de papel `CHEF` = "Chef" em `/modulos`.
- Não mexer em `ProductsController`/telas de produto, nem no `package-lock.json` já modificado no checkout.

## Review Focus

1. **Revisão aprovada sendo editada.** Se o editor abrir uma revisão não-`DRAFT` ou a tela de detalhe mantiver campos de edição numa revisão `APPROVED`, o Chef perde uma revisão congelada (ou vê um `409` sem saída). Teste em Task 7 (redireciona) e Task 9 (aprovada não mostra salvar, mostra "Criar nova revisão").
2. **Total velho sobrescrevendo total novo.** Duas edições rápidas: a resposta da primeira não pode vencer a segunda, e trocar de revisão não pode herdar totais da anterior. Teste em Task 3 (resposta fora de ordem é descartada).
3. **Erro de unidade silenciado.** `yieldUnit: KG` / `portionUnit: UN` gera `400`; a tela precisa mostrar a mensagem e manter os últimos totais, não sumir com o rodapé nem mostrar números antigos como se fossem válidos. Teste em Task 7.
4. **Custo incompleto disfarçado.** `costComplete: false` com `missingPrices: ['Frango inteiro']` precisa aparecer como aviso nomeando o insumo. Teste em Task 7.
5. **Ficha inexistente/de outro restaurante.** URL com id inválido responde `404`; a tela mostra "Ficha não encontrada", não tela em branco nem crash. Teste em Task 9.

## File Structure

Criar:

- `src/types/technical-sheet.ts` — tipos do domínio (unit, enums, revision, sheet, `SheetTotals`, payloads de escrita).
- `src/hooks/use-technical-sheets.ts` — hooks de leitura e escrita + export CSV.
- `src/hooks/use-sheet-totals.ts` — `useRevisionTotals` (persistido) e `useSheetTotals` (rascunho, debounce).
- `src/lib/api-error.ts` — `extractApiError`.
- `src/lib/download.ts` — `downloadBlob`.
- `src/lib/number.ts` — `parseDecimal`, `formatBRL`, `formatQuantity`.
- `src/lib/sheet-payload.ts` — `DraftState`, `emptyDraft`, `draftFromRevision`, `buildRevisionPayload`.
- `src/lib/sheet-status.ts` — `revisionStatusLabel`, `revisionStatusVariant`.
- `src/lib/copy-sheet.ts` — `buildCopyPayload`.
- `src/components/confirm-dialog.tsx` — diálogo de confirmação reutilizável.
- `src/app/(admin)/fichas/page.tsx` — lista.
- `src/app/(admin)/fichas/nova/page.tsx` — criação (do zero / cópia).
- `src/app/(admin)/fichas/[id]/page.tsx` — detalhe da revisão corrente.
- `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/page.tsx` — editor de rascunho.
- `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/` — `draft-editor.tsx`, `formulation-tab.tsx`, `yield-tab.tsx`, `costs-tab.tsx`, `process-tab.tsx`, `totals-footer.tsx`, `ingredient-select.tsx`, `subrecipe-select.tsx`.
- `src/app/(admin)/fichas/[id]/components/` — `revision-view.tsx`, `approve-dialog.tsx`, `new-revision-dialog.tsx`.
- `src/app/(admin)/fichas/nova/components/copy-source-note.tsx` — aviso de origem da cópia.

Modificar:

- `src/app/modulos/page.tsx` + `page.test.tsx` — card "Fichas Técnicas", `ROLE_LABELS.CHEF`, `MODULE_CONFIG.CHEF`.

Testes: um `*.test.tsx`/`*.test.ts` ao lado de cada arquivo acima que tenha comportamento.

---

### Task 1: Tipos de domínio e hooks de leitura

**Files:**
- Create: `src/types/technical-sheet.ts`
- Create: `src/hooks/use-technical-sheets.ts`
- Test: `src/hooks/use-technical-sheets.test.tsx`

**Interfaces:**
- Consumes: `api` de `@/lib/api` (axios; `api.get(path)`).
- Produces:
  - `type Unit = 'G' | 'KG' | 'ML' | 'L' | 'UN'`
  - `type MeasurementBase = 'PB' | 'PL' | 'PC'`
  - `type SheetItemKind = 'INGREDIENT' | 'SUBRECIPE'`
  - `type RevisionStatus = 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'ARCHIVED'`
  - `type LeftoverPolicy = 'ALL_TO_PORTIONS' | 'LEFTOVER_SEPARATE' | 'DISCOUNT_FROM_COST'`
  - `interface TechnicalSheetRevision` (campos do modelo + `items?`, `steps?`, `allergens?`)
  - `interface SheetItem`, `SheetStep`, `SheetAllergen`
  - `interface TechnicalSheet` (lista, com `latestRevision: TechnicalSheetRevision | null`)
  - `interface TechnicalSheetDetail` (com `revisions: TechnicalSheetRevision[]` e `product: { id: string; name: string } | null`)
  - `interface SheetTotals` (campos de `POST /calculate`)
  - `interface RevisionPayload`, `RevisionItemPayload`, `RevisionStepPayload`, `RevisionAllergenPayload`
  - `useTechnicalSheets(params?: { isActive?: boolean; name?: string })`
  - `useTechnicalSheet(id)`, `useTechnicalSheetRevisions(sheetId)`, `useTechnicalSheetRevision(sheetId, revisionId)`

- [ ] **Step 1: Write the failing test**

`src/hooks/use-technical-sheets.test.tsx` — mesmo `wrapper`/`jest.mock('@/lib/api')` do `use-suppliers.test.tsx`:

```tsx
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactNode } from 'react';
import {
  useTechnicalSheets,
  useTechnicalSheet,
  useTechnicalSheetRevisions,
  useTechnicalSheetRevision,
} from './use-technical-sheets';
import { api } from '@/lib/api';

jest.mock('@/lib/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

describe('use-technical-sheets (leitura)', () => {
  it('lista fichas com filtros', async () => {
    (api.get as jest.Mock).mockResolvedValueOnce({
      data: [{ id: 's1', code: 'PROT-001', name: 'Peito de frango desfiado', isActive: true, latestRevision: null }],
    });
    const { result } = renderHook(() => useTechnicalSheets({ isActive: true, name: 'frango' }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith('/technical-sheets', { params: { isActive: true, name: 'frango' } });
    expect(result.current.data?.[0].code).toBe('PROT-001');
  });

  it('busca uma ficha por id', async () => {
    (api.get as jest.Mock).mockResolvedValueOnce({ data: { id: 's1', code: 'PROT-001', revisions: [] } });
    const { result } = renderHook(() => useTechnicalSheet('s1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith('/technical-sheets/s1');
  });

  it('lista revisões da ficha', async () => {
    (api.get as jest.Mock).mockResolvedValueOnce({ data: [{ id: 'r1', revisionNumber: 1, status: 'APPROVED' }] });
    const { result } = renderHook(() => useTechnicalSheetRevisions('s1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith('/technical-sheets/s1/revisions');
  });

  it('busca o conteúdo de uma revisão', async () => {
    (api.get as jest.Mock).mockResolvedValueOnce({ data: { id: 'r1', sheetId: 's1', items: [], steps: [], allergens: [] } });
    const { result } = renderHook(() => useTechnicalSheetRevision('s1', 'r1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.get).toHaveBeenCalledWith('/technical-sheets/s1/revisions/r1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- use-technical-sheets`
Expected: FAIL — `Cannot find module './use-technical-sheets'`.

- [ ] **Step 3: Implement the types and read hooks**

`src/types/technical-sheet.ts` — interfaces espelhando o JSON (números já convertidos pelo `DecimalInterceptor`; datas como `string` ISO; nenhum campo `Decimal`). `SheetItem` inclui `ingredient?: { id: string; name: string; unit: Unit; costPrice: number } | null` e `subrecipeRevision?: { id: string; revisionNumber: number; status: RevisionStatus; sheet: { id: string; code: string; name: string } } | null` (é o que `revisionDetailInclude` devolve). `SheetTotals` = `{ targetUseful: number; scale: number; yieldWeight: number | null; yieldUnit: Unit; standardPortion: number | null; portionUnit: Unit; plannedPortions: number | null; leftover: number | null; costTotal: number; costComplete: boolean; costPerPortion: number | null; purchaseNeeds: { ingredientId: string; ingredientName: string; quantity: number; unit: Unit }[]; missingPrices: string[] }`.

`src/hooks/use-technical-sheets.ts` — quatro `useQuery`, com `queryKey: ['technical-sheets', ...]` e `enabled` quando houver id:

```ts
export const useTechnicalSheets = (params: { isActive?: boolean; name?: string } = {}) =>
  useQuery<TechnicalSheet[]>({
    queryKey: ['technical-sheets', params],
    queryFn: () => api.get('/technical-sheets', { params }).then((r) => r.data),
  });

export const useTechnicalSheet = (id: string) =>
  useQuery<TechnicalSheetDetail>({
    queryKey: ['technical-sheets', id],
    queryFn: () => api.get(`/technical-sheets/${id}`).then((r) => r.data),
    enabled: !!id,
  });

export const useTechnicalSheetRevisions = (sheetId: string) =>
  useQuery<TechnicalSheetRevision[]>({
    queryKey: ['technical-sheets', sheetId, 'revisions'],
    queryFn: () => api.get(`/technical-sheets/${sheetId}/revisions`).then((r) => r.data),
    enabled: !!sheetId,
  });

export const useTechnicalSheetRevision = (sheetId: string, revisionId: string) =>
  useQuery<TechnicalSheetRevision>({
    queryKey: ['technical-sheets', sheetId, 'revisions', revisionId],
    queryFn: () => api.get(`/technical-sheets/${sheetId}/revisions/${revisionId}`).then((r) => r.data),
    enabled: !!sheetId && !!revisionId,
  });
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- use-technical-sheets`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/types/technical-sheet.ts src/hooks/use-technical-sheets.ts src/hooks/use-technical-sheets.test.tsx
git commit -m "feat(fichas): add technical sheet types and read hooks"
```

---

### Task 2: Hooks de escrita e exportação CSV

**Files:**
- Modify: `src/hooks/use-technical-sheets.ts`
- Create: `src/lib/download.ts`
- Create: `src/lib/download.test.ts`
- Test: `src/hooks/use-technical-sheets.test.tsx` (append)

**Interfaces:**
- Consumes: tipos da Task 1; `downloadBlob(blob, filename)`.
- Produces:
  - `useCreateTechnicalSheet()` — `mutationFn(data: CreateTechnicalSheetInput)` → `POST /technical-sheets`, invalida `['technical-sheets']`
  - `useUpdateTechnicalSheet()` — `{ id, ...data }` → `PATCH /technical-sheets/:id`
  - `useDeactivateTechnicalSheet()` — `id` → `DELETE /technical-sheets/:id`
  - `useCreateRevision()` — `{ sheetId, ...data: RevisionPayload }` → `POST /technical-sheets/:sheetId/revisions`
  - `useUpdateRevision()` — `{ sheetId, revisionId, ...data }` → `PATCH /technical-sheets/:sheetId/revisions/:revisionId`
  - `useSubmitRevision()` — `{ sheetId, revisionId }` → `POST .../submit`
  - `useApproveRevision()` — `{ sheetId, revisionId }` → `POST .../approve`
  - `useExportRevisionCsv()` — `{ sheetId, revisionId, filename }` → `GET .../export?format=csv` com `responseType: 'blob'` e download
  - `interface CreateTechnicalSheetInput { code: string; name: string; commercialName?: string; category?: string; sector?: string; productId?: string; revision: RevisionPayload }`

- [ ] **Step 1: Write the failing tests**

`src/lib/download.test.ts`:

```ts
import { downloadBlob } from './download';

describe('downloadBlob', () => {
  it('cria um link temporário com o nome do arquivo e clica', () => {
    const anchor = { href: '', download: '', click: jest.fn(), remove: jest.fn() };
    const createElement = jest.spyOn(document, 'createElement').mockReturnValue(anchor as unknown as HTMLElement);
    const createObjectURL = jest.fn(() => 'blob:mock');
    const revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });

    downloadBlob(new Blob(['a;b']), 'PROT-001-r1.csv');

    expect(createElement).toHaveBeenCalledWith('a');
    expect(createObjectURL).toHaveBeenCalled();
    expect(anchor.download).toBe('PROT-001-r1.csv');
    expect(anchor.href).toBe('blob:mock');
    expect(anchor.click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });
});
```

`src/hooks/use-technical-sheets.test.tsx` (append; no topo do arquivo: `import { downloadBlob } from '@/lib/download';` e `jest.mock('@/lib/download');`):

```tsx
describe('use-technical-sheets (escrita)', () => {
  const qcWrapper = (qc: QueryClient) => ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );

  it('cria ficha e invalida a lista', async () => {
    const qc = new QueryClient();
    const invalidateSpy = jest.spyOn(qc, 'invalidateQueries');
    (api.post as jest.Mock).mockResolvedValueOnce({ data: { id: 's9', revisions: [{ id: 'r9' }] } });
    const { result } = renderHook(() => useCreateTechnicalSheet(), { wrapper: qcWrapper(qc) });
    await result.current.mutateAsync({ code: 'PROT-002', name: 'Molho', revision: {} });
    expect(api.post).toHaveBeenCalledWith('/technical-sheets', { code: 'PROT-002', name: 'Molho', revision: {} });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['technical-sheets'] });
  });

  it('salva rascunho com PATCH', async () => {
    (api.patch as jest.Mock).mockResolvedValueOnce({ data: {} });
    const { result } = renderHook(() => useUpdateRevision(), { wrapper });
    await result.current.mutateAsync({ sheetId: 's1', revisionId: 'r1', plannedPortions: 24 });
    expect(api.patch).toHaveBeenCalledWith('/technical-sheets/s1/revisions/r1', { plannedPortions: 24 });
  });

  it('envia para revisão e aprova sem corpo', async () => {
    (api.post as jest.Mock).mockResolvedValue({ data: {} });
    const submit = renderHook(() => useSubmitRevision(), { wrapper });
    await submit.result.current.mutateAsync({ sheetId: 's1', revisionId: 'r2' });
    expect(api.post).toHaveBeenCalledWith('/technical-sheets/s1/revisions/r2/submit');

    const approve = renderHook(() => useApproveRevision(), { wrapper });
    await approve.result.current.mutateAsync({ sheetId: 's1', revisionId: 'r2' });
    expect(api.post).toHaveBeenCalledWith('/technical-sheets/s1/revisions/r2/approve');
  });

  it('exporta CSV como blob e baixa com o nome pedido', async () => {
    const blob = new Blob(['Ficha;PROT-001']);
    (api.get as jest.Mock).mockResolvedValueOnce({ data: blob });
    const { result } = renderHook(() => useExportRevisionCsv(), { wrapper });
    await result.current.mutateAsync({ sheetId: 's1', revisionId: 'r1', filename: 'PROT-001-r1.csv' });
    expect(api.get).toHaveBeenCalledWith('/technical-sheets/s1/revisions/r1/export', {
      params: { format: 'csv' },
      responseType: 'blob',
    });
    expect(downloadBlob).toHaveBeenCalledWith(blob, 'PROT-001-r1.csv');
  });

  it('desativa ficha com DELETE', async () => {
    (api.delete as jest.Mock).mockResolvedValueOnce({ data: null });
    const { result } = renderHook(() => useDeactivateTechnicalSheet(), { wrapper });
    await result.current.mutateAsync('s1');
    expect(api.delete).toHaveBeenCalledWith('/technical-sheets/s1');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- download use-technical-sheets`
Expected: FAIL — `downloadBlob` não existe; hooks de escrita não existem.

- [ ] **Step 3: Implement**

`src/lib/download.ts`: `downloadBlob(blob: Blob, filename: string)` cria `URL.createObjectURL`, um `<a>` com `download`, `appendChild`, `click`, `remove`, `revokeObjectURL`.

Nos hooks: toda mutação de escrita invalida `{ queryKey: ['technical-sheets'] }` (prefixo cobre lista, detalhe e totais). `useExportRevisionCsv` não invalida nada.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- download use-technical-sheets`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-technical-sheets.ts src/hooks/use-technical-sheets.test.tsx src/lib/download.ts src/lib/download.test.ts
git commit -m "feat(fichas): add write hooks and csv export"
```

---

### Task 3: Totais persistidos e totais ao vivo do rascunho

**Files:**
- Create: `src/lib/api-error.ts`
- Create: `src/lib/api-error.test.ts`
- Create: `src/hooks/use-sheet-totals.ts`
- Test: `src/hooks/use-sheet-totals.test.tsx`

**Interfaces:**
- Consumes: `api`, `SheetTotals`, `RevisionPayload`.
- Produces:
  - `extractApiError(error: unknown): string` — `message` string → ela; array → `join(', ')`; senão `'Não foi possível concluir a operação'`.
  - `useRevisionTotals(sheetId, revisionId)` — `useQuery<SheetTotals>` com `POST /technical-sheets/calculate` body `{ revisionId }`, key `['technical-sheets', sheetId, 'revisions', revisionId, 'totals']`.
  - `useSheetTotals(payload: RevisionPayload | null): { totals: SheetTotals | null; isCalculating: boolean; error: string | null }` — debounce 400 ms, descarta resposta fora de ordem, aborta no unmount/novo payload.

- [ ] **Step 1: Write the failing tests**

`src/lib/api-error.test.ts`:

```ts
import { extractApiError } from './api-error';

describe('extractApiError', () => {
  it('usa a mensagem string do backend', () => {
    expect(extractApiError({ response: { data: { message: 'Unidades incompatíveis' } } })).toBe('Unidades incompatíveis');
  });
  it('junta mensagens de validação', () => {
    expect(extractApiError({ response: { data: { message: ['a', 'b'] } } })).toBe('a, b');
  });
  it('tem fallback', () => {
    expect(extractApiError(new Error('boom'))).toBe('Não foi possível concluir a operação');
  });
});
```

`src/hooks/use-sheet-totals.test.tsx`:

```tsx
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactNode } from 'react';
import { useRevisionTotals, useSheetTotals } from './use-sheet-totals';
import { api } from '@/lib/api';
import type { SheetTotals } from '@/types/technical-sheet';

jest.mock('@/lib/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    {children}
  </QueryClientProvider>
);

const totals = (costTotal: number): SheetTotals => ({
  targetUseful: 3.6, scale: 1, yieldWeight: 3.6, yieldUnit: 'KG',
  standardPortion: 150, portionUnit: 'G', plannedPortions: 24, leftover: 0,
  costTotal, costComplete: true, costPerPortion: 3, purchaseNeeds: [], missingPrices: [],
});

const payloadA = { plannedPortions: 24 };
const payloadB = { plannedPortions: 25 };

describe('useRevisionTotals', () => {
  it('calcula a revisão persistida por revisionId', async () => {
    (api.post as jest.Mock).mockResolvedValueOnce({ data: totals(72) });
    const { result } = renderHook(() => useRevisionTotals('s1', 'r1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.post).toHaveBeenCalledWith('/technical-sheets/calculate', { revisionId: 'r1' });
    expect(result.current.data?.costTotal).toBe(72);
  });
});

describe('useSheetTotals', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(() => jest.useRealTimers());

  it('espera 400ms e junta edições rápidas numa única chamada', async () => {
    (api.post as jest.Mock).mockResolvedValue({ data: totals(75) });
    const { rerender } = renderHook(({ payload }) => useSheetTotals(payload), {
      wrapper, initialProps: { payload: payloadA },
    });
    await act(async () => { jest.advanceTimersByTime(300); });
    rerender({ payload: payloadB });
    expect(api.post).not.toHaveBeenCalled();
    await act(async () => { jest.advanceTimersByTime(400); });
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post).toHaveBeenCalledWith(
      '/technical-sheets/calculate',
      { revision: payloadB },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('descarta resposta que chega fora de ordem', async () => {
    let resolveA: (v: unknown) => void = () => {};
    let resolveB: (v: unknown) => void = () => {};
    (api.post as jest.Mock)
      .mockImplementationOnce(() => new Promise((r) => { resolveA = r; }))
      .mockImplementationOnce(() => new Promise((r) => { resolveB = r; }));

    const { result, rerender } = renderHook(({ payload }) => useSheetTotals(payload), {
      wrapper, initialProps: { payload: payloadA },
    });
    await act(async () => { jest.advanceTimersByTime(400); });
    rerender({ payload: payloadB });
    await act(async () => { jest.advanceTimersByTime(400); });

    await act(async () => { resolveB({ data: totals(75) }); });
    expect(result.current.totals?.costTotal).toBe(75);

    await act(async () => { resolveA({ data: totals(72) }); });
    expect(result.current.totals?.costTotal).toBe(75);
  });

  it('mostra a mensagem do 400 e mantém os totais anteriores', async () => {
    (api.post as jest.Mock)
      .mockResolvedValueOnce({ data: totals(72) })
      .mockRejectedValueOnce({ response: { data: { message: 'Unidades incompatíveis' } } });
    const { result, rerender } = renderHook(({ payload }) => useSheetTotals(payload), {
      wrapper, initialProps: { payload: payloadA },
    });
    await act(async () => { jest.advanceTimersByTime(400); });
    rerender({ payload: payloadB });
    await act(async () => { jest.advanceTimersByTime(400); });

    expect(result.current.error).toBe('Unidades incompatíveis');
    expect(result.current.totals?.costTotal).toBe(72);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- api-error use-sheet-totals`
Expected: FAIL — módulos inexistentes.

- [ ] **Step 3: Implement**

`useSheetTotals`: serializa o payload com `JSON.stringify` e usa a string como dependência do efeito (identidade do objeto não dispara recálculo); `seq` em `useRef` incrementado a cada execução; `AbortController` abortado no cleanup; erro com `code === 'ERR_CANCELED'` é ignorado; enquanto calcula, preserva `totals` e `error` anteriores.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- api-error use-sheet-totals`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/api-error.ts src/lib/api-error.test.ts src/hooks/use-sheet-totals.ts src/hooks/use-sheet-totals.test.tsx
git commit -m "feat(fichas): add persisted and live totals hooks"
```

---

### Task 4: `/modulos` — card Fichas Técnicas e rótulo Chef

**Files:**
- Modify: `src/app/modulos/page.tsx`
- Test: `src/app/modulos/page.test.tsx`

**Interfaces:**
- Consumes: `useAuth`.
- Produces: nenhuma API nova.

- [ ] **Step 1: Write the failing tests**

Append to `src/app/modulos/page.test.tsx`:

```tsx
it('mostra o card Fichas Técnicas para ADMIN e navega para /fichas', () => {
  renderWithRole('ADMIN');
  expect(screen.getByText('Fichas Técnicas')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Fichas Técnicas'));
  expect(mockPush).toHaveBeenCalledWith('/fichas');
});

it('mostra o card Fichas Técnicas e o rótulo Chef para CHEF', () => {
  renderWithRole('CHEF');
  expect(screen.getByText('Chef')).toBeInTheDocument();
  expect(screen.getByText('Fichas Técnicas')).toBeInTheDocument();
  expect(screen.queryByText('Fornecedor')).not.toBeInTheDocument();
  expect(screen.queryByText('Dashboard')).not.toBeInTheDocument();
});

it('não mostra Fichas Técnicas para COOK nem CASHIER', () => {
  renderWithRole('COOK');
  expect(screen.queryByText('Fichas Técnicas')).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- modulos`
Expected: FAIL — card e rótulo ausentes.

- [ ] **Step 3: Implement**

Em `src/app/modulos/page.tsx`: `ROLE_LABELS.CHEF = 'Chef'`; card `{ title: 'Fichas Técnicas', subtitle: 'Formulação e custos', icon: '📋', href: '/fichas' }` no fim da lista de `ADMIN`; nova entrada `CHEF: [<esse mesmo card>]`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- modulos`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/modulos/page.tsx src/app/modulos/page.test.tsx
git commit -m "feat(fichas): add module card and CHEF label"
```

---

### Task 5: `/fichas` — lista com busca, status e ações

**Files:**
- Create: `src/lib/sheet-status.ts`
- Create: `src/lib/sheet-status.test.ts`
- Create: `src/components/confirm-dialog.tsx`
- Create: `src/app/(admin)/fichas/page.tsx`
- Test: `src/app/(admin)/fichas/page.test.tsx`

**Interfaces:**
- Consumes: `useTechnicalSheets`, `useDeactivateTechnicalSheet`, `next/navigation` `useRouter`.
- Produces:
  - `revisionStatusLabel(status: RevisionStatus, supersededAt: string | null): string` — `DRAFT`→`Rascunho`, `IN_REVIEW`→`Em revisão`, `APPROVED` com `supersededAt`→`Substituída`, `APPROVED`→`Aprovada`, `ARCHIVED`→`Arquivada`.
  - `revisionStatusVariant(status: RevisionStatus, supersededAt: string | null): 'default' | 'secondary' | 'outline'`
  - `ConfirmDialog({ open, title, description, confirmLabel = 'Confirmar', onConfirm, onOpenChange })`

- [ ] **Step 1: Write the failing tests**

`src/lib/sheet-status.test.ts`:

```ts
import { revisionStatusLabel } from './sheet-status';

describe('revisionStatusLabel', () => {
  it('traduz cada estado', () => {
    expect(revisionStatusLabel('DRAFT', null)).toBe('Rascunho');
    expect(revisionStatusLabel('IN_REVIEW', null)).toBe('Em revisão');
    expect(revisionStatusLabel('APPROVED', null)).toBe('Aprovada');
    expect(revisionStatusLabel('APPROVED', '2026-12-12T00:00:00.000Z')).toBe('Substituída');
    expect(revisionStatusLabel('ARCHIVED', null)).toBe('Arquivada');
  });
});
```

`src/app/(admin)/fichas/page.test.tsx`:

```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import FichasPage from './page';
import { useTechnicalSheets, useDeactivateTechnicalSheet } from '@/hooks/use-technical-sheets';
import { useRouter } from 'next/navigation';

jest.mock('@/hooks/use-technical-sheets');
jest.mock('next/navigation', () => ({ useRouter: jest.fn() }));

const mockPush = jest.fn();
const mockDeactivate = jest.fn();

const sheets = [
  {
    id: 's1', code: 'PROT-001', name: 'Peito de frango desfiado', sector: 'Cozinha quente', isActive: true,
    latestRevision: { id: 'r1', revisionNumber: 1, status: 'APPROVED', supersededAt: null, approvedAt: '2026-12-12T15:00:00.000Z' },
  },
  { id: 's2', code: 'MOLHO-001', name: 'Molho de tomate', sector: null, isActive: false, latestRevision: null },
];

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
  (useTechnicalSheets as jest.Mock).mockReturnValue({ data: sheets, isLoading: false });
  (useDeactivateTechnicalSheet as jest.Mock).mockReturnValue({ mutate: mockDeactivate });
});

describe('FichasPage', () => {
  it('lista código, nome, setor, revisão, status e data de aprovação', () => {
    render(<FichasPage />);
    expect(screen.getByText('PROT-001')).toBeInTheDocument();
    expect(screen.getByText('Cozinha quente')).toBeInTheDocument();
    expect(screen.getByText('v1')).toBeInTheDocument();
    expect(screen.getByText('Aprovada')).toBeInTheDocument();
    expect(screen.getByText('12/12/2026')).toBeInTheDocument();
    expect(screen.getByText('Sem revisão')).toBeInTheDocument();
  });

  it('filtra por nome ou código', () => {
    render(<FichasPage />);
    fireEvent.change(screen.getByPlaceholderText('Buscar por nome ou código'), {
      target: { value: 'molho' },
    });
    expect(screen.queryByText('PROT-001')).not.toBeInTheDocument();
    expect(screen.getByText('MOLHO-001')).toBeInTheDocument();
  });

  it('navega para o detalhe ao abrir e para a cópia ao duplicar', () => {
    render(<FichasPage />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Abrir' })[0]);
    expect(mockPush).toHaveBeenCalledWith('/fichas/s1');
    fireEvent.click(screen.getAllByRole('button', { name: 'Duplicar' })[0]);
    expect(mockPush).toHaveBeenCalledWith('/fichas/nova?copiar=s1');
  });

  it('pede confirmação antes de desativar', () => {
    render(<FichasPage />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Desativar' })[0]);
    expect(screen.getByText('Desativar ficha?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(mockDeactivate).toHaveBeenCalledWith('s1');
  });

  it('inclui inativas quando o filtro é desligado', () => {
    render(<FichasPage />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mostrar inativas' }));
    expect((useTechnicalSheets as jest.Mock).mock.calls.at(-1)?.[0]).toEqual({ isActive: undefined });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- sheet-status fichas/page`
Expected: FAIL — módulos/rotas inexistentes.

- [ ] **Step 3: Implement**

Página: título "Fichas Técnicas", botão "Nova ficha" → `/fichas/nova`, input de busca (`placeholder="Buscar por nome ou código"`), checkbox "Mostrar inativas", tabela com colunas Código, Nome, Setor, Revisão (`v{n}` ou `Sem revisão`), Status (`<Badge>` com `revisionStatusLabel`) e Aprovada em (`format(new Date(approvedAt), 'dd/MM/yyyy')` de `date-fns`, ou `—`). Filtro de texto é local sobre `code` e `name` (case-insensitive). `useTechnicalSheets({ isActive: mostrarInativas ? undefined : true })`.

`ConfirmDialog` usa `Dialog`/`DialogContent` + `DialogTitle`/`DialogDescription` + botões "Cancelar" e `confirmLabel`; é reutilizado na Task 9.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- sheet-status fichas/page`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/sheet-status.ts src/lib/sheet-status.test.ts src/components/confirm-dialog.tsx "src/app/(admin)/fichas/page.tsx" "src/app/(admin)/fichas/page.test.tsx"
git commit -m "feat(fichas): add technical sheet list page"
```

---

### Task 6: `/fichas/nova` — criar do zero ou copiando uma ficha

**Files:**
- Create: `src/lib/copy-sheet.ts`
- Create: `src/lib/copy-sheet.test.ts`
- Create: `src/app/(admin)/fichas/nova/page.tsx`
- Create: `src/app/(admin)/fichas/nova/components/copy-source-note.tsx`
- Test: `src/app/(admin)/fichas/nova/page.test.tsx`

**Interfaces:**
- Consumes: `useCreateTechnicalSheet`, `useTechnicalSheet`, `useTechnicalSheetRevision`, `useRouter`, `useSearchParams`, `next/link`.
- Produces:
  - `buildCopyPayload(sheet: TechnicalSheetDetail, revision: TechnicalSheetRevision): { code: string; name: string; revision: RevisionPayload }` — `code` = `` `${sheet.code}-COPIA` ``, `name` = `` `${sheet.name} (cópia)` ``, `revision.changeReason` = `` `Cópia de ${sheet.code} (revisão ${revision.revisionNumber})` ``, conteúdo sem ids.
  - Página `/fichas/nova?copiar=<sheetId>`.

- [ ] **Step 1: Write the failing tests**

`src/lib/copy-sheet.test.ts`:

```ts
import { buildCopyPayload } from './copy-sheet';
import type { TechnicalSheetDetail, TechnicalSheetRevision } from '@/types/technical-sheet';

const sheet = { id: 's1', code: 'PROT-001', name: 'Peito de frango desfiado' } as TechnicalSheetDetail;
const revision = {
  id: 'r1', revisionNumber: 1, status: 'APPROVED', yieldWeight: 3.6, yieldUnit: 'KG',
  standardPortion: 150, portionUnit: 'G', plannedPortions: 24, leftoverPolicy: 'ALL_TO_PORTIONS',
  packagingCost: null, otherCosts: null,
  items: [{ id: 'i1', revisionId: 'r1', sortOrder: 0, kind: 'INGREDIENT', ingredientId: 'ing-1', subrecipeRevisionId: null, base: 'PC', quantity: 3.6, unit: 'KG', fc: 1.1, fco: 0.72, notes: null }],
  steps: [{ id: 'p1', revisionId: 'r1', sortOrder: 0, procedure: 'Cozinhar, resfriar e desfiar', parameter: null, controlPoint: 'Temperatura interna', criterion: '≥ 74 °C', responsible: null, equipment: null, notes: null }],
  allergens: [],
} as TechnicalSheetRevision;

describe('buildCopyPayload', () => {
  it('sugere código e nome de cópia', () => {
    const payload = buildCopyPayload(sheet, revision);
    expect(payload.code).toBe('PROT-001-COPIA');
    expect(payload.name).toBe('Peito de frango desfiado (cópia)');
  });

  it('copia conteúdo sem ids de linha', () => {
    const payload = buildCopyPayload(sheet, revision);
    expect(payload.revision.changeReason).toBe('Cópia de PROT-001 (revisão 1)');
    expect(payload.revision.plannedPortions).toBe(24);
    expect(payload.revision.items).toEqual([
      { kind: 'INGREDIENT', ingredientId: 'ing-1', base: 'PC', quantity: 3.6, unit: 'KG', fc: 1.1, fco: 0.72 },
    ]);
    expect(payload.revision.steps).toEqual([
      { sortOrder: 0, procedure: 'Cozinhar, resfriar e desfiar', controlPoint: 'Temperatura interna', criterion: '≥ 74 °C' },
    ]);
  });
});
```

`src/app/(admin)/fichas/nova/page.test.tsx`:

```tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import NovaFichaPage from './page';
import {
  useCreateTechnicalSheet,
  useTechnicalSheet,
  useTechnicalSheetRevision,
} from '@/hooks/use-technical-sheets';
import { useRouter, useSearchParams } from 'next/navigation';

jest.mock('@/hooks/use-technical-sheets');
jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}));

const mockPush = jest.fn();
const mockCreate = jest.fn();

const approved = {
  id: 'r1', revisionNumber: 1, status: 'APPROVED', yieldWeight: 3.6, yieldUnit: 'KG',
  standardPortion: 150, portionUnit: 'G', plannedPortions: 24, leftoverPolicy: 'ALL_TO_PORTIONS',
  packagingCost: null, otherCosts: null, items: [], steps: [], allergens: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
  (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams(''));
  (useCreateTechnicalSheet as jest.Mock).mockReturnValue({ mutateAsync: mockCreate, isPending: false });
  (useTechnicalSheet as jest.Mock).mockReturnValue({ data: undefined });
  (useTechnicalSheetRevision as jest.Mock).mockReturnValue({ data: undefined });
});

describe('NovaFichaPage', () => {
  it('cria ficha do zero e abre o editor da primeira revisão', async () => {
    mockCreate.mockResolvedValueOnce({ id: 's9', revisions: [{ id: 'r9' }] });
    render(<NovaFichaPage />);
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'PROT-002' } });
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Molho' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar ficha' }));
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith({ code: 'PROT-002', name: 'Molho', revision: {} }),
    );
    expect(mockPush).toHaveBeenCalledWith('/fichas/s9/revisoes/r9');
  });

  it('copia a última revisão aprovada quando vem ?copiar=', async () => {
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams('copiar=s1'));
    (useTechnicalSheet as jest.Mock).mockReturnValue({
      data: {
        id: 's1', code: 'PROT-001', name: 'Peito de frango desfiado',
        revisions: [{ id: 'r2', revisionNumber: 2, status: 'DRAFT' }, approved],
      },
    });
    (useTechnicalSheetRevision as jest.Mock).mockReturnValue({ data: approved });
    mockCreate.mockResolvedValueOnce({ id: 's9', revisions: [{ id: 'r9' }] });

    render(<NovaFichaPage />);
    await waitFor(() => expect(screen.getByLabelText('Código')).toHaveValue('PROT-001-COPIA'));
    fireEvent.click(screen.getByRole('button', { name: 'Criar ficha' }));
    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'PROT-001-COPIA', name: 'Peito de frango desfiado (cópia)' }),
      ),
    );
    expect((useTechnicalSheetRevision as jest.Mock)).toHaveBeenLastCalledWith('s1', 'r1');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- copy-sheet "fichas/nova"`
Expected: FAIL.

- [ ] **Step 3: Implement**

Página client, export default envolvendo o conteúdo em `<Suspense fallback={<p className="p-6 text-gray-500">Carregando...</p>}>` (obrigatório para `useSearchParams` no build).

Campos do cabeçalho: `Código` e `Nome` (obrigatórios, `<Label>` + `<Input>`), `Nome comercial`, `Categoria`, `Setor` (opcionais). Em modo cópia, carrega a ficha, escolhe a revisão `APPROVED` de maior `revisionNumber` (ignora DRAFT mais nova), busca o conteúdo e preenche código/nome. `copy-source-note.tsx` mostra "Copiado de PROT-001 — revisão 1" com link para `/fichas/s1`.

Submit: monta o payload com `code` e `name` **trimados**, inclui `commercialName`/`category`/`sector` só quando não vazios (string trimada; campo vazio é omitido, nunca enviado como `''`) e `mutateAsync({ code, name, ...opcionais, revision })`; depois `router.push(\`/fichas/${created.id}/revisoes/${created.revisions[0].id}\`)`. Erro de código duplicado (`409`) aparece em texto acima do botão, sem perder os campos.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- copy-sheet "fichas/nova"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/copy-sheet.ts src/lib/copy-sheet.test.ts "src/app/(admin)/fichas/nova"
git commit -m "feat(fichas): add sheet creation with copy from existing"
```

---

### Task 7: Editor de rascunho — formulação, rendimento, totais ao vivo e salvar

**Files:**
- Create: `src/lib/number.ts`, `src/lib/number.test.ts`
- Create: `src/lib/sheet-payload.ts`, `src/lib/sheet-payload.test.ts`
- Create: `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/page.tsx`
- Create: `.../components/draft-editor.tsx`
- Create: `.../components/formulation-tab.tsx`
- Create: `.../components/yield-tab.tsx`
- Create: `.../components/totals-footer.tsx`
- Create: `.../components/ingredient-select.tsx`
- Test: `.../components/draft-editor.test.tsx`

**Interfaces:**
- Consumes: `useTechnicalSheetRevision`, `useUpdateRevision`, `useSheetTotals`, `useIngredients`, `next/navigation` `useRouter`, tipos da Task 1/2/3.
- Produces:
  - `parseDecimal(value: string): number | undefined` — aceita vírgula, retorna `undefined` para vazio/NaN.
  - `formatBRL(value: number | null): string` — `R$ 72,00`; `null` → `—`.
  - `formatQuantity(value: number | null, unit: Unit): string` — `3,6 kg`, `150 g`, `2 un`.
  - `interface DraftState` (todos os numéricos como `string`, `items/steps/allergens` como arrays de rascunho).
  - `interface DraftItem`, `DraftStep`, `DraftAllergen` (formas de rascunho, com strings; `DraftStep` = `procedure/parameter/controlPoint/criterion/responsible/equipment/notes`, `DraftAllergen` = `name/crossContaminationRisk/notes`).
  - `DraftEditor({ sheetId, revisionId }: { sheetId: string; revisionId: string })`
  - `emptyDraft(): DraftState`
  - `draftFromRevision(revision: TechnicalSheetRevision): DraftState`
  - `buildRevisionPayload(draft: DraftState): RevisionPayload`
  - `TotalsFooter({ totals, isCalculating, error }: { totals: SheetTotals | null; isCalculating: boolean; error: string | null })`

- [ ] **Step 1: Write the failing tests**

`src/lib/number.test.ts`:

```ts
import { formatBRL, formatQuantity, parseDecimal } from './number';

describe('parseDecimal', () => {
  it('aceita vírgula e ponto', () => {
    expect(parseDecimal('1,25')).toBe(1.25);
    expect(parseDecimal('1.25')).toBe(1.25);
    expect(parseDecimal('3')).toBe(3);
  });
  it('retorna undefined para vazio ou inválido', () => {
    expect(parseDecimal('')).toBeUndefined();
    expect(parseDecimal('abc')).toBeUndefined();
  });
});

describe('formatBRL / formatQuantity', () => {
  it('formata dinheiro e quantidade', () => {
    expect(formatBRL(72)).toBe('R$ 72,00');
    expect(formatBRL(null)).toBe('—');
    expect(formatQuantity(3.6, 'KG')).toBe('3,6 kg');
    expect(formatQuantity(150, 'G')).toBe('150 g');
    expect(formatQuantity(2, 'UN')).toBe('2 un');
  });
});
```

`src/lib/sheet-payload.test.ts`:

```ts
import { buildRevisionPayload, draftFromRevision, emptyDraft } from './sheet-payload';

describe('buildRevisionPayload', () => {
  it('converte strings em números e omite campos vazios', () => {
    const draft = {
      ...emptyDraft(),
      yieldWeight: '3,6', plannedPortions: '24', standardPortion: '150',
      packagingCost: '', otherCosts: '0,50',
      items: [{
        kind: 'INGREDIENT' as const, ingredientId: 'ing-1', subrecipeRevisionId: null,
        base: 'PC' as const, quantity: '1,25', unit: 'KG' as const, fc: '1,1', fco: '', notes: '',
      }],
    };
    expect(buildRevisionPayload(draft)).toEqual({
      yieldWeight: 3.6, plannedPortions: 24, standardPortion: 150, otherCosts: 0.5,
      items: [{ kind: 'INGREDIENT', ingredientId: 'ing-1', base: 'PC', quantity: 1.25, unit: 'KG', fc: 1.1 }],
    });
  });
});

describe('draftFromRevision', () => {
  it('reidrata números com vírgula a partir da revisão', () => {
    const draft = draftFromRevision({
      yieldWeight: 3.6, standardPortion: 150, plannedPortions: 24,
      items: [{ id: 'i1', revisionId: 'r1', sortOrder: 0, kind: 'INGREDIENT', ingredientId: 'ing-1',
        subrecipeRevisionId: null, base: 'PC', quantity: 3.6, unit: 'KG', fc: 1.1, fco: 0.72, notes: null }],
      steps: [], allergens: [],
    } as unknown as TechnicalSheetRevision);
    expect(draft.yieldWeight).toBe('3,6');
    expect(draft.items[0].quantity).toBe('3,6');
    expect(draft.items[0].fco).toBe('0,72');
  });
});
```

`draft-editor.test.tsx` (mocka os hooks; a página passa `sheetId`/`revisionId` como props, então o teste renderiza `DraftEditor` direto e só precisa de `useRouter`):

```tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import DraftEditor from './draft-editor';
import { useTechnicalSheetRevision, useUpdateRevision } from '@/hooks/use-technical-sheets';
import { useSheetTotals } from '@/hooks/use-sheet-totals';
import { useIngredients } from '@/hooks/use-ingredients';
import { useRouter } from 'next/navigation';

jest.mock('@/hooks/use-technical-sheets');
jest.mock('@/hooks/use-sheet-totals');
jest.mock('@/hooks/use-ingredients');
jest.mock('next/navigation', () => ({ useRouter: jest.fn() }));

const mockReplace = jest.fn();
const mockSave = jest.fn();

const draftRevision = {
  id: 'r1', sheetId: 's1', revisionNumber: 2, status: 'DRAFT',
  yieldWeight: 3.6, yieldUnit: 'KG', standardPortion: 150, portionUnit: 'G', plannedPortions: 24,
  leftoverPolicy: 'ALL_TO_PORTIONS', packagingCost: null, otherCosts: null,
  items: [{ id: 'i1', revisionId: 'r1', sortOrder: 0, kind: 'INGREDIENT', ingredientId: 'ing-1',
    subrecipeRevisionId: null, base: 'PC', quantity: 3.6, unit: 'KG', fc: 1.1, fco: 0.72, notes: null }],
  steps: [], allergens: [],
};

const totals = {
  targetUseful: 3.6, scale: 1, yieldWeight: 3.6, yieldUnit: 'KG', standardPortion: 150,
  portionUnit: 'G', plannedPortions: 24, leftover: 0, costTotal: 72, costComplete: true,
  costPerPortion: 3, purchaseNeeds: [], missingPrices: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ replace: mockReplace, push: jest.fn() });
  (useTechnicalSheetRevision as jest.Mock).mockReturnValue({ data: draftRevision, isLoading: false });
  (useUpdateRevision as jest.Mock).mockReturnValue({ mutateAsync: mockSave, isPending: false });
  (useSheetTotals as jest.Mock).mockReturnValue({ totals, isCalculating: false, error: null });
  (useIngredients as jest.Mock).mockReturnValue({ data: [{ id: 'ing-1', name: 'Frango inteiro', unit: 'KG', isActive: true }] });
});

describe('DraftEditor', () => {
  it('mostra totais do servidor no rodapé', () => {
    render(<DraftEditor sheetId="s1" revisionId="r1" />);
    expect(screen.getByText('R$ 72,00')).toBeInTheDocument();
    expect(screen.getByText('R$ 3,00')).toBeInTheDocument();
  });

  it('avisa preço ausente sem esconder os totais', () => {
    (useSheetTotals as jest.Mock).mockReturnValue({
      totals: { ...totals, costComplete: false, missingPrices: ['Frango inteiro'] },
      isCalculating: false, error: null,
    });
    render(<DraftEditor sheetId="s1" revisionId="r1" />);
    expect(screen.getByText('Custo incompleto — preço ausente: Frango inteiro')).toBeInTheDocument();
  });

  it('mostra erro de unidade e mantém os últimos totais', () => {
    (useSheetTotals as jest.Mock).mockReturnValue({
      totals, isCalculating: false, error: 'Unidades incompatíveis',
    });
    render(<DraftEditor sheetId="s1" revisionId="r1" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Unidades incompatíveis');
    expect(screen.getByText('R$ 72,00')).toBeInTheDocument();
  });

  it('salva o rascunho com a quantidade digitada com vírgula', async () => {
    render(<DraftEditor sheetId="s1" revisionId="r1" />);
    fireEvent.change(screen.getByLabelText('Quantidade 1'), { target: { value: '1,25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockSave.mock.calls[0][0].items[0].quantity).toBe(1.25);
  });

  it('oferece cadastro de insumo em nova aba para não perder o rascunho', () => {
    render(<DraftEditor sheetId="s1" revisionId="r1" />);
    const link = screen.getByRole('link', { name: 'Cadastrar insumo' });
    expect(link).toHaveAttribute('href', '/ingredients');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it('redireciona revisão não-rascunho para o detalhe', () => {
    (useTechnicalSheetRevision as jest.Mock).mockReturnValue({
      data: { ...draftRevision, status: 'APPROVED' }, isLoading: false,
    });
    render(<DraftEditor sheetId="s1" revisionId="r1" />);
    expect(mockReplace).toHaveBeenCalledWith('/fichas/s1');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- number sheet-payload draft-editor`
Expected: FAIL.

- [ ] **Step 3: Implement**

`sheet-payload.ts`:
```ts
export interface DraftItem { kind: SheetItemKind; ingredientId: string | null; subrecipeRevisionId: string | null; base: MeasurementBase; quantity: string; unit: Unit; fc: string; fco: string; notes: string }
export interface DraftState { yieldWeight: string; yieldUnit: Unit; standardPortion: string; portionUnit: Unit; plannedPortions: string; leftoverPolicy: LeftoverPolicy; packagingCost: string; otherCosts: string; items: DraftItem[]; steps: DraftStep[]; allergens: DraftAllergen[] }
```
`buildRevisionPayload` sempre envia `yieldUnit`, `portionUnit` e `leftoverPolicy`; envia numéricos só quando `parseDecimal` devolve número; item envia `sortOrder: index` e só o id do tipo correspondente (`ingredientId` ou `subrecipeRevisionId`).

Página `revisoes/[revisionId]/page.tsx`: client, lê `useParams<{ id: string; revisionId: string }>()` e renderiza `<DraftEditor sheetId={id} revisionId={revisionId} />`.

`DraftEditor`: carrega revisão, `draftFromRevision` em `useState` quando os dados chegam; `payload = useMemo(() => buildRevisionPayload(draft), [draft])`; `useSheetTotals(payload)`; se `revision.status !== 'DRAFT'` → `router.replace(\`/fichas/${sheetId}\`)` e retorna `null`. Cabeçalho "Revisão {n} — rascunho", abas "Formulação" e "Rendimento", rodapé fixo (`sticky bottom-0`) com `TotalsFooter`, botão "Salvar rascunho" e texto "Rascunho salvo" após sucesso.

`formulation-tab.tsx`: uma linha por item com `ingredient-select` (Select com `aria-label={\`Insumo ${i + 1}\`}`), `aria-label={\`Base ${i + 1}\`}`, `aria-label={\`Quantidade ${i + 1}\`}` (`inputMode="decimal"`), `aria-label={\`Unidade ${i + 1}\`}`, `aria-label={\`FC ${i + 1}\`}`, `aria-label={\`FCo ${i + 1}\`}`, botão "Remover item {n}" e "Adicionar item". Link "Cadastrar insumo" (`href="/ingredients"`, `target="_blank"`, `rel="noreferrer"`).

`yield-tab.tsx`: rendimento + unidade, porção padrão + unidade, porções previstas, política de sobra (Select com rótulos `Tudo em porções`, `Sobra separada`, `Descontar do custo`).

`totals-footer.tsx`: "Rendimento útil", "Escala", "Custo total", "Custo por porção", "Sobra", mais `role="alert"` para `error` e aviso âmbar `Custo incompleto — preço ausente: {nomes}` quando `costComplete === false`. Indicador "calculando…" quando `isCalculating` (sem esconder números).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- number sheet-payload draft-editor`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/lib/number.ts" "src/lib/number.test.ts" "src/lib/sheet-payload.ts" "src/lib/sheet-payload.test.ts" "src/app/(admin)/fichas/[id]/revisoes/[revisionId]"
git commit -m "feat(fichas): add draft editor with live totals"
```

---

### Task 8: Editor — subreceita, processo, alergênicos e custos

**Files:**
- Create: `.../components/subrecipe-select.tsx`
- Create: `.../components/process-tab.tsx`
- Create: `.../components/costs-tab.tsx`
- Modify: `.../components/draft-editor.tsx`, `.../components/formulation-tab.tsx`
- Test: `.../components/subrecipe-select.test.tsx`
- Test: `.../components/draft-editor.test.tsx` (append)

**Interfaces:**
- Consumes: `useTechnicalSheets`, `useTechnicalSheetRevisions`, `useSheetTotals`.
- Produces:
  - `SubrecipeSelect({ value, onChange }: { value: string | null; onChange: (revisionId: string | null) => void })` — Select de ficha + Select de revisão aprovada (`v{n}`, sufixo `(substituída)` quando `supersededAt`).
  - `DraftStep`, `DraftAllergen` já vêm da Task 7; esta task só liga a UI deles.
  - `CostsTab({ draft, onChange, totals }: { draft: DraftState; onChange: (next: DraftState) => void; totals: SheetTotals | null })`.
  - `ProcessTab({ draft, onChange }: { draft: DraftState; onChange: (next: DraftState) => void })`.

- [ ] **Step 1: Write the failing tests**

`subrecipe-select.test.tsx`:

```tsx
import { render, screen, fireEvent } from '@testing-library/react';
import { SubrecipeSelect } from './subrecipe-select';
import { useTechnicalSheets, useTechnicalSheetRevisions } from '@/hooks/use-technical-sheets';

jest.mock('@/hooks/use-technical-sheets');

beforeEach(() => {
  jest.clearAllMocks();
  (useTechnicalSheets as jest.Mock).mockReturnValue({
    data: [{ id: 's1', code: 'PROT-001', name: 'Peito de frango desfiado', isActive: true, latestRevision: null }],
  });
  (useTechnicalSheetRevisions as jest.Mock).mockReturnValue({
    data: [
      { id: 'r2', revisionNumber: 2, status: 'DRAFT', supersededAt: null },
      { id: 'r1', revisionNumber: 1, status: 'APPROVED', supersededAt: null },
    ],
  });
});

describe('SubrecipeSelect', () => {
  it('lista só revisões aprovadas e devolve o id escolhido', () => {
    const onChange = jest.fn();
    render(<SubrecipeSelect value={null} onChange={onChange} />);
    fireEvent.click(screen.getByLabelText('Ficha da subreceita'));
    fireEvent.click(screen.getByText('PROT-001 — Peito de frango desfiado'));
    fireEvent.click(screen.getByLabelText('Revisão da subreceita'));
    expect(screen.queryByText('v2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('v1'));
    expect(onChange).toHaveBeenCalledWith('r1');
  });
});
```

Append em `draft-editor.test.tsx`:

```tsx
it('adiciona etapa de processo e envia no rascunho', async () => {
  render(<DraftEditor sheetId="s1" revisionId="r1" />);
  fireEvent.click(screen.getByRole('tab', { name: 'Processo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar etapa' }));
  fireEvent.change(screen.getByLabelText('Procedimento 1'), { target: { value: 'Refrigerar' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0].steps).toEqual([{ sortOrder: 0, procedure: 'Refrigerar' }]);
});

it('adiciona alergênico com risco de contaminação', async () => {
  render(<DraftEditor sheetId="s1" revisionId="r1" />);
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar alergênico' }));
  fireEvent.change(screen.getByLabelText('Alergênico 1'), { target: { value: 'Leite' } });
  fireEvent.click(screen.getByLabelText('Risco de contaminação cruzada 1'));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0].allergens).toEqual([{ name: 'Leite', crossContaminationRisk: true }]);
});

it('envia embalagem e outros custos', async () => {
  render(<DraftEditor sheetId="s1" revisionId="r1" />);
  fireEvent.click(screen.getByRole('tab', { name: 'Custos' }));
  fireEvent.change(screen.getByLabelText('Embalagem'), { target: { value: '5,50' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0].packagingCost).toBe(5.5);
});
```

Append em `src/lib/sheet-payload.test.ts`:

```ts
it('envia item de subreceita sem ingredientId', () => {
  const draft = {
    ...emptyDraft(),
    items: [{
      kind: 'SUBRECIPE' as const, ingredientId: null, subrecipeRevisionId: 'r1',
      base: 'PB' as const, quantity: '1', unit: 'KG' as const, fc: '', fco: '', notes: '',
    }],
  };
  expect(buildRevisionPayload(draft).items).toEqual([
    { kind: 'SUBRECIPE', subrecipeRevisionId: 'r1', base: 'PB', quantity: 1, unit: 'KG' },
  ]);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- subrecipe-select sheet-payload draft-editor`
Expected: FAIL.

- [ ] **Step 3: Implement**

`SubrecipeSelect` usa `useTechnicalSheets({ isActive: true })` e, ao escolher ficha, `useTechnicalSheetRevisions(sheetId)` filtrando `status === 'APPROVED'`; se a ficha escolhida não tiver revisão aprovada, mostra "Nenhuma revisão aprovada". Rótulo do Select de ficha: `` `${code} — ${name}` ``.

`formulation-tab`: quando o tipo do item é `SUBRECIPE`, mostra `SubrecipeSelect`; abaixo da lista, seção "Alergênicos" com `aria-label={\`Alergênico ${n}\`}`, checkbox `Risco de contaminação cruzada ${n}` e "Adicionar alergênico" (não envia `sourceItemId`: os itens são recriados a cada save).

`process-tab`: lista de etapas com `Procedimento ${n}` (obrigatório), `Parâmetro ${n}`, `Ponto de controle ${n}`, `Critério ${n}`, `Responsável ${n}`, `Equipamento ${n}`; `sortOrder` = índice.

`costs-tab`: `Embalagem` e `Outros custos` (`inputMode="decimal"`), tabela "Necessidade de compra" (`ingredientName` + `formatQuantity`) e lista de preços ausentes.

`draft-editor`: abas passam a ser "Formulação", "Processo", "Rendimento", "Custos"; todas as abas ficam montadas (histórico de estado no pai), só a ativa visível.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- subrecipe-select sheet-payload draft-editor`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/fichas/[id]/revisoes/[revisionId]"
git commit -m "feat(fichas): add subrecipe, process, allergen and cost editors"
```

---

### Task 9: `/fichas/[id]` — detalhe, aprovação, nova revisão e CSV

**Files:**
- Create: `src/app/(admin)/fichas/[id]/page.tsx`
- Create: `src/app/(admin)/fichas/[id]/components/revision-view.tsx`
- Create: `src/app/(admin)/fichas/[id]/components/approve-dialog.tsx`
- Create: `src/app/(admin)/fichas/[id]/components/new-revision-dialog.tsx`
- Test: `src/app/(admin)/fichas/[id]/page.test.tsx`

**Interfaces:**
- Consumes: `useTechnicalSheet`, `useRevisionTotals`, `useSubmitRevision`, `useApproveRevision`, `useCreateRevision`, `useExportRevisionCsv`, `useDeactivateTechnicalSheet`, `ConfirmDialog`, `revisionStatusLabel`, `formatBRL`, `formatQuantity`.
- Produces:
  - `RevisionView({ revision, totals, revisions }: { revision: TechnicalSheetRevision; totals: SheetTotals | null; revisions: TechnicalSheetRevision[] })` — abas somente leitura "Formulação", "Processo", "Rendimento", "Custos", "Histórico".
  - `ApproveDialog({ open, revisionNumber, changeReason, onConfirm, onOpenChange })` — título `Aprovar revisão {n}?`, texto "A revisão aprovada atual será substituída.", botões "Cancelar" / "Confirmar aprovação".
  - `NewRevisionDialog({ open, onCreate, onOpenChange })` — campo `Motivo da revisão` (obrigatório), botão "Criar revisão".

- [ ] **Step 1: Write the failing test**

`src/app/(admin)/fichas/[id]/page.test.tsx`:

```tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import FichaDetalhePage from './page';
import {
  useTechnicalSheet, useSubmitRevision, useApproveRevision, useCreateRevision,
  useExportRevisionCsv, useDeactivateTechnicalSheet,
} from '@/hooks/use-technical-sheets';
import { useRevisionTotals } from '@/hooks/use-sheet-totals';
import { useParams, useRouter } from 'next/navigation';

jest.mock('@/hooks/use-technical-sheets');
jest.mock('@/hooks/use-sheet-totals');
jest.mock('next/navigation', () => ({ useParams: jest.fn(), useRouter: jest.fn() }));

const mockPush = jest.fn();
const mutations = {
  submit: jest.fn(), approve: jest.fn(), createRevision: jest.fn(),
  exportCsv: jest.fn(), deactivate: jest.fn(),
};

const revision = (status: string, overrides: Record<string, unknown> = {}) => ({
  id: 'r1', sheetId: 's1', revisionNumber: 1, status,
  yieldWeight: 3.6, yieldUnit: 'KG', standardPortion: 150, portionUnit: 'G', plannedPortions: 24,
  leftoverPolicy: 'ALL_TO_PORTIONS', packagingCost: null, otherCosts: null,
  changeReason: 'Versão inicial', approvedAt: null, supersededAt: null,
  items: [], steps: [], allergens: [],
  ...overrides,
});

const sheet = (current: ReturnType<typeof revision>) => ({
  id: 's1', code: 'PROT-001', name: 'Peito de frango desfiado', isActive: true,
  revisions: [current, revision('APPROVED', { id: 'r0', revisionNumber: 0 })],
});

beforeEach(() => {
  jest.clearAllMocks();
  (useParams as jest.Mock).mockReturnValue({ id: 's1' });
  (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
  (useRevisionTotals as jest.Mock).mockReturnValue({
    data: { targetUseful: 3.6, scale: 1, yieldWeight: 3.6, yieldUnit: 'KG', standardPortion: 150,
      portionUnit: 'G', plannedPortions: 24, leftover: 0, costTotal: 72, costComplete: true,
      costPerPortion: 3, purchaseNeeds: [], missingPrices: [] },
  });
  (useSubmitRevision as jest.Mock).mockReturnValue({ mutateAsync: mutations.submit, isPending: false });
  (useApproveRevision as jest.Mock).mockReturnValue({ mutateAsync: mutations.approve, isPending: false });
  (useCreateRevision as jest.Mock).mockReturnValue({ mutateAsync: mutations.createRevision, isPending: false });
  (useExportRevisionCsv as jest.Mock).mockReturnValue({ mutateAsync: mutations.exportCsv, isPending: false });
  (useDeactivateTechnicalSheet as jest.Mock).mockReturnValue({ mutate: mutations.deactivate });
});

describe('FichaDetalhePage', () => {
  it('mostra a revisão aprovada somente leitura com criar nova revisão', () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({ data: sheet(revision('APPROVED')), isLoading: false });
    render(<FichaDetalhePage />);
    expect(screen.getByText('Aprovada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Criar nova revisão' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar rascunho' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar rascunho' })).not.toBeInTheDocument();
  });

  it('em rascunho oferece editar e enviar para revisão', async () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({ data: sheet(revision('DRAFT')), isLoading: false });
    render(<FichaDetalhePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Editar rascunho' }));
    expect(mockPush).toHaveBeenCalledWith('/fichas/s1/revisoes/r1');
    fireEvent.click(screen.getByRole('button', { name: 'Enviar para revisão' }));
    await waitFor(() => expect(mutations.submit).toHaveBeenCalledWith({ sheetId: 's1', revisionId: 'r1' }));
  });

  it('aprova com confirmação', async () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({
      data: sheet(revision('IN_REVIEW', {
        items: [{ id: 'i1', kind: 'INGREDIENT', ingredientId: 'ing-1', base: 'PC', quantity: 3.6, unit: 'KG', fc: 1.1, fco: 0.72 }],
      })),
      isLoading: false,
    });
    render(<FichaDetalhePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    expect(screen.getByText('Aprovar revisão 1?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar aprovação' }));
    await waitFor(() => expect(mutations.approve).toHaveBeenCalledWith({ sheetId: 's1', revisionId: 'r1' }));
  });

  it('bloqueia aprovação sem itens', () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({ data: sheet(revision('IN_REVIEW')), isLoading: false });
    render(<FichaDetalhePage />);
    expect(screen.getByRole('button', { name: 'Aprovar' })).toBeDisabled();
    expect(screen.getByText('Adicione ao menos um item para aprovar')).toBeInTheDocument();
  });

  it('mostra a recusa do backend ao aprovar', async () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({
      data: sheet(revision('IN_REVIEW', {
        items: [{ id: 'i1', kind: 'INGREDIENT', ingredientId: 'ing-1', base: 'PC', quantity: 3.6, unit: 'KG', fc: 1.1, fco: 0.72 }],
      })),
      isLoading: false,
    });
    mutations.approve.mockRejectedValueOnce({
      response: { data: { message: 'Porção padrão deve ser maior que zero' } },
    });
    render(<FichaDetalhePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Aprovar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar aprovação' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Porção padrão deve ser maior que zero'),
    );
  });

  it('cria nova revisão a partir da aprovada e abre o editor', async () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({ data: sheet(revision('APPROVED')), isLoading: false });
    mutations.createRevision.mockResolvedValueOnce({ id: 'r2' });
    render(<FichaDetalhePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Criar nova revisão' }));
    fireEvent.change(screen.getByLabelText('Motivo da revisão'), { target: { value: 'Ajuste de rendimento' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar revisão' }));
    await waitFor(() =>
      expect(mutations.createRevision).toHaveBeenCalledWith({ sheetId: 's1', changeReason: 'Ajuste de rendimento' }),
    );
    expect(mockPush).toHaveBeenCalledWith('/fichas/s1/revisoes/r2');
  });

  it('exporta CSV com nome do código e da revisão', () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({ data: sheet(revision('APPROVED')), isLoading: false });
    render(<FichaDetalhePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    expect(mutations.exportCsv).toHaveBeenCalledWith({
      sheetId: 's1', revisionId: 'r1', filename: 'PROT-001-r1.csv',
    });
  });

  it('mostra o histórico de revisões', () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({
      data: sheet(revision('APPROVED', { changeReason: 'Versão inicial (exemplo dos documentos)' })),
      isLoading: false,
    });
    render(<FichaDetalhePage />);
    fireEvent.click(screen.getByRole('tab', { name: 'Histórico' }));
    expect(screen.getByText('Versão inicial (exemplo dos documentos)')).toBeInTheDocument();
    expect(screen.getByText('v0')).toBeInTheDocument();
  });

  it('mostra ficha não encontrada em 404', () => {
    (useTechnicalSheet as jest.Mock).mockReturnValue({ data: undefined, isLoading: false, isError: true });
    render(<FichaDetalhePage />);
    expect(screen.getByText('Ficha não encontrada')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- "fichas/\[id\]/page"`
Expected: FAIL.

- [ ] **Step 3: Implement**

Página: `const { id } = useParams<{ id: string }>()`; `useTechnicalSheet(id)`; `current = sheet.revisions[0] ?? null`; `useRevisionTotals(id, current?.id ?? '')`. Se `isError` (404 de ficha de outro restaurante/inexistente) renderiza "Ficha não encontrada" com link "Voltar para fichas"; se `isLoading`, "Carregando...". Cabeçalho com código, nome, setor (`Badge` de ativo/inativo) e `revisionStatusLabel`. Ações por status:

- `DRAFT`: "Editar rascunho" (`push` para `.../revisoes/{id}`) e "Enviar para revisão".
- `IN_REVIEW`: "Aprovar" (abre `ApproveDialog`); fica desabilitado com o texto "Adicione ao menos um item para aprovar" quando `current.items.length === 0`. Falha da aprovação (`400` de `assertApprovable`) aparece em `role="alert"` acima das ações, com a mensagem do backend.
- `APPROVED`: "Criar nova revisão" (abre `NewRevisionDialog`; usa a revisão corrente, que pode estar substituída).
- Sempre: "Exportar CSV" (`filename: \`${sheet.code}-r${current.revisionNumber}.csv\``) e, se `isActive`, "Desativar ficha" (`ConfirmDialog`, depois `push('/fichas')`).
- Sem revisão (`revisions.length === 0`): texto "Sem revisões" e nenhuma ação de revisão.

`RevisionView` reproduz as abas em leitura: Formulação (tabela de itens com `ingredient.name` ou `subrecipeRevision.sheet.code`, base, `formatQuantity`, FC/FCo) + lista de alergênicos; Processo (etapas); Rendimento (rendimento útil, porção, porções, política); Custos (`formatBRL(costTotal)`, `formatBRL(costPerPortion)`, necessidades de compra, aviso de preço ausente); Histórico (tabela `v{n}`, `revisionStatusLabel`, motivo, `approvedAt` formatado com `date-fns`).

`ApproveDialog` mostra o `changeReason` da revisão como contexto. Depois de submit/approve/create, `invalidateQueries` já vem dos hooks; a página não navega exceto nos casos acima.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- "fichas/\[id\]/page"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/fichas/[id]"
git commit -m "feat(fichas): add sheet detail with approval and export"
```

---

## Verificação final

- [ ] `npm test` — toda a suíte verde (baseline do repo + testes novos).
- [ ] `npm run build` — build de produção limpo (pega `useSearchParams` sem `Suspense` e erros de tipo).
- [ ] `npm run lint` — sem novos erros.
- [ ] Smoke manual com backend em `:3001` (seed 1A) e `npm run dev`:
  1. login `chef@demo.com` / `chef123` → `/modulos` mostra "Chef" e o card "Fichas Técnicas".
  2. `/fichas` lista `PROT-001` com status "Aprovada".
  3. abrir `PROT-001`: abas mostram 3,6 kg / 24 × 150 g / custo total R$ 72,00 / R$ 3,00 por porção; "Exportar CSV" baixa `PROT-001-r1.csv` com `Ficha;PROT-001;...`.
  4. "Criar nova revisão" com motivo → editor abre v2 DRAFT, rodapé calcula ao vivo; alterar quantidade e ver os totais mudarem após ~400 ms.
  5. "Salvar rascunho" → recarregar a página e confirmar que os valores persistiram.
  6. voltar ao detalhe → "Enviar para revisão" → "Aprovar" → status "Aprovada (v2)" e v1 no histórico como "Substituída".
  7. abrir uma ficha inexistente (`/fichas/nao-existe`) → "Ficha não encontrada".
- [ ] Revisão final da branch contra o spec: rotas, abas, textos de status, aviso de preço ausente, imutabilidade da aprovada.
