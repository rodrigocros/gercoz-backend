# Fase 4 — Desvio AF-R14 — Desenho

**Data:** 2026-12-14
**Antecessores:** `2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md`
(spec mestra), `2026-12-12-fase-3b-producao-frontend-design.md` (fase 3B).
**Escopo:** backend + frontend. Primeira fase depois do lote e do diário.

## Contexto

A fase 3 fechou o ciclo operacional do lote: planejar, consumir, registrar
controles e fechar. O que falta para fechar o ciclo da cozinha é tratar o que
saiu errado. Hoje não existe nada de desvio no código: não há `Deviation` no
schema Prisma, não há módulo `deviations` no Nest, não há hooks nem telas no
frontend, e `/modulos` não mostra o card.

A fase 4 entrega o AF-R14 completo: abrir uma ocorrência em qualquer momento,
conter, tratar, verificar eficácia, encerrar e reabrir — com histórico de
eventos por usuário e data.

## Objetivos

1. Registrar um desvio a qualquer momento, ligado ou não a um lote, com
   requisito violado, gravidade, descrição, responsável e prazo.
2. Percorrer a máquina de estados `OPEN → CONTAINED → IN_TREATMENT →
   IN_VERIFICATION → CLOSED`, com os campos obrigatórios de cada etapa.
3. Reprovar eficácia e voltar para tratamento; encerrar só com eficácia
   aprovada; reabrir desvio encerrado com novo prazo.
4. Gravar um evento por mudança de estado, com usuário e data.
5. Listar e filtrar desvios por estado, gravidade e lote; ver o detalhe com
   linha do tempo e ações permitidas no estado atual.
6. Mostrar os desvios do lote na bancada de produção, com atalho para abrir um
   novo desvio já vinculado ao lote.

## Não-objetivos

- Movimentação de estoque (entrada/saída/saldo). Estoque continua número no
  insumo, incrementado só por compra, como decidido na spec mestra.
- Anexo de arquivo. Evidência é referência textual (nome do documento, link
  interno ou descrição), campo `String`.
- Notificação por e-mail, push ou badge global.
- Abertura automática por rendimento abaixo da meta. O desvio é manual; a
  bancada só oferece o atalho.
- Edição genérica (`PATCH /deviations/:id`). Conteúdo muda apenas pelas etapas.
- Exclusão de desvio.
- Exportação CSV de desvios.
- `AuditLog` para desvio. O histórico é `DeviationEvent`.

## Anti-objetivos

- Encerrar desvio sem evidência e eficácia aprovada.
- Perder o histórico: toda mudança de estado precisa de evento com usuário.
- Deixar o Chef dependente do Admin para operar um desvio.
- Vazar desvio entre restaurantes.

## Autoridade

A spec mestra manda no modelo, nos estados e nas regras. Esta spec detalha o
contrato da API, a validação campo a campo, as telas e os testes. Onde esta
spec refina a mestra, o refinamento está listado em **Decisões do autor** ao
final.

## Modelo de dados

Enums novos no schema:

```prisma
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
```

Modelos (seguem a spec mestra; `impactedUnit` e as relações de usuário são
refinamentos):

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
  impactedUnit       String?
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
  createdAt          DateTime         @default(now()) @db.Timestamptz(3)
  updatedAt          DateTime         @updatedAt @db.Timestamptz(3)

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
  user      User      @relation(fields: [userId], references: [id])

  @@index([deviationId, at])
}
```

Relações inversas: `Restaurant.deviations Deviation[]`,
`ProductionOrder.deviations Deviation[]`, `User.deviationEvents
DeviationEvent[]`.

Migração: `prisma migrate dev --name deviations` gera a pasta em
`prisma/migrations`. `npx prisma generate` roda antes de compilar.

## Máquina de estados

| De | Ação | Para | Exige no corpo |
|---|---|---|---|
| `OPEN` | `contain` | `CONTAINED` | `containment` |
| `CONTAINED` | `treat` | `IN_TREATMENT` | `cause`, `correctiveAction` |
| `IN_TREATMENT` | `treat` | `IN_TREATMENT` | `cause`, `correctiveAction` (revisão) |
| `IN_TREATMENT` | `verify` | `IN_VERIFICATION` | — |
| `IN_VERIFICATION` | `/verify` com `verificationPassed = false` | `IN_TREATMENT` | método, resultado, evidência, verificador |
| `IN_VERIFICATION` | `/verify` com `verificationPassed = true` | `IN_VERIFICATION` | método, resultado, evidência, verificador |
| `IN_VERIFICATION` | `/close` | `CLOSED` | eficácia aprovada depois da última reabertura |
| `CLOSED` | `reopen` | `IN_TREATMENT` | `newDueAt` futuro e `notes` |

Qualquer outra combinação responde 409 com mensagem em pt-BR. Verificação
aprovada não muda o estado: fica em `IN_VERIFICATION` aguardando o encerramento
(o encerramento é rota própria, como na spec mestra).

`treat` em `IN_TREATMENT` é a **re-tratativa**: revisa `cause`,
`correctiveAction` e `disposition` sem mudar o estado, gravando evento
`IN_TREATMENT → IN_TREATMENT` com as notas. É o caminho depois de uma
verificação reprovada ou de uma reabertura; sem ele o ciclo ficaria sem saída.

## Contrato da API

Todas as rotas exigem JWT e pertencem ao restaurante do usuário. Papéis:
`ADMIN` e `CHEF` (inclusive leitura). `COOK` e `CASHIER` recebem 403.

### `GET /deviations?status=&severity=&orderId=`

Lista ordenada por `openedAt desc`, sem paginação (padrão das listas atuais).
Item:

```json
{
  "id": "...",
  "code": "DV-2026-0001",
  "status": "OPEN",
  "severity": "HIGH",
  "requirement": "Temperatura da câmara",
  "responsible": "Ana",
  "dueAt": "2026-12-20T18:00:00.000Z",
  "newDueAt": null,
  "openedAt": "2026-12-14T10:00:00.000Z",
  "order": { "id": "order-1", "code": "LOTE-1" }
}
```

`order` é `null` quando não há lote. **Prazo efetivo** é `newDueAt ?? dueAt`;
lista, detalhe e selo `Atrasado` usam esse valor, e a API devolve os dois campos.
`status`/`severity` inválidos na query → 400. `orderId` de outro restaurante
devolve lista vazia (filtro não vaza nada).

### `POST /deviations`

Corpo:

```json
{
  "orderId": "order-1",
  "originStep": "Resfriamento",
  "requirement": "Temperatura da câmara",
  "severity": "HIGH",
  "impactedQuantity": 2.5,
  "impactedUnit": "kg",
  "description": "Câmara acima de 8 °C por duas horas",
  "responsible": "Ana",
  "dueAt": "2026-12-20T18:00:00.000Z"
}
```

Obrigatórios: `requirement`, `severity`, `description`, `responsible`, `dueAt`.
`orderId`, `originStep`, `impactedQuantity`, `impactedUnit` são opcionais.
`impactedQuantity` sem `impactedUnit` → 400. `orderId` inexistente ou de outro
restaurante → 404 `Lote não encontrado`. Resposta 201 com o detalhe completo.
`openedAt = now`, `status = OPEN`, `version = 1`, evento `null → OPEN`.

### `GET /deviations/:id`

Detalhe:

```json
{
  "id": "...",
  "code": "DV-2026-0001",
  "status": "IN_VERIFICATION",
  "severity": "HIGH",
  "orderId": "order-1",
  "order": { "id": "order-1", "code": "LOTE-1", "status": "CLOSED" },
  "originStep": "Resfriamento",
  "requirement": "Temperatura da câmara",
  "impactedQuantity": 2.5,
  "impactedUnit": "kg",
  "description": "...",
  "containment": "...",
  "cause": "...",
  "correctiveAction": "...",
  "disposition": null,
  "responsible": "Ana",
  "dueAt": "2026-12-20T18:00:00.000Z",
  "verificationMethod": "Termômetro calibrado",
  "verificationResult": "4 °C em três medições",
  "verificationPassed": true,
  "evidence": "FOTO-1234",
  "verifiedBy": "user-2",
  "verifiedAt": "2026-12-15T09:00:00.000Z",
  "closedAt": null,
  "reopenedAt": null,
  "newDueAt": null,
  "version": 4,
  "createdBy": "user-1",
  "createdAt": "...",
  "updatedAt": "...",
  "events": [
    {
      "id": "ev-1",
      "fromStatus": null,
      "toStatus": "OPEN",
      "userId": "user-1",
      "userName": "Ana",
      "at": "...",
      "notes": null
    }
  ]
}
```

Eventos em ordem cronológica crescente. 404 `Desvio não encontrado` quando o id
não existe ou é de outro restaurante.

### `POST /deviations/:id/transition`

```json
{ "action": "contain", "version": 1, "containment": "Produto isolado" }
```

`action ∈ contain | treat | verify | reopen`. Campos por ação na tabela da
máquina de estados. `reopen` exige `newDueAt` futuro e `notes`, grava
`reopenedAt = now` e preserva os campos de verificação anteriores (método,
resultado, evidência, `verificationPassed`, verificador e data). `treat` aceita
`disposition` opcional, guardado no desvio, e é aceito tanto em `CONTAINED`
(primeiro tratamento) quanto em `IN_TREATMENT` (re-tratativa, evento com
`fromStatus = toStatus`). `notes` opcional é gravado no evento. Resposta com o
detalhe atualizado.

### `POST /deviations/:id/verify`

```json
{
  "version": 3,
  "verificationMethod": "Termômetro calibrado",
  "verificationResult": "4 °C em três medições",
  "evidence": "FOTO-1234",
  "verificationPassed": true,
  "notes": "opcional"
}
```

Todos os quatro campos de verificação são obrigatórios. Só é aceito em
`IN_VERIFICATION` (senão 409 `Só é possível verificar um desvio em verificação`).
`verifiedBy = userId`, `verifiedAt = now`. `verificationPassed = false` volta
para `IN_TREATMENT` e grava evento; `true` mantém `IN_VERIFICATION` (o evento
só é gravado na mudança de estado; aprovação fica registrada nos campos e no
`notes` do evento quando houver).

### `POST /deviations/:id/close`

```json
{ "version": 4, "disposition": "Descartado", "notes": "opcional" }
```

Só em `IN_VERIFICATION`. Exige `verificationPassed = true` **e** verificação
posterior à última reabertura, senão 409 `Encerramento exige verificação
aprovada` (sem aprovação) ou `Encerramento exige verificação após a reabertura`
(aprovação anterior ao `reopenedAt`). Reabrir não apaga método, resultado,
evidência nem verificador: a trilha fica visível no detalhe, mas não encerra o
desvio. `closedAt = now`, `status = CLOSED`, evento `IN_VERIFICATION → CLOSED`.
`disposition` opcional atualiza o campo.

## Regras transversais

- **Código:** gerado no servidor como `DV-<ano de openedAt>-<sequência 4
  dígitos>`, por restaurante, começando em `0001` a cada ano. A sequência é
  `maior código do ano + 1`; em colisão `P2002`, tenta de novo até 5 vezes e
  então responde 409 `Não foi possível gerar o código do desvio`. O cliente
  nunca envia código.
- **Versão:** toda rota mutante exige `version` e responde 409 `Desvio alterado
  por outro usuário` quando diverge, incrementando `version` em cada sucesso.
- **Datas:** entram em ISO e saem em ISO. `dueAt` no passado é aceito na
  abertura (registro retroativo), mas `newDueAt` de reabertura precisa ser
  futuro. `openedAt`, `at`, `verifiedAt`, `closedAt`, `reopenedAt` são do
  servidor.
- **Prazo efetivo:** `newDueAt ?? dueAt` é o prazo que vale. Lista, detalhe,
  selo `Atrasado` e filtros de atraso usam esse valor; a API devolve `dueAt` e
  `newDueAt` separados para preservar o prazo original.
- **Estado como fonte da verdade:** os campos de cada etapa só são exigidos na
  ação correspondente; não há validação "todos preenchidos" no encerramento
  além da eficácia.
- **Texto:** campos de texto são aparados (`trim`); vazios viram `null` nos
  opcionais e 400 nos obrigatórios, com mensagem por campo em pt-BR.
- **Lote:** o vínculo é opcional e imutável depois da criação. Para ADMIN e
  CHEF, o detalhe do lote ganha `deviations: [{ id, code, status, severity,
  requirement, openedAt }]`; o campo é omitido para COOK, que continua lendo o
  lote mas não vê desvios. A lista de produção segue o mesmo critério.
- **Sem exclusão e sem PATCH.**

## Backend — arquivos

- `prisma/schema.prisma` — enums, modelos e relações inversas.
- `prisma/migrations/<timestamp>_deviations/` — migração gerada.
- `src/deviations/deviations.module.ts`
- `src/deviations/deviations.controller.ts`
- `src/deviations/deviations.service.ts`
- `src/deviations/deviations.types.ts` — detalhe, resumo e evento.
- `src/deviations/deviations.code.ts` — geração do código (função pura testável).
- `src/deviations/dto/create-deviation.dto.ts`
- `src/deviations/dto/deviation-transition.dto.ts`
- `src/deviations/dto/verify-deviation.dto.ts`
- `src/deviations/dto/close-deviation.dto.ts`
- `src/deviations/dto/list-deviations.dto.ts`
- `src/deviations/*.spec.ts` — serviço, controlador e código.
- `src/app.module.ts` — registra `DeviationsModule`.
- `src/production/production.service.ts` / `production.types.ts` — inclui
  desvios no detalhe do lote.

## Frontend — rotas e telas

Rotas novas em `gercoz-frontend`:

- `/desvios` — lista com filtros de estado, gravidade e lote; botão `Abrir
  desvio`; tabela com código, requisito, gravidade, estado, responsável, prazo
  (com selo `Atrasado` quando vencido e não encerrado) e lote. Query
  `?orderId=` filtra; `?novo=1` abre o diálogo de abertura; `?novo=1&orderId=`
  abre já com o lote selecionado.
- `/desvios/[id]` — cabeçalho com código, estado, gravidade, prazo efetivo
  (`newDueAt ?? dueAt`) e lote; campos por etapa; linha do tempo de eventos;
  ações permitidas no estado atual (`Conter`, `Tratar`, `Enviar para
  verificação`, `Verificar`, `Encerrar`, `Reabrir`). A verificação anterior
  continua visível depois de reabrir, marcada como fora de validade.

Integrações:

- `/modulos` — card `Desvios` para ADMIN e CHEF.
- `/producao/[id]` — seção `Desvios do lote` com código, estado, gravidade e
  link, visível só para ADMIN e CHEF; botão `Abrir desvio` para
  `/desvios?novo=1&orderId=<id>`.

Padrões obrigatórios (herdados das fases anteriores):

- Tipos em `src/types/deviation.ts`; regras puras em `src/lib/deviation.ts`;
  hooks em `src/hooks/use-deviations.ts`; componentes da rota em
  `src/app/(admin)/desvios/...`.
- Rótulos pt-BR: estados `Aberto`, `Contido`, `Em tratamento`, `Em
  verificação`, `Encerrado`; gravidades `Baixa`, `Média`, `Alta`, `Crítica`.
- Erros sempre via `extractApiError`; 409 mantém o formulário aberto e
  recarrega (`refetch`/`onConflict`).
- Toque ≥ 44 px (`h-11`), `inputMode="decimal"` na quantidade impactada, nada
  dependente de hover, tabelas responsivas para tablet.
- Nenhuma dependência de runtime nova; `package.json`/lock intocados.
- Um único `Badge` por estado/gravidade, sem recalcular nada no cliente.

## Testes

Backend (Jest, Prisma mockado como em `production.service.spec.ts`):

1. Código: `DV-2026-0001` a partir de lista vazia; incrementa o maior do ano;
   reinicia no ano seguinte; colisão tenta de novo.
2. Criação: campos obrigatórios; `impactedQuantity` sem unidade → 400; lote de
   outro restaurante → 404; cria evento `null → OPEN`, `version = 1`.
3. Matriz de transições: cada par válido muda o estado e grava evento; pares
   inválidos → 409; `treat` em `IN_TREATMENT` revisa os campos e grava evento
   com `fromStatus = toStatus`.
4. `contain` sem contenção, `treat` sem causa/ação, `reopen` sem prazo futuro →
   400 com mensagem específica.
5. `/verify` em estado errado → 409; reprovado volta para `IN_TREATMENT` com
   evento; aprovado permanece `IN_VERIFICATION` e grava verificador/data.
6. `/close` sem eficácia aprovada → 409; com aprovação anterior à reabertura →
   409 `Encerramento exige verificação após a reabertura`; com aprovação nova
   encerra e grava `closedAt`.
7. Reabertura grava `reopenedAt`, preserva os campos de verificação e não
   aceita `newDueAt` no passado.
8. Prazo efetivo: item de lista e detalhe devolvem `dueAt` e `newDueAt`;
   ordenação/selo usam `newDueAt ?? dueAt`.
9. Versão velha em qualquer mutação → 409 `Desvio alterado por outro usuário`.
10. Tenant: detalhe e mutações de outro restaurante → 404; lista filtrada.
11. Permissões: controlador aceita ADMIN e CHEF, nega COOK/CASHIER.
12. Detalhe do lote inclui os desvios vinculados para ADMIN/CHEF e omite para
    COOK.

Frontend (Jest + Testing Library):

1. `lib/deviation.ts`: rótulos, ações por estado, atraso, validação e payloads.
2. Hooks: quatro mutações (criar, transição, verificar, encerrar) chamam as
   rotas certas e invalidam `['deviations']` e `['production']` onde couber.
3. Lista: filtros, selo `Atrasado`, abertura do diálogo com `?novo=1`
   (pré-preenchido com lote quando houver).
4. Diálogo de abertura: validação local, 400 do backend preservado, payload
   com `orderId`.
5. Detalhe: linha do tempo, ações por estado (incluindo `Tratar` de novo em
   `IN_TREATMENT`), `Contido` exige contenção, verificação reprovada mostra a
   volta para tratamento, encerramento exige verificação posterior à
   reabertura.
6. `page.test` da bancada: seção `Desvios do lote` para ADMIN/CHEF e ausente
   para COOK; atalho abre `/desvios?novo=1&orderId=`.
7. `modulos` mostra o card para ADMIN/CHEF e não para COOK/CASHIER.

Gates: `npm test` e `npm run build` verdes no backend e no frontend; migração
aplicada no banco de dev; `npx prisma generate` antes do build.

## Decisões do autor (verificar)

1. **`impactedUnit` novo:** a mestra só tinha `impactedQuantity`; quantidade sem
   unidade não diz nada. Adicionei `impactedUnit` opcional e exijo unidade
   quando há quantidade.
2. **Responsável e prazo obrigatórios na abertura**, embora a mestra os deixe
   opcionais. O piloto fala em abrir "com responsável e prazo".
3. **Reabertura volta para `IN_TREATMENT`** (não `OPEN`), porque causa/ação já
   existem e podem ser revisadas; exige `newDueAt` futuro e justificativa.
4. **Re-tratativa:** `treat` também é aceito em `IN_TREATMENT`, revisando
   causa/ação sem mudar de estado — é a saída do ciclo depois de reprovar ou
   reabrir.
5. **Prazo efetivo = `newDueAt ?? dueAt`:** reabrir não sobrescreve o prazo
   original; o novo prazo vale na lista, no detalhe e no selo `Atrasado`.
6. **Reabrir preserva a verificação anterior**, mas encerrar exige aprovação
   com `verifiedAt` posterior ao `reopenedAt`. Sem isso, um desvio reaberto
   fecharia com a eficácia velha.
7. **Verificação aprovada não gera evento** (o estado não muda); fica
   registrada em `verifiedBy`/`verifiedAt`/`verificationResult`. Eventos só
   marcam mudança de estado.
8. **Leitura restrita a ADMIN/CHEF**, coerente com o card do `/modulos` e com a
   matriz de permissões da mestra; COOK continua só no KDS e não vê os desvios
   embutidos no lote.
9. **`/desvios?novo=1&orderId=`** como atalho da bancada, em vez de duplicar o
   formulário de abertura na página do lote.
10. **Sem PATCH e sem exclusão**; o conteúdo muda apenas pelas etapas.
11. **Prazo vencido não bloqueia nada**; só ganha selo `Atrasado` na lista e no
    detalhe.

## Riscos e questões em aberto

- **Geração de código sob concorrência:** a estratégia de maior+1 com retry
  resolve o caso comum; dois usuários abrindo no mesmo instante podem gerar um
  retry. Volume do piloto não justifica sequence no banco.
- **Evidência textual:** sem anexo, o valor depende do time nomear bem o
  documento. Aceito no piloto; upload é projeto posterior.
- **Verificador:** qualquer ADMIN/CHEF pode verificar, inclusive quem tratou.
  A mestra não exige segregação de funções; se o piloto pedir, vira regra nova.
