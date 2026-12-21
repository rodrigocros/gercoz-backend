# Plano — Motor de cálculo e exibição da ficha técnica (seções 09–11)

Fontes: design aprovado em
`docs/superpowers/specs/2026-12-21-motor-calculo-ficha-tecnica-design.md` e
caderno técnico v2.0, seções 09, 10 e 11.

Regra: cada tarefa segue TDD (teste que falha → implementação mínima → teste
verde → commit). Cálculo em `number` sem arredondar; exibição/CSV em pt-BR.

## Tarefa 1 — Schema Prisma e migração

Arquivos: `prisma/schema.prisma`, `prisma/migrations/20261221120000_motor_calculo_ficha/migration.sql`.

- Enums `YieldMode { FORMULATION COMPONENT }`, `YieldRole { CONTRIBUTING AUXILIARY INCORPORATED }`; `MeasurementBase` ganha `DIRECT`.
- `TechnicalSheetRevision.yieldMode YieldMode @default(FORMULATION)`.
- `SheetItem.yieldRole YieldRole @default(CONTRIBUTING)`.
- Precisão `Decimal(14, 6)` em: `Ingredient.costPrice`, `IngredientPriceHistory.price`, `TechnicalSheetRevision.{yieldWeight,standardPortion,packagingCost,otherCosts}`, `SheetItem.quantity`, `ProductionOrder.{plannedWeight,actualWeight,leftoverWeight,packagingCost,otherCosts}`, `ProductionConsumption.{quantity,unitPrice}`.
- Migração SQL: `ALTER TYPE "MeasurementBase" ADD VALUE 'DIRECT'`; `CREATE TYPE` dos enums; `ALTER TABLE ... ADD COLUMN` com defaults; `ALTER COLUMN ... TYPE DECIMAL(14,6)`.
- Rodar `npx prisma generate` e `npx tsc --noEmit`.

## Tarefa 2 — Tipos e helpers de cálculo

Arquivos: `src/technical-sheets/technical-sheets.types.ts`, `src/technical-sheets/calculation/{cost,purchase,factors}.ts`.

- `TotalsIngredient.priceOrigin: string | null`.
- `TotalsItem.yieldRole: YieldRole`; `TotalsRevision.yieldMode: YieldMode`.
- `SheetTotals` ganha `yieldMode`, `yieldWeight` (base efetivo), `usefulWeight`, `costPerKgUseful`, `leftoverValue`, `costAssignedToPortions`, `packagingCost` e `otherCosts` (valores escalados), `items: TotalsMemoryItem[]`.
- `TotalsMemoryItem`: `kind`, `name`, `yieldRole`, `base`, `inputQuantity`, `inputUnit`, `unit`, `pb`, `pl`, `pc`, `fc`, `fco`, `price`, `priceOrigin`, `lineCost`, `children?`.
- `cost.ts`: `costAssignedToPortions(totalCost, policy, leftoverValue)` (ALL_TO_PORTIONS = total; LEFTOVER_SEPARATE e DISCOUNT_FROM_COST = total − leftoverValue); `costPerPortion` usa esse helper (DISCOUNT vira alias).
- `purchase.ts`: derivação por base `PB/PL/PC/DIRECT` conforme tabela do design; `DIRECT` não deriva PB/PL/PC e retorna a quantidade direta convertida; fatores ausentes/inválidos → `CalculationError`.
- Testes: `calculation/{cost,purchase,factors}.spec.ts` cobrindo tabela de derivação, `DIRECT`, preço zero, `DISCOUNT` alias, fator zero/ausente.

## Tarefa 3 — `computeTotals` reescrito e memória por item

Arquivos: `src/technical-sheets/technical-sheets.totals.ts`, `technical-sheets.totals.spec.ts`.

- Resolver rendimento base: `FORMULATION` exige `yieldWeight > 0`; `COMPONENT` soma `PC` (convertido para `yieldUnit`) dos itens `CONTRIBUTING`, subreceita contribui com `parentQuantity` convertido; `DIRECT` contribuinte → erro; nenhum contribuinte ou soma ≤ 0 → erro.
- Prévia base (sem meta): `scale = 1`, `targetUseful = baseYield`; porção nula → `plannedPortions/leftover/costPerPortion = null`; porção ≤ 0 → erro; `COMPONENT`: `plannedPortions = floor(base/porção)`, sobra derivada; `FORMULATION`: `plannedPortions = revision.plannedPortions ?? floor(...)`, porções excedentes → erro; sobra com snap de epsilon.
- Meta explícita: porções (`targetUseful = convert(porções × porção)`), peso (`targetUseful = peso`, porções = floor se porção > 0, senão nulos), `scale = targetUseful/baseYield`.
- Linha de insumo: converter `quantity` para unidade do insumo; derivar PB/PL/PC/DIRECT; custo = PB (ou qtd direta) × `costPrice`; `costPrice === null` → linha nula + `missingPrices`; `DIRECT` não deriva PB/PL/PC.
- Compra = mesma quantidade do custo (PB / direta), agregada por insumo.
- Subreceita: fator = `parentQuantity / baseYield(subreceita)`; custo = filhos expandidos + (`packagingCost + otherCosts` da subreceita) × fator.
- `costTotal = Σ linhas + (packagingCost + otherCosts) × scale`; `costPerKgUseful = costTotal / targetUseful`; `leftoverValue = leftover > 0 ? leftover × costPerKgUseful : 0`; política; `costPerPortion`.
- Memória 1:1 com `revision.items` (insumo: qtd informada em `item.unit`, derivados/preço/custo na unidade do insumo, `priceOrigin`; subreceita: custo e `children` expandidos).
- Testes: arroz FCo 2,80 (R$ 6,26; 28 porções; R$ 2,24/kg; R$ 0,22/porção; sobra 0) e FCo 2,60 (R$ 6,26; 26 porções; R$ 0,24/porção), frango R$ 110,00 e R$ 4,58/porção, preço zero, preço ausente, subreceita com embalagem/outros escalados, metas, políticas, `DIRECT` contribuinte, sobra negativa/porção zero.

## Tarefa 4 — DTOs, service, aprovação e CSV da ficha

Arquivos: `dto/revision-content.dto.ts`, `technical-sheets.service.ts`, `csv.ts`, `csv.spec.ts`, `technical-sheets.export.spec.ts`, `technical-sheets.approval.spec.ts`, `technical-sheets.service.spec.ts`.

- `SheetItemDto.yieldRole?`, `RevisionContentDto.yieldMode?` (validados por `@IsEnum`).
- `replaceRevisionContent`: incluir `yieldMode`; `buildSheetItem`: papel resolvido (`DIRECT` sem papel → `AUXILIARY`; `DIRECT` + `CONTRIBUTING` explícito → 400).
- `createRevision`: copiar `yieldMode` e `yieldRole`; `totalsFromContent`/`toTotalsRevision`/`totalsRevisionInclude`: mapear modo, papel, `priceOrigin` (fornecedor), precision numbers.
- `assertApprovable`: validar modo (`FORMULATION` exige `yieldWeight > 0`; `COMPONENT` deriva dos contribuintes), `DIRECT` não contribuinte, porção > 0, dimensões, FC/FCo por base.
- `approveRevision`: rodar `computeTotals` dentro da transação; erros de cálculo → 400; gravar snapshot `yieldWeight` efetivo e `plannedPortions` calculado.
- `exportCsv`: incluir colunas derivadas (`yieldRole`, PB/PL/PC, preço, origem, custo) e totais novos (rendimento base, custo/kg útil, sobra, valor da sobra, custo atribuído às porções, política); formato pt-BR (`1.234,56`, vírgula decimal, `%` na aderência). Atualizar specs.
- `calculate` já rejeita metas duplas; manter e testar `COMPONENT` na prévia do rascunho.

## Tarefa 5 — Produção (cálculo, serviço, DTOs, CSV)

Arquivos: `src/production/{production.calculation.ts,production.service.ts,production.csv.ts}`, `dto/*`, `production.module.ts`, `technical-sheets/technical-sheets.module.ts`, specs.

- `TechnicalSheetsModule` exporta `TechnicalSheetsService`; `ProductionModule` importa; service expõe `calculateRevisionTotals(revisionId, restaurantId, target?)`.
- `LotSummary` ganha `usefulWeight`, `costPerKgUseful`, `costAssignedToPortions`; `summarizeLot` usa `usefulWeight = actualWeight ?? plannedWeight`, custo/kg útil, valor da sobra pelo custo/kg, política (`LEFTOVER_SEPARATE`/`DISCOUNT_FROM_COST` abatem valor da sobra).
- `create`: metas mutuamente exclusivas (400); prévia com a meta; grava `plannedWeight = targetUseful`, `plannedPortions`; sem meta usa prévia base; herda `packagingCost/otherCosts` da revisão × `scale` quando ausentes.
- `update` (planejamento): valida par consistente com porção padrão; deriva o outro campo pela prévia quando um só vier; reescala embalagem/outros atuais por `novaEscala/escalaAntiga` quando meta muda e custos não vêm; erros de cálculo → 400.
- `close`: exige peso e porções reais; calcula `leftoverWeight = actualWeight − convert(actualPortions × standardPortion, portionUnit, yieldUnit)`, rejeita negativo (400), snap near-zero; ignora `leftoverWeight` manual.
- `correct`: recalcula sobra quando peso/porções mudam; preserva caso contrário.
- CSV do lote: incluir rendimento útil, custo/kg útil, valor da sobra, custo atribuído às porções; pt-BR (vírgula decimal, 2 casas, aderência `%` 1 casa).
- Atualizar specs (`production.service.spec.ts`, `production.calculation.spec.ts`, `production.csv.spec.ts`).

## Tarefa 6 — Frontend: tipos, payload e helpers

Arquivos: `src/types/{technical-sheet,production}.ts`, `src/lib/{sheet-payload,production,number}.ts` e testes.

- Tipos: `MeasurementBase` com `DIRECT`; `YieldMode`, `YieldRole`, `TotalsMemoryItem`; campos novos em `SheetTotals`, `SheetItem`, `TechnicalSheetRevision`, `RevisionPayload`, `RevisionItemPayload`, `LotSummary`, `ApprovedRevisionOption`; `CloseValues` sem `leftoverWeight`.
- `sheet-payload`: `DraftItem.yieldRole`, `DraftState.yieldMode`; `emptyDraft`/`draftFromRevision`/`buildRevisionPayload` com defaults (`DIRECT` → `AUXILIARY`; `FORMULATION`); normalizar `DISCOUNT_FROM_COST` para `LEFTOVER_SEPARATE` no carregamento.
- `lib/production`: `validateClose`/`buildCloseInput` sem `leftoverWeight`; helper `calculatedLeftover(weight, portions, standardPortion, portionUnit, yieldUnit)` com conversão e erro de sobra negativa; `validatePlanning`/consistência de metas; testes.

## Tarefa 7 — Frontend: telas da ficha

Arquivos: `src/components/calculation-memory.tsx` (novo), `revisoes/[revisionId]/components/{draft-editor,formulation-tab,yield-tab,costs-tab,totals-footer}.tsx`, `fichas/[id]/components/revision-view.tsx`, testes.

- `CalculationMemoryTable` (linhas por item com Papel, Base, Qtd informada, FC/FCo, PB/PL/PC, Preço, Origem, Custo; filhos de subreceita; linhas Embalagem/Outros) e `TotalsSummary` (custo dos insumos, custo total, rendimento útil, meta útil, escala, custo/kg útil, porções, sobra peso/valor, custo atribuído às porções, custo/porção) — compartilhados entre editor, revisão aprovada e aba Custos.
- Formulação: seletor de Papel por item; base `DIRECT`; colunas/valores derivados de `totals.items[i]` (ausente `—`, preço ausente destacado); subreceita com subtotal.
- Rendimento: modo `FORMULATION`/`COMPONENT`; em componente rendimento e porções somente leitura vindos da prévia; em formulação editáveis; política com duas opções + explicação.
- Custos: memória de cálculo + totais + necessidade de compra.
- Rodapé: Rendimento útil, Escala, Custo total, Custo/kg útil, Custo/porção, Sobra (peso e valor).
- Revisão aprovada: mesmas colunas derivadas na Formulação e memória/totais em Custos.

## Tarefa 8 — Frontend: produção

Arquivos: `producao/novo/components/new-lot-form.tsx`, `producao/[id]/page.tsx`, `producao/[id]/components/{close-dialog,correct-dialog,planning-dialog}.tsx`, testes.

- Novo lote: prévia exibe custo total, custo/kg útil, custo/porção, sobra (peso/valor), além da compra; snapshot da revisão com rendimento/porções.
- Página do lote: resumo inclui custo/kg útil, custo atribuído às porções, valor da sobra, política e custo/porção.
- Fechar/corrigir: remover campo manual "Sobra"; exibir "Sobra calculada" somente leitura; erro se negativa.
- Planejamento: prévia calculada da meta (custo total, custo/kg, custo/porção, sobra) + seletor/validação da meta.

## Tarefa 9 — Verificação final e learnings

- Backend: `npm test`, `npx tsc --noEmit`; Frontend: `npm test`, `npx tsc --noEmit`.
- Revisar valores-âncora (arroz 2,80/2,60 e frango R$ 110,00) em testes e telas.
- Atualizar `docs/piloto/achados.md` (achado #8 CSV pt-BR resolvido).
- Rodar `trail check`/`trail build` e registrar learning da correção (custo por PB e sobra calculada).
- Commits pequenos por tarefa em cada repo.
