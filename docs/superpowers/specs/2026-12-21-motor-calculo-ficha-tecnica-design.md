# Motor de cálculo e exibição da ficha técnica — correção pelas seções 09–11

Data: 2026-12-21
Repositórios afetados: `gercoz-backend`, `gercoz-frontend`
Fontes: `Gastro_Intelligence_Caderno_Tecnico_v2.0 2.pdf`, seções 09
(linhas de formulação), 10 (motor de cálculo) e 11 (exemplo do arroz).

## Intenção e problema

A comparação do app com o caderno v2.0 mostrou dois problemas que o usuário
pediu para corrigir juntos:

1. **O custo pode estar errado.** A linha de insumo grava custo pela
   quantidade digitada, não pelo PB derivado. No ensaio do frango (3,6 kg PC,
   FC 1,1, FCo 0,72, R$ 20/kg), a necessidade de compra mostra 5,5 kg
   (R$ 110,00), mas o custo total mostra R$ 72,00 (3,6 × 20). O arroz só
   escapa porque está em PL com FC 1.
2. **A tela não deixa conferir o cálculo.** Não mostra PB/PL/PC por linha,
   custo por linha, custo por kg útil, meta útil, nem a memória de cálculo.
   Rendimento e porções são digitados à mão, então simular FCo 2,60 no arroz
   não muda nada na prévia.

Os números do arroz (seção 11) só fecham hoje porque rendimento (2,8 kg) e
porções (28) são digitados manualmente. A correção precisa fazer o cenário
fechar por derivação e precisa mostrar cada etapa da conta.

## Objetivos e critérios de sucesso

- Todo custo de linha de insumo é `PB (ou quantidade direta) × preço base`.
- O custo total fecha com a necessidade de compra ao preço vigente.
- O rendimento útil da ficha pode ser derivado dos componentes (modo
  componente) ou medido em teste (modo formulação).
- Simular FCo no rascunho do arroz muda rendimento, porções e custo por porção:
  - FCo 2,80 → PC 2,800 kg, 28 porções de 100 g, sobra 0, custo total
    R$ 6,26, custo/kg R$ 2,24, custo/porção R$ 0,22;
  - FCo 2,60 → PC 2,600 kg, 26 porções, custo total R$ 6,26, custo/porção
    R$ 0,24.
- O frango do ensaio passa a custar R$ 110,00 (5,5 kg × R$ 20,00), com custo
  por porção R$ 4,58 (110 / 24).
- A tela da ficha (rascunho e revisão aprovada), a produção e o CSV mostram a
  memória de cálculo: base, quantidade informada, PB, PL, PC, FC, FCo, preço,
  custo da linha, custo total, rendimento útil, meta útil, escala, custo/kg
  útil, porções, sobra e valor da sobra, custo atribuído às porções e custo
  por porção.
- Divisão por zero e sobra negativa geram erro explícito. Nulo não vira zero.
- Cálculo sem arredondamento intermediário; exibição em BRL com 2 casas.

## Não-objetivos deste ciclo

- **CMV gerencial** (custo das vendas / receita no período): exige módulo de
  vendas e período; continua fora, como já registrado no desenho da fase 1.
- **Novos tipos de item `EMBALAGEM` e `UTILIDADE` como linhas próprias**: os
  campos `packagingCost` e `otherCosts` da revisão continuam representando
  embalagem e utilidades/outros custos, agora escalados e exibidos como linhas
  da memória de cálculo. O exemplo da seção 11 não usa linhas de embalagem.
- **Cadastro de origem de preço além do que existe**: mostramos o preço
  vigente do cadastro do insumo e o fornecedor quando houver; não criamos
  novas tabelas de preço.
- **Tributos, margem, preço de venda ou formação de preço**.
- **Alterar o contrato de exportação para formatos além do CSV** (impressão
  continua como está).

## Modelo de cálculo (normativo)

### 1. Linhas de insumo

Cada item de insumo informa `base` (`PB`, `PL`, `PC` ou `DIRECT`), `quantity`
na unidade `unit`, `fc` e `fco`. Convertemos a quantidade informada para a
unidade do insumo (`ingredient.unit`) antes de derivar. Fatores ausentes são
ausência (não viram 1 nem 0); quando a derivação precisa de um fator ausente
ou inválido (≤ 0), o cálculo lança `CalculationError` com mensagem clara.

| Base | PB | PL | PC |
| --- | --- | --- | --- |
| `PB` | `q` | `fc ? PB / fc : null` | `PL != null && fco ? PL × fco : null` |
| `PL` | `PL × fc` (fc obrigatório) | `q` | `fco ? PL × fco : null` |
| `PC` | `PL × fc` | `PC / fco` (fco obrigatório) | `q` |
| `DIRECT` | `null` | `null` | `null` |

- `DIRECT` (quantidade direta) representa água, óleo, sal e similares: não
  deriva PB/PL/PC e não pode ser componente contribuinte de rendimento.
- **Custo da linha** = `PB × ingredient.costPrice` para bases PB/PL/PC;
  para `DIRECT`, `quantidade convertida para ingredient.unit × costPrice`.
- Preço ausente (`costPrice === null`): custo da linha `null`, soma excluída,
  `costComplete = false` e insumo listado em `missingPrices`.
  **Zero é preço válido** (a água do exemplo custa R$ 0,00 por litro).
  `Ingredient.costPrice` continua não nulo no banco (o cadastro grava 0 sem
  compra); não mapeamos `0 → null`. O caso ausente continua existindo onde o
  tipo admite nulo (fixtures, `ProductionConsumption.unitPrice`) e no motor.
- **Necessidade de compra** usa o mesmo PB (ou quantidade direta) da linha,
  agregado por insumo na unidade do insumo. Custo e compra passam a compartilhar
  a mesma quantidade, então `Σ custos de linha = Σ (PB × preço)`.
- **Unidade na memória de cálculo**: `totals.items[]` expõe a quantidade
  informada em `item.unit` e os derivados PB/PL/PC, o preço e o custo na
  **unidade do insumo** (`ingredient.unit`, que é a unidade do preço). Se o
  item foi digitado em G e o insumo é KG, a tabela mostra "digitado 500 G",
  "PB 0,5 KG", "preço R$/KG" e "custo = 0,5 × preço". Para `DIRECT`, PB/PL/PC
  são `null`; a quantidade direta convertida e o custo saem na unidade do
  insumo. O CSV segue a mesma unidade.
- Cada linha de insumo também expõe `priceOrigin`: nome do fornecedor do
  insumo, quando houver; senão `null` (a tela mostra "cadastro do insumo").

### 2. Subreceitas

- A quantidade informada é convertida para a unidade de rendimento da
  subreceita (`parentQuantity`).
- Fator de expansão = `parentQuantity × scale / rendimentoBaseDaSubreceita`.
- O custo da subreceita no item = custo dos filhos expandidos + custo de
  embalagem e outros custos da subreceita × fator.
- Componente contribuinte em modo componente: subreceita contribui com
  `parentQuantity` convertida para a unidade de rendimento da revisão pai.
- Ciclos e profundidade continuam bloqueados como hoje.

### 3. Modo de rendimento

Cada revisão tem `yieldMode`:

- `FORMULATION` (padrão; modo formulação): rendimento base é o
  `yieldWeight` medido em lote de teste, digitado pelo usuário. Não se infere
  pela soma de FCo individuais.
- `COMPONENT` (modo componente): rendimento base é derivado. Soma-se o `PC`
  dos itens com `yieldRole = CONTRIBUTING` (componente principal + outros
  componentes independentes); itens `AUXILIARY` (auxiliar de processo, ex.:
  água de cocção já embutida no FCo) e `INCORPORATED` (ingrediente incorporado
  na fronteira do PC medido, ex.: óleo, sal no arroz) não somam rendimento.
  Se nenhum item contribuir ou a soma for ≤ 0, erro explícito. Item `DIRECT`
  não pode ser contribuinte.

`yieldWeight` continua sendo o campo de rendimento base: em `FORMULATION` é a
entrada; em `COMPONENT` é ignorado na prévia (calculado dos itens) e
gravado como snapshot na aprovação, junto com `plannedPortions`, para a
produção usar o rendimento congelado.

Papéis (`yieldRole`) existem em todo item de insumo e subreceita; só afetam o
modo componente. Regra de papel padrão:

- `yieldRole` no banco tem default `CONTRIBUTING` (itens existentes migram
  assim; em `FORMULATION` o papel não é usado).
- Item `DIRECT` sem papel explícito é salvo como `AUXILIARY`; `DIRECT` com
  `CONTRIBUTING` explícito é rejeitado com 400 ("quantidade direta não contribui
  para o rendimento").
- Ao trocar um rascunho para modo componente, itens auxiliares já existentes
  precisam ser marcados como tal; o cálculo acusa erro se não houver ao menos
  um contribuinte, e a aba Formulação destaca o papel de cada linha para o
  ajuste.

### 4. Meta, escala, porções e sobra

- **Prévia da ficha (sem meta explícita)**:
  - `targetUseful = rendimentoBase`; `scale = 1`; `usefulWeight = rendimentoBase`.
  - Comporção padrão nula: `plannedPortions = null`, `leftover = null`,
    `costPerPortion = null`.
  - `standardPortion = 0` (valor informado): erro explícito de divisão por zero.
  - Modo componente: `plannedPortions = floor(rendimentoBase / portion)` e
    `leftover = rendimentoBase − plannedPortions × portion` (snap de ruído de
    ponto flutuante perto de zero).
  - Modo formulação: `plannedPortions = revision.plannedPortions ?? floor(...)`.
    Se `plannedPortions × portion > rendimentoBase` (fora do epsilon): erro
    "Porções planejadas excedem o rendimento útil".
  - Sobra = rendimentoBase − peso porcionado (pode ser zero).
- **Meta explícita** (usada por cálculo com override e pelo planejamento de
  produção):
  - Meta em porções: `targetUseful = convert(plannedPortions × standardPortion,
    portionUnit, yieldUnit)`; exige porção padrão > 0 e dimensões compatíveis;
    `plannedPortions` = o da meta; `leftover = 0`.
  - Meta em peso: `targetUseful = plannedWeight` (na unidade de rendimento);
    se houver porção padrão > 0, `plannedPortions = floor(targetUseful /
    portion)` e `leftover = targetUseful − plannedPortions × portion`; senão
    ambos nulos.
  - `scale = targetUseful / rendimentoBase`.
- **Custo do lote** = `Σ custoLinhas × scale + packagingCost × scale +
  otherCosts × scale` (a escala multiplica PB/PL/ingredientes auxiliares e
  custos de embalagem/outros).
- **Custo por kg útil** = `costTotal / targetUseful` (divisão por zero gera
  erro se `targetUseful ≤ 0`).
- **Valor da sobra** = `leftover × (costTotal / targetUseful)` quando
  `leftover > 0`, senão `0`.
- **Políticas de sobra** (o caderno pede duas):
  - `ALL_TO_PORTIONS` — imputa todo o custo às porções:
    `custoAtribuídoÀsPorções = costTotal`.
  - `LEFTOVER_SEPARATE` — apropria a sobra separadamente:
    `custoAtribuídoÀsPorções = costTotal − valorDaSobra`.
  - `DISCOUNT_FROM_COST` é legado e passa a ser alias de `LEFTOVER_SEPARATE`
    no motor e na interface (a UI oferece as duas opções efetivas; ao editar,
    normaliza para `LEFTOVER_SEPARATE`).
- **Custo por porção** = `custoAtribuídoÀsPorções / plannedPortions`, quando
  `plannedPortions` existir e for > 0; senão `null`.
- Em `computeTotals`, a saída ganha a memória por item alinhada 1:1 com os
  itens de topo da revisão (`items`): para insumo, quantidade informada em
  `item.unit`, derivados/preço/custo na unidade do insumo; para subreceita,
  custo e filhos expandidos. A UI mapeia linha a linha pela ordem (o
  `sortOrder` da revisão).

### 5. Precisão

- Cálculo em `number` (float64) sem arredondar durante a acumulação; snaps de
  epsilon só para ruído de ponto flutuante na sobra.
- Persistência: migrar para `Decimal(14, 6)` os campos de quantidade, preço,
  custo, pesos e fatores que alimentam o cálculo: `Ingredient.costPrice`,
  `IngredientPriceHistory.price`, `TechnicalSheetRevision.yieldWeight`,
  `standardPortion`, `packagingCost`, `otherCosts`, `SheetItem.quantity`,
  `ProductionOrder.plannedWeight`, `actualWeight`, `leftoverWeight`,
  `packagingCost`, `otherCosts`, `ProductionConsumption.quantity`,
  `unitPrice`. `fc`/`fco` e fatores do catálogo já têm 6 casas.
- Exibição: BRL com 2 casas (pt-BR); quantidades até 3 casas (ou 6 quando o
  valor exigir? manter o formatador atual de até 3 casas para exibição de
  quantidade); fatores com até 4 casas; valores internos nunca arredondados.

## Dados e API

### Prisma (migração)

- `enum YieldMode { FORMULATION COMPONENT }`.
- `enum YieldRole { CONTRIBUTING AUXILIARY INCORPORATED }`.
- Adicionar `DIRECT` ao `enum MeasurementBase`.
- `TechnicalSheetRevision.yieldMode YieldMode @default(FORMULATION)`.
- `SheetItem.yieldRole YieldRole @default(CONTRIBUTING)`.
- Alterações de precisão da lista acima.

### Backend

- `SheetItemDto`: `yieldRole?: YieldRole`; `RevisionContentDto`: `yieldMode?`.
- `TotalsRevision`/`TotalsItem`/`TotalsIngredient`: novos campos de modo, papel,
  fornecedor; mapear em `totalsFromContent`, `toTotalsRevision`,
  `buildSheetItem`, `replaceRevisionContent` (scalar keys), criação/cópia de
  revisão e includes.
- `computeTotals` reescrito conforme o modelo acima, retornando além do atual:
  `yieldMode`, `yieldWeight` (rendimento base efetivo), `usefulWeight`
  (`targetUseful`), `costPerKgUseful`, `leftoverValue`,
  `costAssignedToPortions`, `items[]` (memória por item).
- Aprovação (`assertApprovable` + `approve`): validar rendimento derivável,
  papéis e porção; rodar a prévia base (erros de cálculo viram 400); gravar
  snapshot de `yieldWeight` (efetivo) e `plannedPortions` (calculado) na
  revisão aprovada. Em modo componente, o snapshot de rendimento/porções é o
  que a produção usa.
- CSV da ficha: incluir as colunas derivadas e os totais novos (rendimento
  base, custo/kg, sobra, valor da sobra, política) e formatar números em
  pt-BR (vírgula decimal, BRL 2 casas, percentual na aderência do lote),
  resolvendo também o achado #8.
- Testes unitários: derivação por base, custo por PB, arroz FCo 2,80 e 2,60,
  frango R$ 110,00, compra = custo, subreceita com embalagem/outros escalados,
  meta em porções/peso, sobra e políticas, erros (fator ausente/zero, porção
  zero, sobra negativa, `DIRECT` contribuinte), snapshot de aprovação.

### Produção

- **Criar lote (`POST`)**: aceitar somente uma meta (`plannedPortions` ou
  `plannedWeight`); os dois juntos → 400, como no cálculo. Calcular a prévia
  da revisão com a meta informada via `computeTotals`; gravar
  `plannedWeight = targetUseful` e `plannedPortions = plannedPortions`
  resultantes. Embalagem/outros: herdar `packagingCost`/`otherCosts` da
  revisão multiplicados pela `scale` quando não vierem no DTO (não herdar mais
  zero quando a revisão tem custo). Sem meta, usar a prévia base (escala 1).
- **Planejamento (`PATCH`)**: a UI passa a ter um seletor de meta (porções ou
  peso) e envia só o campo escolhido; por contrato, se vierem os dois, eles
  precisam ser consistentes entre si e com a porção padrão da revisão
  (`|peso − porções × porção| ≤ epsilon`), senão 400. Se vier só um, derive o
  outro pela prévia com a meta e grave o par (consistente com a nova meta, não
  com o snapshot antigo). Se a meta mudar e `packagingCost`/`otherCosts` não
  vierem no DTO, reescalar os valores atuais do lote por `novaEscala /
  escalaAntiga`; se vierem, são override manual. A prévia do planejamento na
  tela usa os custos da revisão × nova escala, a menos que o usuário tenha
  editado os campos de custo, que então são enviados como override.
  A escala anterior do lote é `plannedWeightAtual / rendimentoBaseDaRevisão`
  (ou 1 quando não há rendimento base).
- **Fechamento e correção**: exigir peso real e porções reais para fechar;
  calcular `leftoverWeight = actualWeight − convert(actualPortions ×
  standardPortion, portionUnit, yieldUnit)`; sobra negativa é erro 400; snap
  de ruído perto de zero; o backend grava a sobra calculada (o campo manual
  sai do formulário de fechamento e o valor enviado é ignorado/validado).
  Na correção de lote fechado, recalcular a sobra quando peso/porções forem
  alterados; senão preservar a atual.
- **Resumo do lote** (`summarizeLot`): adicionar `usefulWeight` (`actualWeight
  ?? plannedWeight`) e `costPerKgUseful = costTotal / usefulWeight` (> 0);
  `LEFTOVER_SEPARATE` passa a abater o valor da sobra do custo atribuído às
  porções conformes, como `DISCOUNT_FROM_COST`.
- CSV do lote: incluir custo/kg útil, valor da sobra, custo atribuído às
  porções e formatar em pt-BR (fecha o achado #8).
- Testes: criação por porções escala peso/custos e herda embalagem/outros;
  fechamento calcula sobra e rejeita negativa; custo/kg; política separada.

## Telas (frontend)

- **Tipos e payload**: `SheetTotals` e `LotSummary` ganham os campos novos;
  `DraftItem` ganha `yieldRole`; `DraftState` ganha `yieldMode`; payload inclui
  os dois.
- **Aba Formulação (rascunho)**: tabela larga com rolagem horizontal e colunas
  Insumo, Papel (`yieldRole`, select), Base, Qtd informada, FC, FCo, PB, PL,
  PC, Preço, Custo da linha, Origem. Subreceita mostra subtotal; derivados vêm
  de `totals.items[i]`. Valor ausente aparece como "—"; preço ausente em
  vermelho/aviso.
- **Aba Rendimento**: seletor "Modo de rendimento" (Formulação — peso medido
  em teste / Componente — derivado dos fatores). Em modo componente, o campo
  Rendimento fica somente leitura com o valor derivado e as Porções previstas
  ficam automáticas (mostradas a partir do cálculo); em modo formulação,
  permanecem editáveis (porções em branco = máximo). Política de sobra com
  duas opções claras e texto explicativo do efeito no custo/porção.
- **Aba Custos**: mantém Embalagem/Outros; adiciona "Memória de cálculo" com
  uma linha por insumo (base, qtd, PB/PL/PC, preço, custo; subreceita com
  filhos) e linhas de Embalagem/Outros, seguidas dos totais: custo dos
  insumos, custo total, rendimento útil, meta útil, escala, custo/kg útil,
  porções, sobra (peso e valor), custo atribuído às porções e custo/porção.
  Mantém a Necessidade de compra.
- **Rodapé de totais do editor**: Rendimento útil, Escala, Custo total,
  Custo/kg útil, Custo/porção, Sobra (peso e valor).
- **Visualização da revisão aprovada** (`revision-view`): mesmas colunas
  derivadas na Formulação e a memória de cálculo/totais na aba Custos (usando
  a prévia da revisão).
- **Produção**:
  - Novo lote: prévia mostra rendimento, porções, custo total, custo/kg,
    custo/porção, sobra e valor, além da necessidade de compra; revisão
    selecionada mostra os campos snapshot (rendimento/porções).
  - Página do lote: resumo com custo/kg útil, valor da sobra, custo atribuído
    às porções, política aplicada e custo/porção.
  - Fechar lote: remover o campo manual "Sobra"; exibir "Sobra calculada"
    (peso real − porções reais × porção padrão) somente leitura, com erro se
    negativa.
  - Planejamento: mostrar a prévia calculada da meta ao editar porções/peso
    (custo total, custo/kg, custo/porção, sobra).
- **Formatação**: BRL 2 casas; quantidades/fatores como hoje; sem ruído de
  ponto flutuante em CSV (pt-BR, vírgula decimal, `%` com 1 casa).

## Decisões que são minhas (conferir na leitura)

1. **Preço base é o preço do insumo por unidade de compra (PB).** O custo da
   linha usa PB; para `DIRECT`, a quantidade direta. É o que fecha com a
   necessidade de compra.
2. **`DIRECT` entra como nova base de medição** em vez de tratar quantidade
   direta como PB; assim água/óleo/sal não exibem PB/PL/PC fictícios.
3. **Rendimento componente = soma dos PCs dos itens marcados como
   contribuintes**, com papeis auxiliares/incorporados fora da soma. Não crio
   um campo separado de "componente principal": marcar os contribuintes cobre
   componente principal + independentes.
4. **Prévia da ficha não escala pela `plannedPortions` da revisão**; escala só
   com meta explícita (override do cálculo / produção). É o que torna a sobra
   coerente: rendimento 3,5 kg com 23 porções de 150 g deixa 0,05 kg de sobra
   sobre o custo real do lote base; para produzir 25 porções, usa-se a meta de
   produção (escala 25×0,15/3,5).
5. **Embalagem e outros custos escalam junto com a meta** e entram como linhas
   da memória de cálculo, no lugar de novos tipos de item.
6. **Fechamento calcula a sobra** (não é mais campo livre), como manda a seção
   10; a decisão antiga de sobra manual do plano da fase 3 é substituída.
7. **Política de sobra**: `ALL_TO_PORTIONS` e `LEFTOVER_SEPARATE`;
   `DISCOUNT_FROM_COST` vira alias legado de `LEFTOVER_SEPARATE`.
8. **CSV em pt-BR** (achado #8) entra junto, já que as colunas do CSV serão
   alteradas de qualquer forma.
9. **Preço zero é preço, não ausência** (água R$ 0,00); `Ingredient.costPrice`
   continua não nulo e ausência só existe onde o valor é nulo.
10. **Memória por linha usa a unidade do insumo** para derivados, preço e
    custo (a quantidade digitada aparece na unidade informada), para que
    quantidade × preço feche visivelmente com o custo.
11. **`DIRECT` sem papel é `AUXILIARY`**; `DIRECT` contribuinte é erro de
    validação.
12. **Criar lote aceita uma única meta; replanejar aceita uma ou o par
    consistente.** Em replanejamento, embalagem/outros acompanham a nova
    escala por `novaEscala / escalaAntiga` quando não enviados; se enviados,
    valem como override.
13. **Meta em porções não deixa sobra por construção** (alvo = porcionado);
    sobra aparece na prévia base (porções previstas menores que o rendimento)
    ou na meta em peso com resto, e no fechamento real do lote.

## O que fica para o plano de implementação

- Ordem das migrações e atualização de seed/fixtures/testes existentes que
  cristalizam o custo antigo (frango R$ 72,00) e a escala por
  `plannedPortions` da revisão.
- Componentização das tabelas de memória de cálculo para evitar duplicação
  entre editor, revisão aprovada e custos.
- Ajuste dos testes de UI e de exportação CSV.
