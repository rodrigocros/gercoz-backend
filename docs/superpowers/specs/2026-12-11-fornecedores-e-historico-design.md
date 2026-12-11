# Fornecedores e Históricos — Desenho

Data: 2026-12-11
Repositórios afetados: `gercoz-backend`, `gercoz-frontend`

## Intenção

Hoje o fornecedor de um ingrediente é um texto livre. Não há cadastro, não há
histórico de compras e o "Histórico" mostra apenas a variação do custo, sem
saber de quem veio o preço.

Queremos:

1. Um cadastro de fornecedores por restaurante, com endereço completo
   (país fixo, estado e cidade em select).
2. O fornecedor do ingrediente como vínculo com esse cadastro, com um atalho
   `+` para cadastrar um novo.
3. Um lançamento manual de compra ("Registrar Compra") que dá entrada no
   estoque. No futuro, compras também entrarão por Nota Fiscal lida de e-mail
   por IA — o modelo precisa acomodar isso sem retrabalho.
4. Dois históricos distintos por ingrediente: **Histórico de Preço** (evolução
   do custo) e **Histórico de Compras** (quanto foi comprado, por quanto e de
   quem, ao longo do tempo).

## Escopo

Dentro:

- CRUD de fornecedores (criar, listar, editar, desativar).
- Página `/suppliers` e botão no módulo inicial.
- Migração dos fornecedores que já existem como texto livre.
- Vínculo ingrediente → fornecedor e select no formulário de ingrediente.
- Registro, listagem e estorno de compras.
- Gráficos de preço e de compras.

Fora (não-objetivos):

- Integração real com e-mail / leitura de NF por IA. Apenas preparamos o modelo
  (`source`, `invoiceNumber`, `externalRef`).
- Validação de formato de telefone, e-mail, CNPJ/CPF ou CEP. Só obrigatoriedade.
- Compra gerando automaticamente alteração do custo do ingrediente (ver decisão
  abaixo).
- Controle de estoque por movimentação (entradas/saídas/saldo). O estoque
  continua sendo um número no ingrediente; a compra apenas o incrementa.
- Permissões além de ADMIN (mesmo padrão de Ingredientes).

## Decisões do usuário

- Fornecedores são **por restaurante** (mesmo isolamento multi-empresa atual).
- O botão `+` ao lado da label Fornecedor **navega** para `/suppliers`; o
  formulário de ingrediente em andamento é descartado e recomeçado depois.
- Histórico são **dois**: preço e compras.
- Compras entram por lançamento manual agora; depois por NF/e-mail/IA.
- Nome, Endereço e Contato são obrigatórios; país é Brasil fixo e desabilitado;
  estado e cidade são selects.

## Decisões do construtor (revisáveis)

1. **Custo não muda ao registrar compra.** A compra mexe só no estoque. O custo
   do ingrediente continua sendo editado à mão (comportamento atual). Mudar isso
   depois é simples; o contrário esconderia uma automação que ninguém pediu.
2. **Obrigatórios no fornecedor:** nome, contato, endereço, cidade, estado e
   país. Telefone, e-mail, documento, CEP, número, complemento, bairro e
   observações são opcionais.
3. **Cidade e estado obrigatórios** por serem a base do endereço; país entra
   fixo como "Brasil".
4. **Desativar em vez de excluir**, igual a ingredientes. Fornecedor inativo some
   dos selects novos mas continua aparecendo em vínculos e históricos antigos.
5. **Uma compra é imutável**, exceto exclusão (estorno). Excluir devolve a
   quantidade ao estoque; se o estoque ficaria negativo, a exclusão é recusada.
6. **Preço unitário é derivado**: o formulário pede quantidade e valor total; o
   unitário é calculado e gravado para os gráficos.
7. **Histórico de preço passa a registrar o fornecedor** do momento da alteração
   e passa a registrar também quando só o fornecedor muda (mesmo preço), para o
   gráfico não mentir sobre a origem.
8. **Datas:** data da compra é escolhida pelo usuário (padrão hoje) e independe
   do `createdAt` do registro.
9. **Gráficos agregam no frontend** a partir da lista crua de compras,
   filtrada por período. Volume atual não justifica endpoints de agregação.
10. **Cidades e estados são um dataset estático** gerado a partir do IBGE,
    versionado e importado apenas pela rota `/suppliers` (o Next já faz
    code-split por rota), para não pesar as outras telas.
11. **Compra pode usar fornecedor inativo.** Compra é fato histórico e pode ser
    lançada retroativamente; o select de compra lista todos os fornecedores do
    restaurante, sinalizando os inativos. Já o select do ingrediente lista ativos
    + o fornecedor já vinculado (mesmo inativo).
12. **Preço unitário pago vira uma linha por fornecedor** (com legenda e cor
    fixa por fornecedor), não uma linha agregada. É o que dá sentido a "de quem
    veio o preço".
13. **Troca de unidade bloqueada quando existem compras.** O `PATCH` do
    ingrediente retorna 409 se `unit` mudar e houver compras; para operar em
    outra unidade, cria-se um ingrediente novo. O formulário de edição mostra a
    unidade desabilitada nesse caso.

## Modelo de dados (Prisma / SQLite)

### Novos modelos

```prisma
enum PurchaseSource {
  MANUAL
  INVOICE
}

model Supplier {
  id            String   @id @default(cuid())
  restaurantId  String
  name          String
  contactName   String?
  phone         String?
  email         String?
  document      String?   // CNPJ/CPF, sem validação
  zipCode       String?
  address       String?
  addressNumber String?
  complement    String?
  neighborhood  String?
  city          String?
  state         String?   // UF, ex.: "SP"
  country       String   @default("Brasil")
  notes         String?
  isActive      Boolean  @default(true)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  restaurant   Restaurant               @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  ingredients  Ingredient[]
  purchases    Purchase[]
  priceHistory IngredientPriceHistory[]

  @@unique([restaurantId, name])
}

model Purchase {
  id            String         @id @default(cuid())
  restaurantId  String
  ingredientId  String
  supplierId    String
  quantity      Float
  unit          Unit           // unidade do ingrediente no momento da compra
  unitPrice     Float
  totalValue    Float
  purchasedAt   DateTime
  source        PurchaseSource @default(MANUAL)
  invoiceNumber String?        // preparado para NF
  externalRef   String?        // id/chave da NF, para idempotência futura
  notes         String?
  createdBy     String
  createdAt     DateTime       @default(now())

  restaurant Restaurant @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  ingredient Ingredient @relation(fields: [ingredientId], references: [id], onDelete: Cascade)
  supplier   Supplier   @relation(fields: [supplierId], references: [id])
  user       User       @relation(fields: [createdBy], references: [id])

  @@unique([restaurantId, externalRef])
  @@index([ingredientId, purchasedAt])
}
```

### Alterações

- `Ingredient`: remove `supplier String?`, adiciona `supplierId String?` e a
  relação `supplier Supplier?`.
- `IngredientPriceHistory`: adiciona `supplierId String?` e a relação.
- `Restaurant`: adiciona `suppliers Supplier[]` e `purchases Purchase[]`.
- `User`: adiciona `purchases Purchase[]` (relação de `createdBy`).
- `common/prisma.service.ts`: adicionar `'Supplier'` e `'Purchase'` a
  `TENANT_MODELS` (isolamento por restaurante depende disso).

Campos de endereço/contato no banco são opcionais para permitir migrar os
fornecedores legados, que só têm nome. A obrigatoriedade vive no DTO e no
formulário.

### Migração dos fornecedores legados

Duas migrações Prisma:

1. Estrutural: cria `Supplier`, `Purchase`, adiciona `supplierId` em
   `Ingredient` e em `IngredientPriceHistory`, e adiciona as colunas novas.
2. Dados + limpeza, em SQL escrito à mão dentro da migração:
   - para cada par `(restaurantId, supplier)` distinto e não vazio em
     `Ingredient`, criar um `Supplier` com `name = contactName = supplier` e
     `country = 'Brasil'`, usando id `lower(hex(randomblob(12)))`;
   - preencher `Ingredient.supplierId` casando restaurante + nome;
   - gravar `supplierId` nos registros de `IngredientPriceHistory` existentes,
     herdando o fornecedor atual do ingrediente;
   - remover a coluna `Ingredient.supplier`.

A migração precisa ser idempotente na prática (roda uma vez via
`prisma migrate deploy`). Se o SQL se mostrar arriscado, a alternativa aceita é
um script `prisma/migrate-suppliers.ts` executado uma vez antes de remover a
coluna.

## API (NestJS)

Novo módulo `src/suppliers/` no padrão de `ingredients` (controller com
`@Roles(ADMIN)`, service com `PrismaService`, DTOs com `class-validator`).

- `GET /suppliers?isActive=&name=` — lista do restaurante, ordenada por nome.
- `GET /suppliers/:id` — 404 se não for do restaurante.
- `POST /suppliers` — cria; DTO exige `name`, `contactName`, `address`, `city`,
  `state`, `country`.
- `PATCH /suppliers/:id` — edita.
- `DELETE /suppliers/:id` — desativa (`isActive = false`).

Compras no módulo de ingredientes:

- `POST /ingredients/:id/purchases`
  DTO: `supplierId` (obrigatório), `quantity` (> 0), `totalValue` (> 0),
  `purchasedAt` (ISO, padrão hoje), `notes?`.
  Efeito: cria `Purchase` com `unitPrice = totalValue / quantity`,
  `unit` = unidade atual do ingrediente, `source = MANUAL`,
  `createdBy` = usuário, e incrementa `ingredient.stock` em `quantity` na mesma
  transação.
- `GET /ingredients/:id/purchases?from=&to=` — compras do ingrediente, mais
  recentes primeiro, com fornecedor incluído.
- `DELETE /ingredients/:id/purchases/:purchaseId` — estorna: subtrai `quantity`
  do estoque e apaga a compra, em transação. Recusa (409) se o estoque ficaria
  negativo.
- `GET /ingredients/:id/price-history` — todo o histórico de preço (sem o
  `take: 10` atual), com fornecedor e usuário.

`GET /ingredients/:id` continua existindo; o vínculo `supplier` passa a vir
como objeto `{ id, name }`, e a resposta inclui `purchaseCount` (ou
`hasPurchases`) para o formulário desabilitar a unidade.

`PATCH /ingredients/:id` retorna 409 ao tentar mudar `unit` de um ingrediente
com compras registradas.

## Frontend

### Fornecedores

- `src/hooks/use-suppliers.ts`: `useSuppliers`, `useCreateSupplier`,
  `useUpdateSupplier`, `useDeleteSupplier` (padrão de `use-ingredients`).
- `src/app/(admin)/suppliers/page.tsx`: tabela (Nome, Contato, Telefone,
  Cidade/UF, Status, Ações), busca por nome, botão "Novo Fornecedor", modal de
  formulário.
- `src/app/(admin)/suppliers/components/supplier-form.tsx`:
  - Nome*, Contato*, Telefone, E-mail, CNPJ/CPF, CEP, Endereço*, Número,
    Complemento, Bairro, Estado* (select), Cidade* (select dependente), País
    (input desabilitado com "Brasil"), Observações, Ativo.
  - Zod valida só obrigatoriedade.
  - Ao trocar o estado, a cidade é limpa.
- `src/lib/brazil-locations.ts`: lista de UFs + municípios (dataset IBGE gerado
  uma vez e versionado), importado dinamicamente pelo formulário.
- `/modulos` (ADMIN): novo card "Fornecedor", ícone `🏭`, subtítulo "Cadastro",
  `href: "/suppliers"`.

### Ingrediente

- Formulário (`ingredient-form.tsx`):
  - `supplier` vira `supplierId` e o input vira `Select` com os fornecedores
    ativos do restaurante (primeiro item "Sem fornecedor" / opcional).
  - Ao lado da label "Fornecedor", botão `+` que navega para `/suppliers`
    (link/`router.push`), descartando o formulário em andamento.
- Tabela (`page.tsx`):
  - Coluna Fornecedor mostra `supplier.name` (ou "—").
  - Ações: Editar, **Registrar Compra**, **Histórico de Preço**,
    **Histórico de Compras**, Desativar (com quebra de linha quando necessário).
- `components/purchase-form.tsx`: modal com Quantidade, Valor total, Fornecedor
  (select, pré-selecionado com o fornecedor do ingrediente), Data (padrão hoje),
  Observação. Mostra o preço unitário calculado.
- `components/price-history-chart.tsx`: evolui o atual.
  - Filtro de período (ano e mês, com "Todos").
  - Linha do custo ao longo do tempo; pontos/legenda por fornecedor quando
    houver mais de um.
  - Tooltip com data, preço e fornecedor.
  - Tabela compacta abaixo (data, preço, fornecedor).
- `components/purchase-history.tsx`:
  - Filtro de período (ano/mês).
  - Cartões: total gasto, nº de compras, ticket médio.
  - Gráfico de barras: gasto por mês.
  - Gráfico de barras: gasto por fornecedor.
  - Linha: preço unitário pago ao longo do tempo, uma linha por fornecedor.
  - Tabela de compras (data, fornecedor, qtd + unidade, unitário, total, obs) com
    ação de excluir/estornar.

## Regras e casos de borda

- Select de ingrediente lista só fornecedores ativos, mais o fornecedor já
  vinculado mesmo que inativo.
- Select de compra lista todos os fornecedores, com os inativos sinalizados;
  permite lançamento retroativo.
- Nome de fornecedor é único por restaurante (comparação exata; sem
  case-insensitive no SQLite).
- Quantidade e valor total devem ser maiores que zero; unitário arredondado a
  2 casas para exibição, mas gravado com precisão.
- Compra excluída devolve estoque; sem estoque suficiente, 409 com mensagem.
- Ingrediente desativado continua com históricos acessíveis.
- Unidade de ingrediente com compras não pode ser alterada; o campo aparece
  desabilitado e a API recusa com 409.
- Período do histórico sem dados mostra estado vazio, não gráfico quebrado.
- Datas exibidas em `dd/MM/yyyy`; eixo dos gráficos agrupado por mês/ano.

## Testes

Backend (Jest, padrão dos `*.spec.ts` existentes):

- `suppliers.service.spec.ts`: cria, lista, atualiza, desativa; 404 fora do
  restaurante.
- `ingredients.service.spec.ts` (estender): compra incrementa estoque e calcula
  unitário; estorno subtrai; estorno recusado quando zeraria negativo; histórico
  de preço grava `supplierId`; evento `ingredient.price_updated` continua
  disparando; troca de unidade com compras é recusada com 409.
- DTOs: campos obrigatórios de fornecedor e de compra.

Frontend (Jest + Testing Library):

- `supplier-form.test.tsx`: bloqueia sem nome/contato/endereço/estado/cidade;
  país vem preenchido e desabilitado; trocar estado limpa cidade.
- `ingredient-form.test.tsx`: fornecedor aparece como select; `+` aponta para
  `/suppliers`.
- `modulos/page.test.tsx` (estender): admin vê o card Fornecedor.
- Testes existentes precisam continuar verdes.

Fluxo manual de aceite:

1. `/modulos` → Fornecedor → criar um fornecedor com todos os obrigatórios.
2. Editar ingrediente → escolher fornecedor no select → salvar.
3. Registrar Compra → estoque sobe, compra aparece no histórico.
4. Histórico de Preço mostra pontos com fornecedor.
5. Histórico de Compras mostra gasto por mês e por fornecedor.
6. Desativar fornecedor → some do select, permanece nos históricos.

## Critérios de aceite

- [ ] Existe card "Fornecedor" em `/modulos` para ADMIN.
- [ ] `/suppliers` lista, cria, edita e desativa fornecedores do restaurante.
- [ ] País é sempre Brasil, preenchido e desabilitado; estado e cidade são
  selects; cidade depende do estado.
- [ ] Nome, Contato, Endereço, Cidade, Estado são obrigatórios.
- [ ] Fornecedores legados foram migrados e os ingredientes continuam
  vinculados.
- [ ] Formulário de ingrediente usa select de fornecedor e `+` para `/suppliers`.
- [ ] Registrar Compra soma estoque e fica registrada.
- [ ] Existem dois botões de histórico, com nomes claros.
- [ ] Histórico de Preço considera data, valor e fornecedor.
- [ ] Histórico de Compras considera data, valor, quantidade, fornecedor, mês e
  ano.
- [ ] Compras futuras de NF podem ser gravadas com `source = INVOICE` e
  `externalRef` sem mudar o modelo.
- [ ] Unidade de ingrediente com compras não pode ser trocada (campo
  desabilitado e 409 na API).
