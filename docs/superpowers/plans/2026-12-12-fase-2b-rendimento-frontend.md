# Rendimento (Fase 2B — Frontend) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar no `gercoz-frontend` o módulo `/rendimento` (fatores com homologação/ vigência, ensaios AF-R07 com agregado Σ e fator `MEASURED`) e a herança do FC/FCo homologado no editor de fichas, com política "manual só sem fator" e proveniência visível.

**Architecture:** Rotas em `src/app/(admin)/rendimento/**` (o layout `(admin)` já é acessível a ADMIN e CHEF), com abas Fatores e Ensaios. Toda leitura/escrita passa por hooks React Query novos em `src/hooks/use-yields.ts`, no padrão dos hooks existentes. Regras puras de fator (elegibilidade, herança, conflitos) vivem em `src/lib/yields.ts` e são testadas sem React. O editor de rascunho carrega os fatores `APPROVED` uma vez, exibe o valor herdado como somente leitura e bloqueia o salvamento quando há valor manual concorrendo com fator homologado; o backend continua sendo a autoridade final.

**Tech Stack:** Next 14 (App Router, client components), React 18, React Query 5, axios, react-hook-form + zod, Base UI (via `src/components/ui`), Tailwind, Jest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` (seções "Frontend", "Rendimento", "Regras e casos de borda", "Testes"; decisões 17, 25 e 26), lida junto com este plano.

**Repositório de trabalho:** `gercoz-frontend` (repo próprio). Este plano mora no `gercoz-backend` porque o spec mora lá, igual aos planos 1B e 2A. O backend da 2A já está em `main` e **não é alterado** por este plano. Todos os comandos (`npm test`, `npm run build`, commits) rodam em `gercoz-frontend/`.

## Global Constraints

- Escopo 2B é só `/rendimento` + herança no editor de fichas. Produção, lotes e desvios (fases 3–4) não entram; nenhum card "Produção" ou "Desvios".
- Nenhuma query envia `restaurantId`: o isolamento é do servidor. O front nunca aceita `restaurantId` como parâmetro de tela.
- Endpoints de rendimento são ADMIN/CHEF no backend; a UI não replica autorização, mas o card em `/modulos` só aparece para ADMIN e CHEF.
- A API devolve `Decimal` já convertido em número (interceptor global). `factor.value`, `trial.pb/pl/pc`, `aggregate.*` são `number`; nunca chamar `Number()` de novo nem tratar como string.
- Arredondamento só na exibição (`Intl`/`toLocaleString`); nenhum total de ficha é recalculado no cliente. O agregado AF-R07 é sempre calculado pelo servidor.
- Fator só vale se `status = APPROVED` **e** vigente (`validFrom` nulo ou ≤ agora, `validTo` nulo ou ≥ agora). `REFERENCE` e `MEASURED` aparecem como estimativa, nunca como herdados.
- FCo > 1 é válido; nada de clampar na exibição.
- Datas: `validFrom`/`performedFrom` viram início do dia local; `validTo`/`performedTo` viram fim do dia local; tudo enviado como ISO. `performedAt` do ensaio é instante exato.
- Alvos de toque ≥ 44 px (`h-11`/`h-12`/`h-14`), `inputMode="decimal"` nos campos numéricos, sem ação dependente de hover, responsivo para tablet.
- Mensagens de erro do backend são exibidas via `extractApiError`; nunca engolidas. Cópia em pt-BR.
- Nenhuma dependência de runtime nova; não mexer em `package.json`/`package-lock.json`.
- Não tocar em telas de produto/cardápio, nem no `package-lock.json` já modificado no checkout.
- Testes e build são os gates: `npm test` (baseline 34 suítes / 142 testes) e `npm run build` (que também typecheca). `npm run lint` deve sair com código 0; warnings pré-existentes são tolerados.

### Rulings desta fase (registrar no ledger ao executar)

1. **"Manual só sem fator" vale onde a herança automática existe.** O backend só herda FC em base PL/PC e FCo em base PC; logo, em PB (ambos) e em PL (FCo) o campo continua manual. O backend segue permissivo, mas a UI bloqueia o salvamento quando há valor manual concorrendo com fator elegível — sem descartar dado do usuário em silêncio.
2. **Valor herdado não é regravado como manual.** `SheetItem.factorId`/`fcoFactorId` presentes significam campo somente leitura; o payload omite `fc`/`fco` desse campo para o backend re-resolver o fator mais recente. Sem isso, salvar um rascunho converteria o herdado em `MANUAL`.
3. **`validFrom` = início do dia local; `validTo` = fim do dia local.** Enviar `2026-12-12` cru faria o fator vencer à meia-noite do próprio dia.
4. **O ensaio exige insumo na UI.** `sheetRevisionId`/`factorId` não são expostos na 2B; a rastreabilidade por ficha/lote fica para quando a bancada existir.
5. **Critérios vazios do agregado são omitidos**, nunca enviados como string vazia (o backend os ignora por falsy, o que ampliaria a coleta sem aviso).
6. **O tipo do fator medido começa em FCO**, com rótulos que mostram a fórmula (FC = ΣPB÷ΣPL, FCo = ΣPC÷ΣPL, global = ΣPC÷ΣPB).
7. **A lista de fatores resolve o nome do insumo no cliente** (`useIngredients()`), porque `GET /yields/factors` devolve só `ingredientId`. Nada de mudar o backend.
8. **"Fatores do insumo" abre em nova aba**, para não perder o rascunho não salvo do editor.
9. **`ConfirmDialog` ganha `confirmVariant`** (default `destructive`), para homologar sem pintar o botão de vermelho. Nenhum uso existente muda.
10. **Massas do ensaio são rotuladas em kg**; o modelo não guarda unidade e o cálculo é adimensional.

## Review Focus

1. **Rascunho herdado salvo como manual.** Um item com `factorId` que volta do servidor tem `fc` numérico; se o payload reenviar esse número, a proveniência vira `MANUAL` e o fator é esquecido. Teste na Task 5.
2. **Valor manual silenciosamente vencendo fator homologado.** Com fator elegível, digitar FC manual e salvar não pode passar; a tela avisa e oferece "Usar fator herdado". Teste na Task 5.
3. **Fator herdado desativado/vencido entre abrir e salvar.** O salvamento deve ser bloqueado com mensagem clara, não gravar `null` sem aviso. Teste na Task 5.
4. **Ensaio com data/hora sem fuso ou peso zero.** `datetime-local` precisa virar instante ISO; PB/PL/PC ≤ 0 não podem chamar a API. Teste na Task 4.
5. **Agregado com critério vazio ampliando a coleta.** Método/equipamento/ponto em branco devem ser omitidos do corpo; período deve respeitar início/fim do dia. Teste na Task 3.
6. **Homologação de fator medido com menos de 3 lotes.** O backend responde 400; o diálogo precisa permanecer aberto mostrando a mensagem. Teste na Task 2.

---

## File Structure

Criar:

- `src/types/yields.ts` — enums e tipos de fator, ensaio, agregado e payloads.
- `src/lib/datetime.ts` — conversões ISO ↔ input (date, datetime-local) e formatação pt-BR.
- `src/lib/yields.ts` — rótulos, formatação, elegibilidade, herança automática, conflitos de ficha e conversões do formulário de fator.
- `src/hooks/use-yields.ts` — leitura/escrita de fatores e ensaios + agregado.
- `src/components/ingredient-select.tsx` — movido do editor de fichas para uso compartilhado.
- `src/app/(admin)/rendimento/page.tsx` — shell com abas e filtro de insumo compartilhado.
- `src/app/(admin)/rendimento/components/factors-tab.tsx` — lista/filtros/ações de fatores.
- `src/app/(admin)/rendimento/components/factor-dialog.tsx` — criação/edição de fator.
- `src/app/(admin)/rendimento/components/trials-tab.tsx` — lista de ensaios.
- `src/app/(admin)/rendimento/components/aggregate-panel.tsx` — agregado AF-R07 + criar fator medido.
- `src/app/(admin)/rendimento/ensaios/novo/page.tsx` — registro mobile-first.
- `src/app/(admin)/rendimento/ensaios/novo/components/trial-form.tsx` — formulário do ensaio.

Modificar:

- `src/types/technical-sheet.ts` — `SheetItem.factorId/fcoFactorId/factorSource` e ids opcionais no payload.
- `src/lib/sheet-payload.ts` — flags de herança, conflitos e omissão de valores herdados.
- `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/{draft-editor,formulation-tab}.tsx` — herança, política manual, link para fatores.
- `src/app/(admin)/fichas/[id]/components/revision-view.tsx` — coluna de origem e link.
- `src/components/confirm-dialog.tsx` — `confirmVariant`.
- `src/app/modulos/page.tsx` + `page.test.tsx` — card "Rendimento".

Testes ao lado de cada arquivo de comportamento (Jest + Testing Library, mocks de hooks como nos testes existentes).

---

### Task 1: Tipos, datas, regras de fator e hooks

**Files:**
- Create: `src/types/yields.ts`
- Modify: `src/types/technical-sheet.ts`
- Create: `src/lib/datetime.ts`
- Test: `src/lib/datetime.test.ts`
- Create: `src/lib/yields.ts`
- Test: `src/lib/yields.test.ts`
- Create: `src/hooks/use-yields.ts`
- Test: `src/hooks/use-yields.test.tsx`
- Create: `src/components/ingredient-select.tsx` (move de `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/ingredient-select.tsx`)
- Modify: `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/formulation-tab.tsx` (import)

**Interfaces:**
- Consumes: `api` de `@/lib/api`, `parseDecimal` de `@/lib/number`, `Ingredient` de `@/hooks/use-ingredients`.
- Produces (usados pelas Tasks 2–6):
  - `type FactorKind = 'FC' | 'FCO' | 'GLOBAL'`
  - `type FactorStatus = 'REFERENCE' | 'MEASURED' | 'APPROVED' | 'INACTIVE'`
  - `interface YieldFactor` (campos do modelo; `value: number`, `sampleSize: number | null`, datas ISO em `string | null`)
  - `interface YieldTrial`, `interface FactorInput`, `interface TrialInput`, `interface AggregateCriteria`, `interface AggregatedTrials`, `interface MeasuredFactorInput`
  - `dateInputToStartOfDayIso(value?: string): string | undefined`, `dateInputToEndOfDayIso(value?: string): string | undefined`, `dateTimeLocalToIso(value: string): string`, `isoToDateInput(value: string | null): string`, `isoToDateTimeLocal(value: string | null): string`, `formatDate(iso: string | null): string` (`dd/MM/yyyy`), `formatDateTime(iso: string | null): string` (`dd/MM/yyyy HH:mm`)
  - `FACTOR_KIND_LABELS`, `FACTOR_STATUS_LABELS`, `factorStatusVariant(status)`, `formatFactorValue(value: number | null): string` (até 4 casas, pt-BR), `formatFactorWindow(validFrom, validTo): string`, `factorSourceLabel(source: 'FACTOR' | 'MANUAL' | 'MIXED' | null | undefined): string` (`FACTOR` → "Fator homologado", `MANUAL` → "Manual", `MIXED` → "Misto", nulo → "—")
  - `isFactorInWindow(factor, now?): boolean`
  - `findEligibleFactor(factors: YieldFactor[], params: { ingredientId: string; kind: FactorKind; now?: Date }): YieldFactor | null` — `APPROVED`, mesmo `ingredientId`, mesmo `kind`, vigente; desempate `approvedAt` desc, depois `createdAt` desc.
  - `automaticFactorKind(base: MeasurementBase, kind: 'FC' | 'FCO'): boolean` — FC: PL/PC; FCO: PC.
  - `factorToFormValues(factor: YieldFactor): FactorFormValues` e `toFactorInput(values: FactorFormValues): FactorInput` (formulário da Task 2; `FactorFormValues` fica em `src/lib/yields.ts`)
  - `useYieldFactors(params?: { ingredientId?: string; status?: FactorStatus })`
  - `useCreateYieldFactor()` (`mutateAsync(input: FactorInput)`), `useUpdateYieldFactor()` (`mutateAsync({ id, ...input })`), `useApproveYieldFactor()` (`mutateAsync({ id })`), `useDeactivateYieldFactor()` (`mutateAsync({ id })`), `useCreateFactorFromTrials()` (`mutateAsync(input: MeasuredFactorInput)`)
  - `useYieldTrials(params?: { ingredientId?: string; sheetRevisionId?: string })`, `useCreateYieldTrial()`, `useAggregateTrials()`
  - Todos os hooks de escrita invalidam a chave prefixo `['yields']`.

- [ ] **Step 1: Escrever os testes de `datetime`**

Casos: round-trip `isoToDateInput(toStartOfDayIso('2026-12-12')) === '2026-12-12'`; `dateInputToStartOfDayIso(undefined) === undefined`; `isoToDateTimeLocal(dateTimeLocalToIso('2026-12-12T14:30')) === '2026-12-12T14:30'`; `formatDate(null) === '—'`; `formatDateTime` de ISO fixo termina em `dd/MM/yyyy HH:mm`. Use round-trips para não depender do fuso da máquina.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- src/lib/datetime.test.ts`
Expected: FAIL — módulo `./datetime` não encontrado.

- [ ] **Step 3: Implementar `src/lib/datetime.ts`**

`dateInputToStartOfDayIso` monta `new Date(\`${value}T00:00:00\`)`; `dateInputToEndOfDayIso` monta `T23:59:59.999`; ambos retornam `.toISOString()`. `dateTimeLocalToIso` usa `new Date(value).toISOString()`. As conversões inversas geram o valor local `yyyy-MM-dd`/`yyyy-MM-ddTHH:mm` sem `toISOString()` (que deslocaria o dia).

- [ ] **Step 4: Escrever os testes de `yields`**

Casos mínimos:
- `findEligibleFactor` ignora `REFERENCE`/`MEASURED`/`INACTIVE`, outro insumo e fora da vigência; escolhe o `approvedAt` mais recente; aceita `validFrom/validTo` nulos; **não** considera fator com `ingredientId: null` (a herança automática exige insumo exato).
- `automaticFactorKind`: `(PB,'FC')` e `(PB,'FCO')` falsos; `(PL,'FC')` verdadeiro; `(PL,'FCO')` falso; `(PC,'FC')` e `(PC,'FCO')` verdadeiros.
- `formatFactorValue(1.1) === '1,1'`, `formatFactorValue(null) === '—'`, FCo `1.2` exibe `1,2` sem clamp.
- `formatFactorWindow`: ambos → `12/12/2026 – 31/12/2026`; só início → `A partir de 12/12/2026`; só fim → `Até 31/12/2026`; nenhum → `Sem vigência`.
- `factorStatusVariant`: `APPROVED`→`default`, `MEASURED`→`secondary`, `REFERENCE`/`INACTIVE`→`outline`.
- `factorSourceLabel`: `FACTOR`→"Fator homologado", `MANUAL`→"Manual", `MIXED`→"Misto", `null`/`undefined`→"—".
- `toFactorInput`/`factorToFormValues`: round-trip de vigência (`2026-12-12` volta igual), `ingredientId: ''` vira `undefined`, `sampleSize: ''` vira `undefined`, e `value: '1,25'` vira `1.25`.

- [ ] **Step 5: Rodar e ver falhar**

Run: `npm test -- src/lib/yields.test.ts`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 6: Implementar `src/lib/yields.ts` e `src/types/yields.ts`**

`formatFactorValue` usa `Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 })`. `findEligibleFactor` filtra e ordena uma cópia do array (não muta a entrada). `toFactorInput` converte `validFrom` com `dateInputToStartOfDayIso` e `validTo` com `dateInputToEndOfDayIso`; `factorToFormValues` usa `isoToDateInput`. `FactorFormValues` tem todos os campos como `string` (`ingredientId`, `kind`, `value`, `cut`, `method`, `equipment`, `weighingPoint`, `source`, `sourceRef`, `sampleSize`, `validFrom`, `validTo`, `notes`).

- [ ] **Step 7: Estender os tipos de ficha**

Em `src/types/technical-sheet.ts`: `SheetItem` ganha `factorId?: string | null`, `fcoFactorId?: string | null`, `factorSource?: 'FACTOR' | 'MANUAL' | 'MIXED' | null`; `RevisionItemPayload` ganha `factorId?: string`, `fcoFactorId?: string` (a UI não envia, mas o tipo espelha a API).

- [ ] **Step 8: Escrever os testes dos hooks**

No padrão de `src/hooks/use-technical-sheets.test.tsx` (mock de `@/lib/api`, wrapper com `QueryClient`):
- `useYieldFactors({ status: 'APPROVED', ingredientId: 'ing-1' })` chama `api.get('/yields/factors', { params: { status: 'APPROVED', ingredientId: 'ing-1' } })`.
- `useYieldTrials({ ingredientId: 'ing-1' })` chama `api.get('/yields/trials', { params: { ingredientId: 'ing-1' } })`.
- cada mutation chama o verbo/rota correta (`post /yields/factors`, `patch /yields/factors/f1`, `post /yields/factors/f1/approve`, `delete /yields/factors/f1`, `post /yields/factors/from-trials`, `post /yields/trials`, `post /yields/trials/aggregate`) e, após sucesso, invalida a chave `['yields']` (espiar `qc.invalidateQueries`).

- [ ] **Step 9: Rodar e ver falhar**

Run: `npm test -- src/hooks/use-yields.test.tsx`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 10: Implementar `src/hooks/use-yields.ts`**

Query keys: `['yields', 'factors', params]` e `['yields', 'trials', params]`. `useAggregateTrials` é `useMutation` (POST, sem cache). `useCreateFactorFromTrials` e `useCreateYieldTrial` invalidam `['yields']`.

- [ ] **Step 11: Mover `IngredientSelect` para `src/components/`**

Mover o arquivo sem mudar o comportamento e atualizar o import em `formulation-tab.tsx` para `@/components/ingredient-select`.

- [ ] **Step 12: Rodar a suíte e o build**

Run: `npm test` → 34+ suítes verdes; `npm run build` → compila.

- [ ] **Step 13: Commit**

```bash
git add src/types src/lib/datetime.ts src/lib/datetime.test.ts src/lib/yields.ts src/lib/yields.test.ts src/hooks/use-yields.ts src/hooks/use-yields.test.tsx src/components/ingredient-select.tsx "src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/formulation-tab.tsx"
git commit -m "feat(yields): add types, factor rules and hooks"
```

---

### Task 2: Módulo `/rendimento` — aba Fatores e card em `/modulos`

**Files:**
- Create: `src/app/(admin)/rendimento/page.tsx`
- Test: `src/app/(admin)/rendimento/page.test.tsx`
- Create: `src/app/(admin)/rendimento/components/factors-tab.tsx`
- Test: `src/app/(admin)/rendimento/components/factors-tab.test.tsx`
- Create: `src/app/(admin)/rendimento/components/factor-dialog.tsx`
- Modify: `src/components/confirm-dialog.tsx`
- Modify: `src/app/modulos/page.tsx`, `src/app/modulos/page.test.tsx`

**Interfaces:**
- Consumes: tipos/regras/hooks da Task 1; `useIngredients`; `ConfirmDialog`; `extractApiError`; `Badge`, `Button`, `Input`, `Label`, `Select`, `Table`, `Tabs`, `Dialog`.
- Produces:
  - página `/rendimento` com `useSearchParams()` lendo `ingrediente`; estado `tab: 'fatores' | 'ensaios'` e `ingredientId` compartilhado.
  - `<FactorsTab ingredientId={string} onIngredientChange={(id: string) => void} />`
  - A aba Ensaios é a Task 3; nesta task o `TabsContent` de ensaios mostra apenas "Em breve" **temporariamente** e a Task 3 o substitui.
  - `ConfirmDialog` aceita `confirmVariant?: 'default' | 'destructive'` (default `'destructive'`).

- [ ] **Step 1: Escrever o teste de `FactorsTab`**

Mockar `@/hooks/use-yields` e `@/hooks/use-ingredients`; no `beforeEach`, dar retorno default a `useYieldFactors`, `useCreateYieldFactor`, `useUpdateYieldFactor`, `useApproveYieldFactor` e `useDeactivateYieldFactor` (mutações com `mutate`/`mutateAsync`/`isPending`). Casos:
1. Lista: fator `{ ingredientId: 'ing-1', kind: 'FC', value: 1.1, status: 'APPROVED', validFrom: null, validTo: null, approvedAt: '2026-12-12T12:00:00.000Z', sampleSize: null }` → mostra "Frango inteiro", "FC", "1,1", "Homologado", "Sem vigência".
2. Filtro de status: clicar no combobox "Status", escolher "Homologado" → `useYieldFactors` é chamado com `{ status: 'APPROVED' }` (params vazios são omitidos; assertar a última chamada).
3. "Homologar" abre o diálogo e, ao confirmar, chama `approve.mutate` com `{ id: 'f1' }` como primeiro argumento; com a mutação mockada disparando `onError({ response: { data: { message: 'Ensaio AF-R07 exige ao menos 3 lotes comparáveis' } } })`, o diálogo permanece e mostra a mensagem em `role="alert"`.
4. "Inativar" pede confirmação e chama `deactivate.mutate` com `{ id: 'f1' }` como primeiro argumento.
5. Fator `INACTIVE` não mostra "Editar" nem "Homologar"; fator `APPROVED` não mostra "Editar".
6. "Novo fator" abre o diálogo; preencher "Valor" `1,25`, "Tipo" FC e salvar → `create.mutateAsync` com `expect.objectContaining({ kind: 'FC', value: 1.25 })`; "Editar" em fator `REFERENCE` abre com o valor em vírgula.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- src/app/\(admin\)/rendimento/components/factors-tab.test.tsx`
Expected: FAIL — módulo não encontrado.

- [ ] **Step 3: Adicionar `confirmVariant` ao `ConfirmDialog`**

Prop opcional; o botão usa `variant={confirmVariant}`. Usos existentes continuam `destructive`.

- [ ] **Step 4: Implementar `FactorDialog`**

Formulário com react-hook-form + zod, no estilo de `ingredient-form.tsx`, em `DialogContent className="sm:max-w-lg"`. Campos e rótulos: "Insumo" (opção "Geral (sem insumo)" → `''`), "Tipo" (FC/FCo/Rendimento global), "Valor", "Corte", "Método", "Equipamento", "Ponto de pesagem", "Fonte", "Referência da fonte", "Amostras", "Vigência de", "Vigência até", "Observações".
Validações: valor obrigatório e `> 0` ("Valor deve ser maior que zero"); amostras, se preenchidas, inteiro `≥ 1` ("Amostras deve ser um inteiro maior ou igual a 1"); se as duas datas existirem, início ≤ fim ("Vigência final deve ser depois do início").
Submissão: `toFactorInput` da Task 1; em edição usa `factorToFormValues`; erros de API em `role="alert"` dentro do diálogo; sucesso fecha o diálogo.

- [ ] **Step 5: Implementar `FactorsTab`**

Filtros: "Insumo" (usa `useIngredients()` sem filtro + "Todos os insumos") e "Status" (Todos, Referência, Medido, Homologado, Inativo). Nos `Select`, passar `value={valor || null}` e mapear `onValueChange={(v) => set(v as string ?? '')}` (padrão de `ingredient-form.tsx`, porque o Base UI usa `null` para placeholder). Params vazios são omitidos do `useYieldFactors` (`{ ...(ingredientId ? { ingredientId } : {}), ...(status ? { status } : {}) }`). Botão "Novo fator".
Tabela: Insumo (nome ou "Geral"), Tipo, Valor (`formatFactorValue`), Status (`Badge` via `factorStatusVariant` + `FACTOR_STATUS_LABELS`), Vigência (`formatFactorWindow`), Amostras (`sampleSize ?? '—'`), Origem (`source ?? '—'`), Ações.
Ações: "Editar" (só `REFERENCE`/`MEASURED`), "Homologar" (`REFERENCE`/`MEASURED`, `ConfirmDialog` com `confirmVariant="default"` e descrição "O fator passa a valer em novas revisões."; para `MEASURED` acrescentar "Fator medido exige ao menos 3 ensaios comparáveis."), "Inativar" (qualquer não `INACTIVE`, `ConfirmDialog` `destructive`). As mutações usam `mutate({ id }, { onError: (error) => setActionError(extractApiError(error)) })`; em erro o diálogo **continua aberto** com a mensagem no `error` do `ConfirmDialog` e só fecha no sucesso ou no cancelamento.
Vazio: "Nenhum fator cadastrado." ou "Nenhum fator encontrado para os filtros.".

- [ ] **Step 6: Implementar a página `/rendimento`**

`useSearchParams().get('ingrediente') ?? ''` como valor inicial do estado de insumo. Header `Rendimento` + subtítulo "Fatores de rendimento e ensaios AF-R07". `Tabs` controlado (`value={tab}`, `onValueChange`) com "Fatores" e "Ensaios"; aba Ensaios provisória nesta task. A página precisa envolver o conteúdo que chama `useSearchParams` em `<Suspense>` (mesmo padrão de `src/app/(admin)/fichas/nova/page.tsx`), senão o `npm run build` falha com "useSearchParams() should be wrapped in a suspense boundary".

- [ ] **Step 7: Card em `/modulos` + teste**

Adicionar `{ title: 'Rendimento', subtitle: 'Fatores e ensaios', icon: '⚖️', href: '/rendimento' }` ao config de ADMIN (depois de "Fichas Técnicas") e de CHEF (depois de "Fichas Técnicas"). Teste: ADMIN vê e navega para `/rendimento`; CHEF vê; COOK e CASHIER não veem.

- [ ] **Step 8: Escrever o teste da página**

Mockar `useSearchParams` (`new URLSearchParams('')`), `@/hooks/use-yields` (todos os hooks de fator) e `@/hooks/use-ingredients`. Casos: renderiza "Rendimento" e as duas abas; com `?ingrediente=ing-1`, a última chamada de `useYieldFactors` recebe `{ ingredientId: 'ing-1' }`.

- [ ] **Step 9: Rodar testes e build**

Run: `npm test` e `npm run build`. Expected: green.

- [ ] **Step 10: Commit**

```bash
git add "src/app/(admin)/rendimento" src/components/confirm-dialog.tsx src/app/modulos
git commit -m "feat(yields): add rendimento module with factor management"
```

---

### Task 3: Aba Ensaios — lista e agregado AF-R07

**Files:**
- Create: `src/app/(admin)/rendimento/components/trials-tab.tsx`
- Test: `src/app/(admin)/rendimento/components/trials-tab.test.tsx`
- Create: `src/app/(admin)/rendimento/components/aggregate-panel.tsx`
- Test: `src/app/(admin)/rendimento/components/aggregate-panel.test.tsx`
- Modify: `src/app/(admin)/rendimento/page.tsx` (trocar o placeholder pela `TrialsTab`)

**Interfaces:**
- Consumes: `useYieldTrials`, `useAggregateTrials`, `useCreateFactorFromTrials`, `useIngredients`, `formatDateTime`, `dateInputToStartOfDayIso`, `dateInputToEndOfDayIso`, `formatFactorValue`, `formatQuantity`, `extractApiError`.
- Produces:
  - `<TrialsTab ingredientId={string} onIngredientChange={(id: string) => void} onFactorCreated={() => void} />`
  - `<AggregatePanel ingredientId={string} onCreated={() => void} />`
  - `onFactorCreated` na página muda a aba para `'fatores'` (acionado pelo botão "Ver fator na aba Fatores" após criar) e mantém o insumo filtrado.

- [ ] **Step 1: Escrever o teste de `TrialsTab`**

Casos: lista ensaio com PB 5.5/PL 5/PC 3.6 → mostra "5,5 kg", "5 kg", "3,6 kg", "1,1" (FC), "0,72" (FCo) e a data formatada; botão "Novo ensaio" navega para `/rendimento/ensaios/novo`; filtro de insumo chama `useYieldTrials` com `{ ingredientId: 'ing-1' }` quando escolhido e com `{}` quando "Todos".

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- src/app/\(admin\)/rendimento/components/trials-tab.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar `TrialsTab`**

Tabela: Data (`formatDateTime(performedAt)`), Insumo (nome via `useIngredients()`), Lote, PB/PL/PC (`formatQuantity(v,'KG')`), FC/FCo/Rend. global (`formatFactorValue`), Operador. Filtro "Insumo" + "Todos os insumos" (no `Select`, `value={ingredientId || null}`; params omitidos quando vazio); botão "Novo ensaio" (`router.push('/rendimento/ensaios/novo')`); vazio "Nenhum ensaio registrado.".

- [ ] **Step 4: Escrever o teste de `AggregatePanel`**

Mockar `useYieldTrials` (ensaios com `method: 'Assado'`, `equipment: 'Forno'`, `weighingPoint: 'Cru'`), `useAggregateTrials` (`mutateAsync` resolve `{ count: 3, totalPb: 16.5, totalPl: 15, totalPc: 10.8, fc: 1.1, fco: 0.72, globalYield: 0.654545, minFco: 0.7, maxFco: 0.75 }`) e `useCreateFactorFromTrials`.
Casos:
1. Sem insumo: mostra "Selecione um insumo para agregar." e botão "Calcular agregado" desabilitado.
2. Com insumo: preencher "De" `2026-12-01` e "Até" `2026-12-31`, "Método" = Assado; clicar "Calcular agregado" → `mutateAsync` chamado com `{ ingredientId: 'ing-1', method: 'Assado', performedFrom: <ISO>, performedTo: <ISO> }` e `not.toHaveProperty('equipment')`/`not.toHaveProperty('weighingPoint')`.
3. Resultado: mostra "3 ensaios", "16,5 kg" (ΣPB), "15 kg" (ΣPL), "10,8 kg" (ΣPC), FC "1,1", FCo "0,72", global "0,6545", mín/máx FCo "0,7"/"0,75".
4. Mudar qualquer critério depois do cálculo limpa o resultado anterior (assertar que o bloco some).
5. `count: 0` → "Nenhum ensaio comparável." e "Criar fator medido" desabilitado.
6. Com `count > 0`: clicar "Criar fator medido" → confirma → `useCreateFactorFromTrials().mutateAsync` chamado com `expect.objectContaining({ ingredientId: 'ing-1', kind: 'FCO', method: 'Assado', performedFrom: <mesmo ISO do cálculo>, performedTo: <mesmo ISO> })` — os critérios do agregado precisam ir junto, senão o backend agregaria outro conjunto; em sucesso, mostra "Fator medido criado. Homologue na aba Fatores." e o botão "Ver fator na aba Fatores" chama `onCreated` (o painel não troca de aba sozinho, senão esconderia a mensagem).

- [ ] **Step 5: Rodar e ver falhar**

Run: `npm test -- src/app/\(admin\)/rendimento/components/aggregate-panel.test.tsx`
Expected: FAIL.

- [ ] **Step 6: Implementar `AggregatePanel`**

O insumo vem pronto da página/aba (o painel não tem seletor próprio). Campos "Método", "Equipamento", "Ponto de pesagem" com opções derivadas dos ensaios do insumo + "Todos" (`''`), e "De"/"Até" (`type="date"`). Qualquer mudança de critério limpa o resultado anterior. "Calcular agregado" monta `AggregateCriteria` omitindo strings vazias e convertendo datas com os helpers. Bloco de resultado com as somas e fatores; seletor "Tipo do fator" (FC/FCo/Rendimento global, padrão FCo); "Criar fator medido" com `ConfirmDialog` (`confirmVariant="default"`) e descrição "O fator nasce como medido e precisa de homologação."; ao criar, enviar os **mesmos critérios** usados no cálculo (`ingredientId`, `kind` e os campos não vazios de método/equipamento/ponto/período — `createFactorFromTrials` reagrega no servidor com esses critérios); após sucesso, mensagem + botão "Ver fator na aba Fatores" (`onCreated`); erro de API em `role="alert"`.

- [ ] **Step 7: Ligar a aba na página**

Substituir o placeholder por `<TrialsTab ingredientId={ingredientId} onIngredientChange={setIngredientId} onFactorCreated={() => { setTab('fatores'); }} />`.

- [ ] **Step 8: Rodar testes e build**

Run: `npm test` e `npm run build`. Expected: green.

- [ ] **Step 9: Commit**

```bash
git add "src/app/(admin)/rendimento"
git commit -m "feat(yields): add trial list and AF-R07 aggregate"
```

---

### Task 4: Registro de ensaio mobile-first

**Files:**
- Create: `src/app/(admin)/rendimento/ensaios/novo/page.tsx`
- Create: `src/app/(admin)/rendimento/ensaios/novo/components/trial-form.tsx`
- Test: `src/app/(admin)/rendimento/ensaios/novo/components/trial-form.test.tsx`

**Interfaces:**
- Consumes: `useCreateYieldTrial`, `IngredientSelect` (`@/components/ingredient-select`), `useRouter`, `parseDecimal`, `dateTimeLocalToIso`, `formatFactorValue`, `extractApiError`, `Button`, `Input`, `Label`.
- Produces: `TrialForm` com estados `'form' | 'success'`; a página apenas renderiza `<TrialForm />` com header e link "← Rendimento".

- [ ] **Step 1: Escrever o teste de `TrialForm`**

Mockar `useCreateYieldTrial`, `useIngredients` e `next/navigation`.
Casos:
1. Validação: clicar "Registrar ensaio" vazio → mensagens "Informe o insumo", "Informe a data e hora", "PB deve ser maior que zero", etc.; `mutateAsync` não chamado.
2. Sucesso: escolher insumo, data/hora, PB `5,5`, PL `5`, PC `3,6`; `mutateAsync` resolve `{ fc: 1.1, fco: 0.72, globalYield: 0.654545 }`; assertar chamada com `{ ingredientId: 'ing-1', performedAt: expect.any(String), pb: 5.5, pl: 5, pc: 3.6 }` (sem campos vazios) e que a tela mostra "Ensaio registrado", FC "1,1", FCo "0,72", "0,6545".
3. Data/hora vira ISO: valor de `performedAt` satisfaz `!Number.isNaN(Date.parse(...))`.
4. Erro da API: `mutateAsync` rejeita com `response.data.message = 'PB deve ser maior que zero'` → `role="alert"` com a mensagem e formulário preservado.
5. "Registrar outro ensaio" volta ao formulário limpando PB/PL/PC/aparas/caldo/lote/observações e mantendo insumo, operador, método, equipamento e ponto (data/hora volta para agora); "Ver ensaios" navega para `/rendimento?aba=ensaios`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- src/app/\(admin\)/rendimento/ensaios/novo/components/trial-form.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar `TrialForm`**

Layout `mx-auto w-full max-w-xl space-y-4 p-4 sm:p-6`, inputs `h-14 text-base`, `inputMode="decimal"`, teclado numérico. Campos: Insumo (obrigatório), Data e hora (`type="datetime-local"`, default agora), PB/PL/PC (obrigatórios, > 0), Aparas/Caldo (opcionais, ≥ 0), Lote, Operador, Método, Equipamento, Ponto de pesagem, Observações. Botão fixo no rodapé `h-14 w-full`.
Validação antes do POST com mensagens por campo, usando `parseDecimal` para aceitar vírgula; `trimmings`/`broth` vazios ficam de fora. Datas com `dateTimeLocalToIso`.
Sucesso: card com "Ensaio registrado", FC/FCo/Rendimento global (`formatFactorValue`) e botões "Registrar outro ensaio" e "Ver ensaios".

- [ ] **Step 4: Implementar a página**

Header com link "← Rendimento", título "Novo ensaio" e subtítulo "AF-R07 — massas em kg". Corpo `<TrialForm />`.

- [ ] **Step 5: Rodar testes e build**

Run: `npm test` e `npm run build`. Expected: green.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(admin)/rendimento/ensaios"
git commit -m "feat(yields): add mobile trial registration"
```

---

### Task 5: Herança de fator no editor de rascunho

**Files:**
- Modify: `src/lib/sheet-payload.ts`
- Modify: `src/lib/sheet-payload.test.ts`
- Modify: `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/draft-editor.tsx`
- Modify: `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/draft-editor.test.tsx`
- Modify: `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/formulation-tab.tsx`
- Modify: `src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components/formulation-tab.test.tsx`

**Interfaces:**
- Consumes: `useYieldFactors({ status: 'APPROVED' })`, `findEligibleFactor`, `automaticFactorKind`, `formatFactorValue`, `YieldFactor`, `MeasurementBase`.
- Produces:
  - `DraftItem` ganha `fcFromFactor?: boolean` e `fcoFromFactor?: boolean` (opcionais para não quebrar fixtures existentes).
  - `draftFromRevision` marca as flags a partir de `item.factorId`/`item.fcoFactorId` e mantém `fc`/`fco` como texto para exibição.
  - `buildItemPayload` omite `fc` quando `fcFromFactor` e `fco` quando `fcoFromFactor`.
  - `interface SheetFactorConflict { row: number; field: 'FC' | 'FCo'; message: string }`
  - `sheetFactorConflicts(draft: DraftState, factors: YieldFactor[], now?: Date): SheetFactorConflict[]`
  - `FormulationTab` ganha `factors?: YieldFactor[]`.

- [ ] **Step 1: Escrever os testes de `sheet-payload`**

Casos:
1. `draftFromRevision` com `factorId`/`fcoFactorId` → flags `true` e valores preservados para exibição.
2. `buildRevisionPayload` de item com `fcFromFactor: true`, `fc: '1,1'` → payload **sem** `fc`; item com `fcoFromFactor: false`, `fco: '0,8'` → payload **com** `fco: 0.8`.
3. `sheetFactorConflicts` (fator FC homologado e vigente para `ing-1`):
   - PC, manual `fc` preenchido → conflito FC.
   - PC, `fcFromFactor: true`, sem fator elegível (vencido) → conflito "não está mais aprovado ou vigente".
   - PC, `fcFromFactor: true`, fator elegível → sem conflito.
   - PC, `fcFromFactor: true`, `fcoFromFactor: true`, ambos elegíveis → sem conflito.
   - PL, `fco` manual e fator FCO elegível → sem conflito (FCo só herda em PC).
   - PB, `fc` manual e fator FC elegível → sem conflito.
   - Subreceita com `fc` manual → sem conflito.
   - Item com `fcFromFactor: true` em base PB (flag órfã de troca de base) → conflito "O valor herdado de FC do item N não se aplica à base PB. Use \"Informar manualmente\".".

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- src/lib/sheet-payload.test.ts`
Expected: FAIL nos novos casos.

- [ ] **Step 3: Implementar em `src/lib/sheet-payload.ts`**

`sheetFactorConflicts` percorre itens `INGREDIENT` com `ingredientId`; para FC e FCo: se vem de fator e `automaticFactorKind(item.base, kind)` é falso → conflito de base; se vem de fator e a base permite mas `findEligibleFactor` retorna `null` → conflito de "herdado inválido"; se não vem de fator, a base permite, há fator elegível e `parseDecimal` retorna número → conflito de "manual concorrente". Mensagens: `O valor herdado de FC do item ${row} não se aplica à base ${item.base}. Use "Informar manualmente".` / `O fator de FC do item ${row} não está mais aprovado ou vigente. Use "Informar manualmente" ou ajuste o fator.` / `Há fator de FCo homologado para o item ${row}. Use o fator herdado ou limpe o valor manual.`

- [ ] **Step 4: Escrever os testes de `FormulationTab`**

Com `factors=[fator FC aprovado 1.1]`:
1. Item PC com `fc: ''` → campo FC (`getByLabelText('FC 1')`) é `readOnly` e há texto "Herdado do fator homologado".
2. Item PC com `fc: '1,2'` (manual) → aviso "Há fator homologado para este insumo" e botão "Usar fator herdado"; clicar chama `onChange` com `fc: ''`.
3. Item PC com `fcoFromFactor: true` (e `fco: '0,8'`), clicar no combobox "Base 1" e escolher "PL — peso líquido" → próximo item tem `fcoFromFactor: false` e `fco: '0,8'` preservado; `fcFromFactor` continua `true`.
4. Item de insumo mostra link "Fatores do insumo" com `href="/rendimento?ingrediente=ing-1"` e `target="_blank"`.
5. Item PB mostra "PB não herda fator".

- [ ] **Step 5: Rodar e ver falhar**

Run: `npm test -- "src/app/(admin)/fichas/\[id\]/revisoes/\[revisionId\]/components/formulation-tab.test.tsx"`
Expected: FAIL.

- [ ] **Step 6: Implementar `FormulationTab`**

Recebe `factors = []`. Para cada item de insumo calcula `fcAuto`/`fcoAuto` e o fator elegível por campo. Renderização do campo FC/FCo:
- `fromFactor`: input `readOnly` com o texto salvo + rótulo "Herdado do fator homologado"; se não houver fator elegível, aviso de indisponível e botão "Informar manualmente" (seta a flag para `false`, mantendo o texto).
- `!fromFactor` e fator elegível: input `readOnly` com `formatFactorValue(fator.value)` + texto "Herdado do fator homologado"; se houver texto manual salvo, aviso + botão "Usar fator herdado" (limpa o texto).
- `!fromFactor` e sem fator elegível (ou base sem herança): input editável como hoje, com ajuda "Informe o FC manualmente" / "PB não herda fator" / "FCo só é herdado na base PC".
Link "Fatores do insumo" (`target="_blank" rel="noreferrer"`) ao lado do insumo. Ao trocar a base, resetar `fcFromFactor`/`fcoFromFactor` dos campos que deixam de ser automáticos, preservando o texto (vira manual).
`blankItem` ganha as flags `false`.

- [ ] **Step 7: Escrever os testes de `DraftEditor`**

Mockar `useYieldFactors`. Casos:
1. Fatores carregando → botão "Salvar rascunho" desabilitado e texto "Carregando fatores…".
2. Item com `fcFromFactor: true` → salvamento envia `items[0]` sem `fc`.
3. Item PC com `fc: '1,2'` e fator elegível → botão desabilitado e mensagem de conflito em `role="alert"`.
4. Item com `fcFromFactor: true` e fator vencido → bloqueia com mensagem "não está mais aprovado ou vigente".
5. Sem conflitos → salva normalmente.

- [ ] **Step 8: Rodar e ver falhar**

Run: `npm test -- "src/app/(admin)/fichas/\[id\]/revisoes/\[revisionId\]/components/draft-editor.test.tsx"`
Expected: FAIL.

- [ ] **Step 9: Implementar no `DraftEditor`**

`useYieldFactors({ status: 'APPROVED' })`; `sheetFactorConflicts(draft, factors ?? [])`. Bloquear o salvamento quando `factorsLoading`, `factorsError` ("Não foi possível carregar os fatores aprovados.") ou houver conflitos; listar conflitos em `role="alert"` no rodapé. Passar `factors` para `FormulationTab`. Nada de recalcular valores.

- [ ] **Step 10: Rodar testes e build**

Run: `npm test` e `npm run build`. Expected: green.

- [ ] **Step 11: Commit**

```bash
git add src/lib/sheet-payload.ts src/lib/sheet-payload.test.ts "src/app/(admin)/fichas/[id]/revisoes/[revisionId]/components"
git commit -m "feat(fichas): inherit approved yield factors in drafts"
```

---

### Task 6: Proveniência na revisão e navegação final

**Files:**
- Modify: `src/app/(admin)/fichas/[id]/components/revision-view.tsx`
- Test: `src/app/(admin)/fichas/[id]/components/revision-view.test.tsx`
- Modify: `src/app/(admin)/rendimento/page.tsx` (aceitar `?aba=ensaios`)

**Interfaces:**
- Consumes: `SheetItem.factorSource`, `factorSourceLabel`, `formatFactorValue`.
- Produces: coluna "Origem" na tabela de formulação e link "Fatores do insumo" por item; aba inicial lida de `?aba=`.

- [ ] **Step 1: Escrever o teste de `RevisionView`**

Renderizar `<RevisionView revision={...} totals={null} revisions={[revision]} />` com três itens de insumo: `factorSource: 'FACTOR'`, `'MANUAL'`, `'MIXED'` e `ingredientId: 'ing-1'`. Assertar: "Fator homologado", "Manual", "Misto"; link `Fatores do insumo` com `href` contendo `/rendimento?ingrediente=ing-1`; clicar na aba "Rendimento" e ver "FC e FCo ficam congelados na aprovação.".

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- "src/app/(admin)/fichas/\[id\]/components/revision-view.test.tsx"`
Expected: FAIL.

- [ ] **Step 3: Implementar `RevisionView`**

Adicionar coluna "Origem" com `factorSourceLabel(item.factorSource)` e o link por item de insumo. As colunas FC/FCo passam a usar `formatFactorValue`. Na aba Rendimento, acrescentar a frase de congelamento.

- [ ] **Step 4: Aba inicial por query**

Na página `/rendimento`, inicializar `tab` com `useSearchParams().get('aba') === 'ensaios' ? 'ensaios' : 'fatores'`; o botão "Ver ensaios" da Task 4 (`/rendimento?aba=ensaios`) passa a cair na aba certa. Cobrir no `page.test.tsx`.

- [ ] **Step 5: Rodar testes, build e lint**

Run: `npm test`, `npm run build`, `npm run lint`. Expected: testes/build verdes; lint sai 0 (warnings pré-existentes tolerados).

- [ ] **Step 6: Commit**

```bash
git add "src/app/(admin)/fichas/[id]/components" "src/app/(admin)/rendimento/page.tsx" "src/app/(admin)/rendimento/page.test.tsx"
git commit -m "feat(fichas): show factor provenance and link to yields"
```

---

## Verificação final (controller)

1. `npm test` — todas as suítes verdes (baseline 34/142 → esperado ~40/175).
2. `npm run build` — compila sem erro de tipo.
3. `npm run lint` — exit 0.
4. Revisão de branch inteira sobre `git merge-base main HEAD..HEAD`.
5. Smoke manual no túnel (`/rendimento`, criar fator, homologar, ensaio, agregado, editor herdando) antes de liberar para o Aluísio.
