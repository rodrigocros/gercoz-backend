# Produção (Fase 3B — Frontend) — Design

**Contexto:** o backend da fase 3A está em `main` (lotes, consumos com snapshot de preço, controles, fechamento, correção auditada e CSV).
Este design cobre a interface `/producao` no `gercoz-frontend`. A autoridade em conflito continua sendo a
spec mestre `2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md` (seções "Frontend", "Produção",
"Regras e casos de borda" e "Testes"), lida junto com este documento.

**Objetivo:** entregar lista de lotes, criação a partir de revisão aprovada com prévia de compra, e a bancada
de produção com planejamento, ciclo de vida, consumo, controles, fechamento e correção auditada.

**Repositório de trabalho:** `gercoz-frontend`, exceto a task de backend mínimo (seção 6), que roda em
`gercoz-backend`. Este documento e o plano moram em `gercoz-backend/docs/superpowers/` porque a spec mora lá,
igual às fases 1B, 2B e 3A.

## 1. Escopo

### 3B-1 — estrutura, lista, criação e bancada de leitura

- `/producao` com filtro por status e período, busca por código e export CSV por linha.
- `/producao/novo` com seletor de revisão aprovada vigente, meta de porções **ou** peso, código sugerido e
  prévia de necessidade de compra calculada pelo servidor.
- `/producao/[id]` com cabeçalho de estado/resumo e ações de `PLANNED` (editar planejado, iniciar, cancelar)
  e export; leitura para `IN_PROGRESS`, `CLOSED` e `CANCELLED`.
- Card "Produção" em `/modulos` para ADMIN e CHEF.
- Backend mínimo: override de meta no `calculate` e endpoint leve de revisões aprovadas.

### 3B-2 — operação da bancada

- Consumo: criar, editar quantidade/unidade/origem/observação e remover.
- Controles do diário: criar e listar cronologicamente, com destaque fora dos limites.
- Fechamento: peso/porções reais, rejeitadas, sobra/destino, custos e observações, com confirmação.
- Correção auditada de lote `CLOSED`, exclusiva de ADMIN, com `version`.

### Fora de escopo

- Desvios (AF-R14), seed de demonstração, PDF, CMV, movimentação de estoque e qualquer alteração no backend da
  3A além dos dois pontos da seção 6.
- Autorização replicada no cliente: o servidor continua sendo a autoridade. A UI apenas esconde o que o papel
  não pode fazer.

## 2. Classificação e abordagem

Tarefa arquitetural: três rotas novas e um card, sobre um fluxo que ainda não existe no frontend. A abordagem é
uma bancada única com seções empilhadas em vez de abas. Ficha é consulta/edição e usa abas; bancada é operação
em tablet e o cozinheiro percorre o estado de cima para baixo (resumo → consumo → controles → fechamento), sem
seção escondida durante o turno.

## 3. Camadas novas

### 3.1 Tipos — `src/types/production.ts`

Espelham exatamente o retorno do backend (números já convertidos pelo interceptor global):

- `ProductionStatus`, `ControlType`, `Unit`, `LeftoverPolicy` como unions de string.
- `LotSummary` com `plannedWeight`, `plannedPortions`, `actualWeight`, `actualPortions`, `rejectedPortions`,
  `conformingPortions`, `adherence`, `deviationPortions`, `leftoverWeight`, `leftoverValue`, `costTotal`,
  `costComplete`, `missingPrices` e `costPerPortion` (campos anuláveis onde o backend anula).
- `ProductionOrderDetail`, `ProductionConsumptionDetail`, `ProductionControlDetail`.
- Payloads: `CreateProductionOrderInput`, `UpdateProductionOrderInput`, `ConsumptionInput`,
  `ConsumptionUpdateInput`, `ControlInput`, `CloseProductionOrderInput`, `CorrectProductionOrderInput`.
- `ApprovedRevisionOption` para o seletor.

Campos que o backend devolve como `Date` (ISO no JSON) permanecem `string` no tipo do frontend.

### 3.2 Hooks — `src/hooks/use-production.ts`

No padrão de `use-yields`/`use-technical-sheets`:

- `useProductionOrders(params)` → `GET /production/orders` com `status`, `from`, `to`; `queryKey:
  ['production', 'orders', params]`.
- `useProductionOrder(id)` → `GET /production/orders/:id`.
- `useCreateProductionOrder`, `useUpdateProductionOrder`, `useStartProductionOrder`,
  `useCancelProductionOrder` — mutações que invalidam `['production']`.
- `useApprovedRevisions` → `GET /technical-sheets/revisions/approved`.
- `useCalculateProductionPreview(input)` → `POST /technical-sheets/calculate` (mutation usada pela prévia).
- Em 3B-2: `useAddConsumption`, `useUpdateConsumption`, `useRemoveConsumption`, `useAddControl`,
  `useCloseProductionOrder`, `useCorrectProductionOrder`.
- Export não é mutação de cache: `api.get(..., { responseType: 'blob' })` + `downloadBlob` com
  `lote-<codigo>.csv`.

Nenhuma query envia `restaurantId`.

### 3.3 Regras puras — `src/lib/production.ts`

Testadas em `src/lib/production.test.ts`, sem React:

- Rótulos pt-BR de status, tipo de controle, política de sobra e destino.
- `allowedActions(status, role)` → quais ações a bancada mostra.
- `statusVariant` para o badge.
- Montagem de payload de criação (nunca envia porções e peso juntos; nunca envia `undefined` como `null`).
- Montagem de payload de planejamento a partir do formulário e comparação com o detalhe para habilitar salvar.
- `formatAttainment(adherence)` e `formatDeviation(deviationPortions)` (sinal explícito).
- Validação local de formulários (quantidade > 0, peso > 0, porções inteiras ≥ 0, rejeitadas ≤ reais) com
  mensagens pt-BR; o backend revalida tudo.
- `isOutOfLimits(control)` para o destaque visual.

Nenhum total de lote é recalculado no cliente: aderência, desvio, conformes, sobra e custo por porção vêm de
`summary`; a lib só formata.

## 4. Telas

### 4.1 `/producao` — lista

- Filtros: status (Todos/Planejado/Em andamento/Fechado/Cancelado), período de criação (de/até, convertido para
  início/fim do dia local) e busca por código no cliente.
- Tabela no desktop e cards no tablet estreito: código, ficha, status, planejado, realizado, criado em, "Abrir"
  e "CSV".
- Botão "Novo lote" com alvo ≥ 44 px. Estado vazio com chamada para criar o primeiro lote.
- Erros de listagem exibidos via `extractApiError`.

### 4.2 `/producao/novo` — criação

- Seletor de revisão aprovada do endpoint leve, agrupado por ficha: "PROT-001 · Peito de frango — rev. 1".
- Meta por porções **ou** por peso, escolha explícita; porções usam a porção padrão da revisão.
- Código sugerido `LOTE-AAAAMMDD-HHMM`, editável.
- Campos opcionais: equipe, turno, observações.
- Prévia de compra: chama `calculate` com `revisionId` + meta; tabela com insumo, unidade e quantidade;
  insumos sem preço marcados com aviso (nunca zero).
- Criar envia `code`, `sheetRevisionId` e a meta escolhida. Resposta é o detalhe do lote; a tela navega para
  `/producao/[id]`. Se o código já existir, o backend devolve o lote existente (idempotência) e a tela apenas
  abre esse lote; o status na bancada deixa claro o estado.

### 4.3 `/producao/[id]` — bancada

Cabeçalho: código, ficha e revisão, status, planejado × realizado (peso e porções), aderência, desvio, porções
conformes, custo total, custo por porção, sobra/destino e aviso de custo incompleto quando `costComplete` é
falso. Datas de início/fim/fechamento quando existirem.

Ações por status (ver `allowedActions`):

| Status | Ações |
|---|---|
| `PLANNED` | editar planejamento, iniciar, cancelar, exportar |
| `IN_PROGRESS` | fechar, cancelar, exportar |
| `CLOSED` | exportar; corrigir somente ADMIN |
| `CANCELLED` | exportar |

- Planejamento: diálogo com peso/porções planejados, custos de embalagem/outros, equipamento, programa, GN,
  bateladas, turno, equipe, início e observações; envia `version` do detalhe.
- Iniciar e cancelar usam `ConfirmDialog`.
- Qualquer 409 ("Lote alterado por outro usuário…") mostra a mensagem do backend, recarrega o detalhe e mantém
  o formulário aberto sem descartar o que foi digitado.

## 5. Seções operacionais (3B-2)

### 5.1 Consumo

- Formulário: seletor de insumo (`IngredientSelect`), quantidade (`inputMode="decimal"`), unidade
  (G/KG/ML/L/UN), lote de origem e observação.
- Lista: insumo, quantidade na unidade do insumo, preço snapshot e data de vigência, custo da linha e marcação
  "preço ausente". Linha editável em quantidade/unidade/origem/observação; remoção com confirmação.
- Depois de cada mutação, o detalhe é revalidado (resumo e custo vêm do servidor).
- 400 de conversão (massa↔volume, unidade incompatível) exibe a mensagem do backend no formulário.

### 5.2 Controles

- Formulário: tipo, data/hora local, valor, unidade, limites mínimo/máximo, referência POP, operador, ação e
  observação. `datetime-local` vira ISO.
- Lista cronológica com destaque quando `isOutOfLimits`.
- Limite mínimo > máximo é bloqueado na UI antes do envio (o backend também recusa).

### 5.3 Fechamento

- Diálogo: peso real, porções reais, porções rejeitadas, sobra e destino, custo de embalagem, outros custos e
  observações.
- Exige peso real **ou** porções reais; rejeitadas > reais bloqueia com aviso claro antes de chamar a API.
- Confirmação explícita ("Fechar lote? O lote não poderá mais receber consumo.").
- Após fechar, o cabeçalho passa a mostrar aderência, desvio, conformes e custo por porção.

### 5.4 Correção (ADMIN)

- Diálogo com peso/porções reais, rejeitadas, sobra/destino, custos, equipe/turno/equipamento/programa/GN/
  bateladas e observações; envia a `version` corrente.
- Aviso de que a correção mantém o lote `CLOSED` e grava auditoria antes/depois.
- Em 409, recarrega o lote e pede nova revisão dos valores.

## 6. Backend mínimo (repo `gercoz-backend`)

### 6.1 `POST /technical-sheets/calculate` com meta

- `CalculateDto` ganha `plannedPortions` (inteiro ≥ 1) e `plannedWeight` (número > 0) opcionais.
- Enviar os dois → 400 "Informe porções ou peso, mas não ambos".
- A meta substitui apenas o alvo do cálculo: `targetUseful`, `scale`, `costTotal`, `purchaseNeeds` e
  `costPerPortion` refletem a meta; `yieldWeight` continua sendo o rendimento declarado da revisão (denominador
  da escala) e `leftover` continua sendo a sobra da revisão. `plannedPortions` no retorno reflete a meta em
  porções quando ela foi informada; com meta em peso, `costPerPortion` e `plannedPortions` voltam nulos.
- Sem meta, comportamento atual inalterado.
- Porções exigem `standardPortion`; peso é interpretado na `yieldUnit` da revisão. Ausência da base → 400 do
  motor de cálculo existente.

### 6.2 `GET /technical-sheets/revisions/approved`

- ADMIN e CHEF (mesmo nível de `/technical-sheets`).
- Retorna revisões `APPROVED` com `supersededAt` nulo do restaurante, ordenadas por ficha e número:
  `{ id, revisionNumber, sheetId, sheet: { id, code, name }, yieldWeight, yieldUnit, standardPortion,
  portionUnit, plannedPortions, leftoverPolicy, approvedAt }`.
- A rota tem dois segmentos (`revisions/approved`) e não é capturada por `@Get(':id')` (um segmento) nem por
  `@Get(':id/revisions')` (segundo segmento literal); teste de metadados garante a permissão.

## 7. Regras e casos de borda

- Lote `CLOSED` não aceita `PATCH` (409) e não mostra "editar planejamento".
- Iniciar só em `PLANNED`; cancelar em `PLANNED`/`IN_PROGRESS`; fechar só em `IN_PROGRESS`; corrigir só em
  `CLOSED`. A UI não oferece ação fora do estado; se o servidor recusar, a mensagem é exibida.
- Revisão aprovada supersedida não aparece no seletor de novo lote.
- Consumo não move estoque e a tela não promete isso.
- Preço ausente nunca é exibido como zero; custo incompleto é visível.
- Meta do lote é herdada da revisão no create; ajustes posteriores vão por `PATCH` em `PLANNED`.
- Datas: período da lista usa início/fim do dia local; `measuredAt` é instante exato; exibição em pt-BR.
- Toque ≥ 44 px, `inputMode="decimal"` nos numéricos, nada dependente de hover, responsivo para tablet.
- Nenhuma dependência de runtime nova; `package.json`/`package-lock.json` intocados.
- Mensagens de erro sempre do backend via `extractApiError`, em pt-BR.

## 8. Testes e gates

- `src/lib/production.test.ts` cobre rótulos, ações por status/papel, payloads, formatação e validações.
- Páginas e componentes testados com Jest + Testing Library e hooks mockados: lista (filtros, CSV, vazio),
  novo (seletor, meta, prévia, criação, idempotência), bancada (ações por status, 409), consumo, controles,
  fechamento e correção.
- Backend mínimo testado no repo do backend: override do calculate (com/sem meta, ambos, porções sem porção
  padrão), endpoint de revisões aprovadas (filtro, isolamento por restaurante, permissão) e `tsc`.
- Gates do frontend: `npm test` e `npm run build`. `npm run lint` com código 0; warnings pré-existentes são
  tolerados. Baseline da 2B: 44 suítes / 234 testes.

## 9. Divisão em planos

- **3B-1:** backend mínimo; tipos/hook/lib; lista; novo; bancada de leitura com planejamento, ciclo e export;
  card em `/modulos`.
- **3B-2:** consumo; controles; fechamento; correção auditada.
