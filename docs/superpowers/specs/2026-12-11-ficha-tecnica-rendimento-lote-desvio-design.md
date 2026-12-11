# Ficha Técnica, Rendimento, Lote e Desvio — Desenho

Data: 2026-12-11
Repositórios afetados: `gercoz-backend`, `gercoz-frontend`
Fontes: `Gastro Intelligence — Caderno Técnico de Implantação v1.0` (09/12/2026) e
`Checkpoint de Desenvolvimento v1.0` (11/12/2026)

## Intenção

Hoje o Gercoz é um PDV com estoque: ingrediente, produto, uma receita simples
(`RecipeItem`), compra, pedido, KDS e dashboard. Não existe ficha técnica
versionada, não existe rendimento (FC/FCo), não existe lote de produção com
consumo real e não existe desvio com ação corretiva.

Os dois documentos do Chef Aluisio descrevem um ciclo operacional completo:
cadastrar insumos → criar ficha e revisão → homologar fatores de rendimento →
planejar lote → registrar consumo e controles → apurar produção, perdas e custo
→ tratar desvios → aprovar e exportar. O objetivo deste projeto é transformar
esse ciclo em sistema, começando pela base de dados correta.

## Objetivo do teste com o Chef

Subir uma versão acessível por túnel Cloudflare, deixar o Chef usar sozinho e
ouvir o que ele aponta. O teste é bem-sucedido se ele conseguir, sem o Rodrigo
do lado:

1. abrir uma ficha aprovada e entender o que ela produz;
2. criar e aprovar uma revisão;
3. planejar um lote a partir dela;
4. registrar o que realmente aconteceu na bancada;
5. ver a diferença entre planejado e realizado;
6. abrir, tratar e encerrar um desvio;
7. revisar a ficha sem perder o histórico do lote.

O que o teste precisa revelar é onde o vocabulário e a ordem das telas não
batem com a cabeça de quem está na cozinha — algo que uma conversa não mostra.

## O que existe hoje (reaproveitamento)

| Hoje | Reaproveitamento |
| --- | --- |
| `Restaurant`, `User`, `UserRestaurant`, JWT + refresh, seleção de empresa | Mantém. Base do isolamento multi-empresa. |
| `Ingredient`, `Supplier`, `Purchase`, `IngredientPriceHistory` | Mantém, com `Decimal`, `sku` e snapshot de preço. |
| `Product`, `RecipeItem`, `Category`, `Order`, `OrderItem`, `KDS` | Mantém. Produto pode apontar para uma ficha técnica; a receita simples fica como está. |
| `PrismaService` com extensão de tenant | A extensão sai. O isolamento passa a ser explícito nos services, como já é na prática. |
| Padrão Nest (controller + service + DTO + Jest) e Next (App Router + React Query + shadcn) | Mantém. |
| SQLite, adapters `better-sqlite3`, migrações SQLite, `Float` | Sai. Substituído por Postgres + `Decimal`. |

## Escopo

Dentro:

- Migração da base de SQLite para Postgres (schema, adapters, seed, testes).
- Ficha técnica com revisões, itens, subreceitas, etapas, alergênicos e
  aprovação imutável.
- Motor de cálculo de rendimento, compra, porções, sobra e custo.
- Fatores de rendimento com origem, ensaio, homologação e vigência.
- Ensaio de rendimento AF-R07.
- Ordem/lote de produção e diário AF-R13 (consumo, equipe, equipamento,
  controles, fechamento).
- Ocorrência e ação corretiva AF-R14 (estados, contenção, causa, eficácia).
- Permissões por ação, trilha de auditoria e exportação da ficha e do diário.
- Seed de demonstração e ambiente de teste acessível por túnel.

Fora (não-objetivos deste ciclo):

- Leitura de nota fiscal por e-mail/IA. O modelo de compra já acomoda
  `source = INVOICE` e `externalRef`.
- CMV gerencial por período. O piloto mostra custo técnico da porção; CMV exige
  base de vendas e período e fica para depois.
- PDF gerado no servidor. A exportação do piloto é impressão do navegador +
  CSV/JSON.
- Controle de estoque por movimentação (entrada/saída/saldo). O estoque continua
  como número no ingrediente.
- Conversão entre massa e volume por densidade. Sem fator específico, a API
  recusa.
- Modo offline, aplicativo nativo, multilíngue e integrações externas.
- Homologação automática de fator bibliográfico. Fator só passa a valer com
  aprovação humana.
- Migração dos dados atuais. O ambiente é de teste; o schema nasce limpo.

Anti-objetivos (mesmo que tecnicamente funcione, é falha):

- Uma ficha bonita que não fecha o ciclo até o lote e o desvio.
- Editar uma revisão aprovada e mudar o histórico de um lote.
- Converter unidade silenciosamente e esconder uma conta errada.
- Encerrar desvio sem evidência de eficácia.
- Fechar lote sem registrar o que realmente foi consumido e produzido.
- Deixar o Chef dependente do Rodrigo para operar a tela.

## Decisões do usuário

- O caminho é Postgres; "transformar tudo".
- O veículo é um novo módulo de ficha técnica dentro do Gercoz.
- O escopo inclui rendimento, revisão imutável, lote, desvio e o que for
  necessário para chegar lá.
- O teste será acessível por túnel Cloudflare; o Chef usa sozinho e aponta
  melhorias.
- O ambiente atual é de teste: não há dados de produção a preservar.

## Decisões do construtor (revisáveis)

1. **Postgres local em Docker no piloto.** `postgres:16` via
   `docker-compose.yml`, backend e frontend na máquina do Rodrigo, dois hostnames
   estáveis no túnel (app e API). Migrar para Postgres gerenciado depois é troca
   de `DATABASE_URL`, não de código. O teste depende da máquina ligada — aceito
   para a primeira rodada.
2. **Schema nasce limpo.** Como não há dados de produção, apagamos as migrações
   SQLite e criamos uma migração baseline Postgres. O script legado
   `migrate-suppliers.ts` e a ordem de deploy documentada deixam de valer.
3. **Quatro módulos Nest**, não um: `technical-sheets`, `yields`, `production`,
   `deviations`. O cálculo vive em `src/technical-sheets/calculation/` como
   funções puras, usadas pelos quatro.
4. **`Decimal` em todo dinheiro, massa, volume e fator.** Massa/volume
   `Decimal(12,4)`, fator `Decimal(10,6)`, dinheiro `Decimal(12,4)`; cálculo com
   precisão cheia e arredondamento só na exibição. A API aceita número ou string
   com vírgula e devolve **número** (um interceptor converte `Decimal` para
   número no JSON), para não quebrar as telas atuais; a precisão vive no banco e
   no cálculo.
5. **Novo papel `CHEF`.** Cozinheiro (`COOK`) continua só KDS. `CHEF` cria e
   aprova ficha, opera lote e trata desvio. `ADMIN` tem tudo. A aprovação é uma
   checagem de papel no servidor, não um botão escondido.
6. **Revisão aprovada é imutável na API e no banco.** Não existe `PATCH` de
   revisão aprovada; alterar cria uma cópia `DRAFT` com `revisionNumber + 1`.
   `supersededAt` é metadado de sistema, não conteúdo editável.
7. **Subreceita aponta para uma revisão aprovada específica.** O grafo é
   validado contra ciclo (DFS) na gravação e na aprovação. Custo e rendimento da
   subreceita entram no pai pela revisão fixa.
8. **Preço é snapshot no consumo.** O lote grava `unitPrice` e
   `priceValidFrom` na hora; mudar o preço do insumo depois não reescreve o
   custo do lote. Preço ausente marca o custo como incompleto, não como zero.
9. **CMV fica fora do piloto.** O indicador do lote é custo técnico por porção
   conforme. CMV gerencial entra quando existir base de vendas confiável.
10. **Exportação é impressão + CSV.** Sem biblioteca de PDF no primeiro ciclo.
11. **Telas de bancada primeiro.** Formulários longos em etapas, campos
    numéricos grandes, teclado numérico, totais fixos e confirmação clara de
    fechamento. O piloto será usado provavelmente em tablet/notebook na cozinha.
12. **Auditoria genérica.** Um `AuditLog` por restaurante registra correção de
    lote fechado, transição de desvio e aprovação de revisão, com usuário e
    horário.
13. **Seed com o exemplo dos documentos.** Restaurante "Portela", usuário do
    Chef, uma ficha de proteína (PB 5,50 kg → PL 5,00 kg → PC 3,60 kg, porção
    150 g) e uma ficha real de prato, se o Chef informar. O cenário de aceite
    usa 24 × 150 g.
14. **Preço continua por `Ingredient.unit`.** `costPrice` e
    `priceHistory.price` são preço por unidade de compra/estoque do insumo. Não
    existe `purchaseUnit` separado neste ciclo; o consumo converte a quantidade
    para `ingredient.unit` antes de multiplicar. A conta de custo de produto
    existente (`quantity × costPrice`) não muda nesta fase.
15. **Rendimento da ficha é declarado; compra é por componente.**
    `yieldWeight` é a meta útil da ficha inteira, informada na revisão. A
    necessidade de compra nunca usa o PC da ficha inteira: escala os itens pela
    razão `meta útil / yieldWeight` e calcula por linha, com o FC/FCo daquele
    componente. Para ficha de um componente só (proteína), coincide com a
    fórmula dos documentos.
16. **Subreceita é explodida até o insumo folha.** A linha da subreceita é
    quantidade de subreceita pronta; o fator de escala é `quantidade da linha /
    yieldWeight da revisão da subreceita`. O lote guarda consumo por insumo
    folha, com o custo rolado; planejado × realizado também é por folha.
17. **FC/FCo são congelados na revisão aprovada.** No DRAFT, o valor vem do
    fator aprovado mais específico e vigente; ao aprovar, `fc`, `fco`, `factorId`
    e `factorSource` ficam gravados na linha. Mudar fator depois não altera
    revisão aprovada nem lote. Valor manual só quando não existe fator aprovado.
    Desempate: mais específico (insumo + corte + método + equipamento + ponto) e,
    entre iguais, o mais recente aprovado.
18. **A extensão de tenant atual sai.** Ela nunca é populada em produção e
    inclui modelos sem `restaurantId`. O isolamento continua explícito nos
    services, com testes de acesso cruzado. Não ativamos a extensão neste ciclo.
19. **Correção de lote fechado é endpoint próprio.**
    `POST /production/orders/:id/correct` (ADMIN) grava `AuditLog` antes/depois,
    incrementa `version` e mantém `CLOSED`. `CANCELLED` só a partir de `PLANNED`
    ou `IN_PROGRESS`.
20. **Aprovar v2 supersede v1.** A revisão aprovada anterior recebe
    `supersededAt`; novos lotes só usam a revisão aprovada não supersedida.
    Lotes existentes permanecem em v1.
21. **Eficácia é booleana.** `verificationPassed Boolean?`; `close` exige `true`.
    Resultado `false` volta para `IN_TREATMENT`. `/transition` não encerra;
    `close` é rota própria.
22. **Produto continua com custo de `RecipeItem`.** O vínculo
    `TechnicalSheet.productId` serve para navegação e uso futuro; listagem,
    dashboard e modal de ficha do produto não mudam neste ciclo. O custo do lote
    é a fonte para produção.
23. **Consumo de lote não mexe no estoque.** Estoque continua entrada-only por
    compra. O lote registra consumo real sem baixa; controle de movimentação
    fica para depois.
24. **CHEF pode criar/editar insumo, fornecedor e compra.** Sem isso o teste
    trava fora do seed. O Chefe não gerencia usuários nem preço de venda.
25. **Agregação de ensaios é por coleta.** `POST /yields/trials/aggregate`
    recebe os critérios e devolve ΣPC/ΣPL, contagem, mínimo e máximo;
    `POST /yields/factors/from-trials` cria fator `MEASURED`. Comparável = mesmo
    insumo, método, equipamento, ponto de pesagem e base.
26. **Massa↔volume é sempre 400 neste ciclo.** Sem densidade e sem campo novo.

## Ordem de implementação

A ordem não é negociável: cada fase depende da anterior.

0. **Base Postgres** — schema, adapters, migração baseline, seed, testes verdes,
   ambiente Docker e túnel.
1. **Ficha e revisão** — CRUD, itens, etapas, alergênicos, aprovação imutável,
   motor de cálculo, custo por porção, telas de ficha.
2. **Rendimento** — fatores, ensaio AF-R07, homologação, uso do fator no cálculo
   e na necessidade de compra.
3. **Lote e diário** — ordem, consumo com preço snapshot, controles,
   planejado × realizado, fechamento e exportação.
4. **Desvio** — AF-R14, máquina de estados, evidência e encerramento.
5. **Piloto** — seed final, usuário do Chef, túnel, roteiro de teste e correções
   apontadas.

## Migração para Postgres

### Mudanças de infraestrutura

- `docker-compose.yml` na raiz do workspace com `postgres:16`, volume nomeado,
  healthcheck e banco separado para teste.
- `prisma/schema.prisma`: `provider = "postgresql"`.
- `@prisma/adapter-pg` + `pg` no backend; remover `@prisma/adapter-better-sqlite3`
  e `better-sqlite3`.
- `PrismaService` e `prisma/seed.ts` passam a construir o client com o adapter
  Postgres.
- `.env` e `.env.example`: `DATABASE_URL=postgresql://...`.
- Remover as migrações SQLite e gerar uma migração baseline.
- `test:e2e` sobe o banco de teste, roda `prisma migrate deploy` e aponta
  `DATABASE_URL` para ele.

### Mudanças de comportamento

- `contains` passa a usar `mode: 'insensitive'` onde a busca era case-insensitive
  na prática.
- Comparações de `Decimal` não usam `===` de número; usar `.equals` ou comparar
  strings normalizadas.
- `DateTime` vira `timestamptz` (`@db.Timestamptz(3)`) nos campos de operação.
- `Json` do Postgres é usado no `AuditLog`.
- `Float` some de preço, quantidade, desconto e custo. A API devolve número via
  interceptor; o frontend continua formatando como hoje.

### Isolamento por restaurante

A extensão com `AsyncLocalStorage` nunca é populada em produção e inclui modelos
sem coluna `restaurantId` (`User`, `RefreshToken`, `RecipeItem`, `OrderItem`).
Em vez de consertar uma camada que hoje é código morto, ela sai:

- remover `tenantStorage`, `TENANT_MODELS` e o `$extends` do `PrismaService`;
- cada service filtra `restaurantId` explicitamente em leitura e escrita,
  inclusive em operações aninhadas e exports;
- testes de acesso cruzado em ficha, lote, desvio, insumo e export.

É mais simples, mais previsível e não depende de mágica de middleware.

## Modelo de dados (Prisma / Postgres)

### Enums

```prisma
enum UserRole {
  ADMIN
  CHEF
  CASHIER
  COOK
}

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

enum ProductionStatus {
  PLANNED
  IN_PROGRESS
  CLOSED
  CANCELLED
}

enum ControlType {
  TEMPERATURE
  TIME
  WEIGHT
  PH
  SENSORY
  OTHER
}

enum DeviationStatus {
  OPEN
  CONTAINED
  IN_TREATMENT
  IN_VERIFICATION
  CLOSED
}

enum Severity {
  LOW
  MEDIUM
  HIGH
  CRITICAL
}

enum LeftoverPolicy {
  ALL_TO_PORTIONS
  LEFTOVER_SEPARATE
  DISCOUNT_FROM_COST
}
```

### Ficha e revisão

```prisma
model TechnicalSheet {
  id             String   @id @default(cuid())
  restaurantId   String
  code           String   // código da ficha / SKU
  name           String   // nome técnico
  commercialName String?
  category       String?
  sector         String?
  productId      String?  @unique
  isActive       Boolean  @default(true)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  restaurant Restaurant @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  product    Product?   @relation(fields: [productId], references: [id])
  revisions  TechnicalSheetRevision[]

  @@unique([restaurantId, code])
  @@index([restaurantId, name])
}

model TechnicalSheetRevision {
  id               String         @id @default(cuid())
  sheetId          String
  revisionNumber   Int
  status           RevisionStatus @default(DRAFT)
  yieldWeight      Decimal?       @db.Decimal(12, 4)
  yieldUnit        Unit           @default(KG)
  standardPortion  Decimal?       @db.Decimal(12, 4)
  portionUnit      Unit           @default(G)
  plannedPortions  Int?
  leftoverPolicy   LeftoverPolicy @default(ALL_TO_PORTIONS)
  packagingCost    Decimal?       @db.Decimal(12, 4)
  otherCosts       Decimal?       @db.Decimal(12, 4)
  changeReason     String?
  notes            String?
  createdBy        String
  approvedBy       String?
  approvedAt       DateTime?      @db.Timestamptz(3)
  validFrom        DateTime?      @db.Timestamptz(3)
  supersededAt     DateTime?      @db.Timestamptz(3)
  createdAt        DateTime       @default(now())
  updatedAt        DateTime       @updatedAt

  sheet          TechnicalSheet @relation(fields: [sheetId], references: [id], onDelete: Cascade)
  createdByUser  User           @relation("RevisionCreatedBy", fields: [createdBy], references: [id])
  approvedByUser User?          @relation("RevisionApprovedBy", fields: [approvedBy], references: [id])
  items          SheetItem[]
  subrecipeItems SheetItem[] @relation("SubrecipeItems")
  steps          SheetStep[]
  allergens      SheetAllergen[]
  productionOrders ProductionOrder[]
  yieldTrials    YieldTrial[]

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
  factorId            String?
  factorSource        String?
  notes               String?

  revision          TechnicalSheetRevision @relation(fields: [revisionId], references: [id], onDelete: Cascade)
  ingredient        Ingredient?            @relation(fields: [ingredientId], references: [id])
  subrecipeRevision TechnicalSheetRevision? @relation("SubrecipeItems", fields: [subrecipeRevisionId], references: [id])
  factor            YieldFactor?            @relation(fields: [factorId], references: [id])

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
  id                      String  @id @default(cuid())
  revisionId              String
  name                    String
  sourceItemId            String?
  crossContaminationRisk  Boolean @default(false)
  notes                   String?

  revision TechnicalSheetRevision @relation(fields: [revisionId], references: [id], onDelete: Cascade)
}
```

### Rendimento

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
  createdAt      DateTime     @default(now())

  restaurant  Restaurant  @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  ingredient  Ingredient? @relation(fields: [ingredientId], references: [id])
  trials      YieldTrial[]
  sheetItems  SheetItem[]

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
  createdAt       DateTime  @default(now())

  restaurant    Restaurant              @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  sheetRevision TechnicalSheetRevision? @relation(fields: [sheetRevisionId], references: [id])
  factor        YieldFactor?            @relation(fields: [factorId], references: [id])

  @@index([restaurantId, lotCode])
  @@index([restaurantId, ingredientId, performedAt])
}
```

### Lote e diário

```prisma
model ProductionOrder {
  id                String           @id @default(cuid())
  restaurantId      String
  code              String
  sheetRevisionId   String
  status            ProductionStatus @default(PLANNED)
  plannedWeight     Decimal?         @db.Decimal(12, 4)
  plannedPortions   Int?
  actualWeight      Decimal?         @db.Decimal(12, 4)
  actualPortions    Int?
  rejectedPortions  Int?
  leftoverWeight    Decimal?         @db.Decimal(12, 4)
  leftoverDestination String?
  packagingCost     Decimal?         @db.Decimal(12, 4)
  otherCosts        Decimal?         @db.Decimal(12, 4)
  equipment         String?
  program           String?
  gn                String?
  batches           Int?
  shift             String?
  team              String?
  startAt           DateTime?        @db.Timestamptz(3)
  endAt             DateTime?        @db.Timestamptz(3)
  notes             String?
  version           Int              @default(1)
  createdBy         String
  closedBy          String?
  closedAt          DateTime?        @db.Timestamptz(3)
  createdAt         DateTime         @default(now())
  updatedAt         DateTime         @updatedAt

  restaurant    Restaurant              @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  sheetRevision TechnicalSheetRevision @relation(fields: [sheetRevisionId], references: [id])
  consumptions  ProductionConsumption[]
  controls      ProductionControl[]
  deviations    Deviation[]

  @@unique([restaurantId, code])
  @@index([restaurantId, status, startAt])
}

model ProductionConsumption {
  id             String   @id @default(cuid())
  orderId        String
  ingredientId   String
  sourceLot      String?
  quantity       Decimal  @db.Decimal(12, 4)
  unit           Unit
  unitPrice      Decimal? @db.Decimal(12, 4)
  priceValidFrom DateTime? @db.Timestamptz(3)
  priceMissing   Boolean  @default(false)
  notes          String?

  order      ProductionOrder @relation(fields: [orderId], references: [id], onDelete: Cascade)
  ingredient Ingredient      @relation(fields: [ingredientId], references: [id])

  @@index([orderId])
}

model ProductionControl {
  id         String      @id @default(cuid())
  orderId    String
  stepId     String?
  type       ControlType
  measuredAt DateTime    @db.Timestamptz(3)
  value      Decimal     @db.Decimal(12, 4)
  unit       String
  limitMin   Decimal?    @db.Decimal(12, 4)
  limitMax   Decimal?    @db.Decimal(12, 4)
  popRef     String?
  operator   String?
  action     String?
  notes      String?

  order ProductionOrder @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@index([orderId, measuredAt])
}
```

### Desvio e auditoria

```prisma
model Deviation {
  id                 String           @id @default(cuid())
  restaurantId       String
  orderId            String?
  code               String
  openedAt           DateTime         @db.Timestamptz(3)
  originStep         String?
  requirement        String
  severity           Severity
  impactedQuantity   Decimal?         @db.Decimal(12, 4)
  description        String
  containment        String?
  cause              String?
  correctiveAction   String?
  disposition        String?
  responsible        String?
  dueAt              DateTime?        @db.Timestamptz(3)
  status             DeviationStatus  @default(OPEN)
  verificationMethod String?
  verificationResult String?
  verificationPassed Boolean?
  evidence           String?
  verifiedBy         String?
  verifiedAt         DateTime?        @db.Timestamptz(3)
  closedAt           DateTime?        @db.Timestamptz(3)
  reopenedAt         DateTime?        @db.Timestamptz(3)
  newDueAt           DateTime?        @db.Timestamptz(3)
  version            Int              @default(1)
  createdBy          String
  createdAt          DateTime         @default(now())
  updatedAt          DateTime         @updatedAt

  restaurant Restaurant       @relation(fields: [restaurantId], references: [id], onDelete: Cascade)
  order      ProductionOrder? @relation(fields: [orderId], references: [id])
  events     DeviationEvent[]

  @@unique([restaurantId, code])
  @@index([restaurantId, status, openedAt])
}

model DeviationEvent {
  id          String           @id @default(cuid())
  deviationId String
  fromStatus  DeviationStatus?
  toStatus    DeviationStatus
  userId      String
  at          DateTime         @db.Timestamptz(3) @default(now())
  notes       String?

  deviation Deviation @relation(fields: [deviationId], references: [id], onDelete: Cascade)

  @@index([deviationId, at])
}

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

### Alterações nos modelos existentes

- `UserRole`: adiciona `CHEF`.
- `Ingredient`: adiciona `sku String?`, relação `sheetItems SheetItem[]`,
  `yieldFactors YieldFactor[]`, `consumptions ProductionConsumption[]`.
  `unit` continua sendo a unidade de compra/estoque e a base do `costPrice`; não
  há `purchaseUnit` separado.
- `Product`: adiciona `technicalSheet TechnicalSheet?`.
- `Restaurant`: relações inversas para ficha, fator, ensaio, lote e desvio.
- `User`: relações de criação/aprovação/verificação e `auditLogs`.
- `IngredientPriceHistory`: `price` vira `Decimal(12,4)`; `changedAt` continua
  sendo o início da vigência.
- `Purchase`, `Product.salePrice`, `OrderItem.unitPrice`, `Order.discount`:
  `Float` → `Decimal(12,4)`.
- `RecipeItem.quantity`: `Float` → `Decimal(12,4)`.
- `common/prisma.service.ts`: remover `TENANT_MODELS`, `tenantStorage` e o
  `$extends`; o filtro por restaurante fica explícito nos services.

## Cálculo (funções puras)

`src/technical-sheets/calculation/` com funções sem Prisma, testadas isoladas:

- `fc(pb, pl) = pb / pl`
- `fco(pc, pl) = pc / pl`
- `globalYield(pc, pb) = pc / pb` e a checagem `globalYield == fco / fc`
- `purchaseNeedFromPc(targetPc, fco, fc) = targetPc / fco * fc` (fórmula de um
  componente, usada também pela linha em base PC)
- `plannedPortions(pc, portion) = floor(pc / portion)`
- `leftover(pc, portions, portion) = pc - portions * portion`
- `scaleForTarget(targetUseful, revisionYield) = targetUseful / revisionYield`
- `purchaseNeedForItem(itemNetQty, base, fc, fco)`:
  - base `PB`: a quantidade já é bruta;
  - base `PL`: `itemNetQty × fc`;
  - base `PC`: `itemNetQty / fco × fc`.
- `subrecipeScale(parentQty, subRevision) = parentQty / subRevision.yieldWeight`
- `lotCost(consumptions) = Σ (quantidade convertida para ingredient.unit × preço vigente)`
- `costPerPortion(cost, conformingPortions, leftoverPolicy, leftoverValue)`
- `adherence(actualPortions, plannedPortions) = actual / planned`
- `deviationPortions(actual, planned) = actual - planned`

Regras:

- Toda massa da mesma equação na mesma unidade e base; conversão só dentro da
  mesma dimensão (G↔KG, ML↔L). Massa↔volume é sempre 400 neste ciclo.
- Ficha de um componente: `targetUseful` é o PC alvo e a conta é a dos
  documentos. Ficha de vários itens: `targetUseful = porções alvo × porção
  padrão`; cada item é escalado por `targetUseful / yieldWeight` e a compra é
  calculada por linha, nunca pelo PC total da ficha.
- Subreceita entra pela quantidade de preparo pronta. O lote explode a
  subreceita até o insumo folha com `parentQty / yieldWeight`, recursivamente; o
  custo sobe rolado e o consumo é gravado por folha.
- FC/FCo usados no cálculo vêm do snapshot da revisão aprovada. Fator novo não
  reescreve revisão nem lote.
- FCo pode ser maior que 1; nada de clampar em 1.
- Preço ausente marca `costComplete = false`; não vira zero.
- Precisão cheia interna; arredondamento só na resposta de exibição.
- Zero e ausente são diferentes: campo em branco é ausente; zero é medido quando
  permitido.
- Denominador zero, quantidade negativa e unidade incompatível são recusados
  com 400.

## API (NestJS)

Permissões: `ADMIN` tudo; `CHEF` ficha, lote, desvio, aprovação, além de
insumo/fornecedor/compra; `COOK` leitura de lote e KDS; `CASHIER` sem acesso.
O Chefe não gerencia usuários nem preço de venda.

Fichas:

- `GET /technical-sheets?isActive=&name=`
- `POST /technical-sheets`
- `GET /technical-sheets/:id`
- `PATCH /technical-sheets/:id`
- `DELETE /technical-sheets/:id` (desativa)
- `GET /technical-sheets/:id/revisions`
- `POST /technical-sheets/:id/revisions` (cria DRAFT a partir da última aprovada)
- `GET /technical-sheets/:id/revisions/:revisionId`
- `PATCH /technical-sheets/:id/revisions/:revisionId` (só DRAFT)
- `POST /technical-sheets/:id/revisions/:revisionId/approve`
- `POST /technical-sheets/:id/revisions/:revisionId/submit`
- `POST /technical-sheets/calculate` (prévia de totais sem gravar)
- `GET /technical-sheets/:id/revisions/:revisionId/export?format=csv`

Rendimento:

- `GET /yields/factors?ingredientId=&status=`
- `POST /yields/factors`
- `PATCH /yields/factors/:id` (só não aprovado)
- `POST /yields/factors/:id/approve`
- `DELETE /yields/factors/:id` (inativa)
- `GET /yields/trials?sheetRevisionId=&ingredientId=`
- `POST /yields/trials`
- `GET /yields/trials/:id`
- `POST /yields/trials/aggregate` (ΣPC/ΣPL, contagem, mínimo e máximo por
  insumo + método + equipamento + ponto de pesagem + base)
- `POST /yields/factors/from-trials` (cria fator `MEASURED` a partir da coleta)

Produção:

- `GET /production/orders?status=&from=&to=`
- `POST /production/orders` (idempotente por `code`)
- `GET /production/orders/:id`
- `PATCH /production/orders/:id` (planejado, só PLANNED)
- `POST /production/orders/:id/start`
- `POST /production/orders/:id/consumptions`
- `PATCH /production/orders/:id/consumptions/:consumptionId`
- `DELETE /production/orders/:id/consumptions/:consumptionId`
- `POST /production/orders/:id/controls`
- `POST /production/orders/:id/close`
- `POST /production/orders/:id/correct` (ADMIN; `AuditLog` antes/depois, mantém
  `CLOSED`)
- `POST /production/orders/:id/cancel` (só `PLANNED`/`IN_PROGRESS`)
- `GET /production/orders/:id/export?format=csv`

Desvios:

- `GET /deviations?status=&severity=&orderId=`
- `POST /deviations`
- `GET /deviations/:id`
- `POST /deviations/:id/transition` (`contain`, `treat`, `verify`, `reopen`; não
  encerra)
- `POST /deviations/:id/verify` (`verificationPassed`, resultado, evidência e
  verificador)
- `POST /deviations/:id/close` (exige `verificationPassed = true`)

## Frontend

Rotas novas:

- `/fichas` — lista com código, nome, status, última revisão e responsável.
- `/fichas/nova` — cabeçalho + primeira revisão.
- `/fichas/[id]` — revisão corrente, abas Formulação, Processo, Rendimento,
  Custos e Histórico.
- `/fichas/[id]/revisoes/[revisionId]` — editor da revisão (DRAFT).
- `/producao` — lista de lotes por status.
- `/producao/novo` — escolher revisão aprovada, meta de porções/peso e ver a
  necessidade de compra calculada.
- `/producao/[id]` — bancada: consumo, controles, planejado × realizado,
  fechamento.
- `/desvios` — lista por estado e gravidade.
- `/desvios/[id]` — detalhe, transições, evidência e encerramento.

Componentes e padrões:

- `use-technical-sheets`, `use-yields`, `use-production`, `use-deviations` no
  padrão dos hooks atuais.
- Editor de itens com linha repetível: insumo ou subreceita, base PB/PL/PC,
  quantidade, unidade, FC/FCo herdado ou manual.
- Totais fixos no rodapé do editor: rendimento, porções, sobra e custo por
  porção, com aviso de preço ausente.
- Aprovação com diálogo de confirmação e motivo da revisão.
- Bancada com botões grandes, teclado numérico e confirmação de fechamento.
- Card "Fichas Técnicas", "Produção" e "Desvios" em `/modulos` para ADMIN e
  CHEF; rótulo de papel `CHEF`.
- Layout responsivo para tablet; sem depender de hover.

## Regras e casos de borda

- Revisão aprovada não aceita `PATCH`; a API responde 409 e a tela oferece
  "criar nova revisão".
- Aprovar uma revisão nova grava `supersededAt` na aprovada anterior. Novos lotes
  só aceitam a revisão aprovada não supersedida; lotes existentes continuam na
  revisão antiga.
- Lote guarda a revisão fixa; aprovar v2 não altera lote de v1.
- Subreceita só referencia revisão aprovada; ciclo é recusado com 400.
- Fator só entra na revisão se `status = APPROVED` e vigente no momento do
  congelamento; fator `REFERENCE` aparece como estimativa, nunca como padrão
  homologado. O valor congelado na linha é o que vale para sempre.
- Fator com FCo > 1 é válido (absorção de água).
- Necessidade de compra é por linha: ficha de um componente usa o PC alvo dele;
  ficha de vários itens escala pelo rendimento declarado e calcula cada insumo
  separadamente.
- Porções previstas usam parte inteira; sobra é o resto; política de sobra é
  explícita na revisão.
- Custo do lote usa consumo real e preço vigente; devoluções e sobras entram em
  campos próprios. Consumo não movimenta `Ingredient.stock`.
- Custo por porção divide pelas porções conformes; se o lote inteiro for
  imputado às porções, usa o custo total.
- Preço ausente deixa o custo incompleto e visível; não bloqueia o registro.
- Fechamento de lote exige peso/porções realizados; desvio aberto não impede o
  fechamento, mas fica listado no lote.
- Correção de lote fechado usa `POST /correct`, exige ADMIN, grava `AuditLog`
  com antes e depois, incrementa `version` e não reabre o lote.
- Desvio: `OPEN → CONTAINED → IN_TREATMENT → IN_VERIFICATION → CLOSED`; sem
  eficácia (`verificationPassed = false`), volta para `IN_TREATMENT`; reabertura
  grava evento e novo prazo.
- Encerramento exige método, resultado, evidência, verificador, data e
  `verificationPassed = true`.
- Massa↔volume é recusado com 400 neste ciclo; não há campo de densidade.
- Produto continua calculando custo por `RecipeItem`; o vínculo com ficha não
  muda listagem, dashboard nem o modal de ficha do produto.
- Reenvio do mesmo `code` de lote não duplica; edição concorrente usa `version` e
  responde 409.
- Acesso cruzado entre restaurantes é negado no servidor, inclusive em
  subconsultas e exports.

## Testes

Backend (Jest):

- Cálculo: exemplo dos documentos (PB 5,50 / PL 5,00 / PC 3,60 → FC 1,10, FCo
  0,72, global 65,45%, 24 porções, compra 13,75 kg para 9 kg); FCo > 1; kg↔g;
  massa↔volume recusado; zero × ausente; arredondamento só na exibição.
- Ficha: criar, editar DRAFT, submeter, aprovar; `PATCH` em aprovada → 409;
  nova revisão copia itens e preserva v1; aprovar v2 supersede v1 e bloqueia
  lote novo em v1; subreceita circular → 400; FC/FCo congelados na aprovação não
  mudam quando o fator muda.
- Rendimento: fator `REFERENCE` não entra como homologado; aprovação exige
  usuário; agregado ΣPC/ΣPL por insumo + método + equipamento + ponto; fator
  `MEASURED` nasce da coleta; vigência.
- Cálculo de ficha multi-item: escala pelo rendimento declarado e calcula compra
  por linha; subreceita explode até folha com `parentQty / yieldWeight`.
- Lote: consumo grava preço snapshot e não move estoque; preço ausente marca
  incompleto; fechar calcula aderência e custo; reenvio não duplica; edição
  concorrente → 409; lote fechado não muda com v2; correção grava `AuditLog`;
  cancelamento só antes de fechar.
- Desvio: matriz de transições; fechar sem `verificationPassed = true` → 409;
  ineficácia volta para tratamento; reabertura grava evento.
- Produto: custo e dashboard continuam vindo de `RecipeItem`; vínculo com ficha
  não altera a resposta existente.
- Tenant: acesso cruzado negado em ficha, lote, desvio, insumo e export.
- Migração: suíte inteira roda em Postgres limpo.

Frontend (Jest + Testing Library):

- Editor de ficha bloqueia aprovação sem itens/porção; mostra totais; avisa preço
  ausente; botão de nova revisão em aprovada.
- Planejamento de lote mostra necessidade de compra e porções.
- Bancada exige realizado antes de fechar; mostra desvio de porções.
- Desvio não encerra sem evidência.
- `/modulos` mostra os cards para ADMIN e CHEF.
- Testes existentes continuam verdes.

Roteiro manual do piloto (cenário dos documentos):

1. Ficha aprovada v1, meta 24 × 150 g = 3,60 kg.
2. Produzir 3,30 kg úteis e 22 porções conformes, custo real R$ 200,00.
3. Sistema mostra −2 porções, aderência 91,67% e R$ 9,09 por porção.
4. Abrir AF-R14 por rendimento abaixo da meta, com responsável e prazo.
5. Registrar causa, ação, evidência e verificação; encerrar.
6. Aprovar v2; lote original conserva v1, insumos, preços, parâmetros e desvio.
7. Exportar ficha e diário com ID, revisão e data.

Casos que o Chef precisa conseguir fazer sozinho: FCo > 1, preço ausente,
conversão kg↔g, mistura de lotes de fornecedores, temperatura fora do limite,
peso que deixa sobra, correção de lote fechado e tentativa de acesso cruzado.

## Critérios de aceite

- [ ] Backend, seed e testes rodam em Postgres; SQLite e `better-sqlite3` saíram.
- [ ] `Decimal` em massa, volume, fator e dinheiro; API normaliza vírgula.
- [ ] Ficha com revisões; aprovada é imutável; v1 sobrevive à v2 e v2 supersede
  v1 para lotes novos.
- [ ] FC/FCo ficam congelados na revisão aprovada; mudar fator não altera
  histórico.
- [ ] Subreceita referencia revisão aprovada, explode até insumo folha e ciclo é
  bloqueado.
- [ ] FC, FCo, rendimento global, compra, porções, sobra e custo batem com o
  exemplo dos documentos.
- [ ] Fator tem origem, status, vigência e aprovação humana.
- [ ] Ensaio AF-R07 com três lotes comparáveis e agregado ΣPC/ΣPL.
- [ ] Lote guarda revisão fixa, consumo real, preço snapshot, equipe,
  equipamento, controles e fechamento.
- [ ] Desvio percorre os estados e não encerra sem eficácia.
- [ ] Correção de lote fechado existe, exige ADMIN e grava auditoria; estoque
  não se move por consumo.
- [ ] CHEF cria/edita insumo, fornecedor e compra além de ficha, lote e desvio.
- [ ] Acesso cruzado entre restaurantes é negado no servidor.
- [ ] Ficha e diário exportam com ID, revisão, data, custos e rastreabilidade.
- [ ] Chef loga pelo túnel, cria/opera um ciclo e aponta melhorias sem o Rodrigo
  do lado.

## Riscos e questões em aberto

- **Máquina do túnel:** o piloto depende do notebook do Rodrigo ligado. Se isso
  incomodar, o próximo passo é subir backend/frontend/Postgres em um host
  gerenciado; o desenho não muda.
- **Dispositivo do Chef:** assume-se tablet/notebook na cozinha. Se for celular,
  a bancada precisa de uma revisão de layout antes do teste.
- **Ficha real:** o seed usa o exemplo de proteína dos documentos. Se o Chef
  mandar um prato real antes do teste, ele vira a ficha principal.
- **Papel `CHEF`:** o papel novo entra no piloto. Se o Chef já for usar conta
  ADMIN, ele continua funcionando; o desenho mantém `ADMIN` com acesso total.
- **Dois custos de produto:** o produto segue com custo de `RecipeItem` e a ficha
  tem custo próprio. No piloto isso é aceitável porque a ficha é a fonte da
  produção; unificar as duas contas é um projeto posterior.
- **Estoque sem baixa:** o Chef pode estranhar o estoque não cair ao fechar um
  lote. É consequência de manter o estoque como número; movimentação entra
  depois.
- **Volume:** o piloto não tem volume que justifique agregação no banco; os
  indicadores são calculados a partir dos registros.
