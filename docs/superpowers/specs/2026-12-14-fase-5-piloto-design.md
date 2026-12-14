# Fase 5 — Piloto — Desenho

**Data:** 2026-12-14
**Antecessores:** `2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md`
(spec mestra), `2026-12-14-fase-4-desvio-design.md` (fase 4).
**Escopo:** seed final, usuário do Chef, túnel, roteiro de teste e correções
apuradas.

## Contexto

As fases 0 a 4 entregaram o ciclo completo: ficha técnica, rendimento, lote,
diário de produção e desvios. A fase 5 fecha o ciclo com a rodada operacional
de piloto: preparar o ambiente, entregar para o Chef usar sozinho pelo túnel
Cloudflare e tratar os achados que surgirem.

Não há funcionalidade nova de produto nesta fase. O trabalho é de ajuste,
documentação e verificação.

## Premissas (declaradas explicitamente porque as perguntas de brainstorming foram puladas)

1. **Slug e credenciais seguem estáveis.**
   `admin@demo.com` / `admin123` e `chef@demo.com` / `chef123` não mudam —
   testes e runbook dependem deles. O restaurante principal passa a se chamar
   "Portela" (`name: 'Portela'`, `slug: 'demo'`), conforme previsto na spec
   mestra. Slugs não são visíveis ao Chef; mantê-los evita refatoração de
   testes e referências.

2. **Quatro restaurantes continuam no seed.**
   Mantemos os 4 restaurantes para o Admin (`Portela`, `Lanchonete Beta`,
   `Pizzaria Gama`, `Café Delta`). O Chef só tem acesso a `Portela`
   (`UserRole.CHEF` via `UserRestaurant`). Remover restaurantes quebraria
   asserções de e2e e estruturas de dados usadas em testes unitários.

3. **Seed final = dados de demonstração prontos para operar.**
   O seed deve conter dados suficientes para o Chef abrir, explorar e testar
   sem depender do Admin. Não se semeia lote fechado — o roteiro de teste pede
   que o Chef crie o próprio lote. O seed inclui: ficha de proteína aprovada
   (já existente), insumos com preço e fornecedor, e pelo menos um produto no
   cardápio para associar uma ficha de prato real (se o Chef informar). Fora
   disso, o seed permanece como está.

4. **A ficha real do Chef (se houver) é entrada operacional, não condição de
   entrega.**
   A spec mestra menciona uma ficha de prato real que o Chef pode informar. Se
   ele a fornecer antes ou durante o piloto, o Rodrigo a insere no banco (via
   seed ou operação). Isso não é critério de aceite para fechar a fase 5, mas
   a spec documenta onde e como seria inserida.

5. **O túnel já existe e está funcional, mas requer verificação de build.**
   O `cloudflared` roda continuamente com dois hostnames
   (`gercoz.my-buh.com` → frontend, `gercoz-api.my-buh.com` → API). O
   login via túnel funciona (200, CORS 204). O build atual do frontend foi
   feito com `NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com`. Porém,
   verificou-se em 2026-12-14 que chunks aninhados (`_next/static/chunks/app/`)
   e CSS retornam 404 no túnel — provavelmente porque o processo `next start`
   foi iniciado antes do último build e usa um manifesto defasado. **Reiniciar
   o `next start` após `npm run build` corrige.** O roteiro de verificação do
   túnel (seção "Túnel" abaixo) cobre isso.

6. **O roteiro de teste é executado em duas rodadas.**
   Primeiro o Rodrigo faz um dry-run como Chef para encontrar bloqueios de
   usabilidade (frontend quebrado, permissão negada, formulário que não
   submete). Depois o Chef executa o mesmo roteiro e anota achados. Correções
   do dry-run são commits normais nesta fase. Achados do Chef são triados e
   corrigidos em commits separados ou follow-ups, conforme gravidade.

7. **Nenhum dos 4 módulos ganha funcionalidade nova.**
   Correções são só de bug, usabilidade ou documentação. Se um achado do Chef
   exigir funcionalidade nova (ex.: botão de exportação diferente, campo extra
   na ficha), vira spec de fase seguinte, não da fase 5.

8. **O ambiente de produção (máquina do Rodrigo) é o servidor.**
   Backend (`:3001`) e frontend (`:3002`) rodam em `npm run start:dev` e
   `next start` respectivamente, com `postgres:16` em Docker Compose. O túnel
   Cloudflare expõe esses dois serviços. A máquina precisa estar ligada e
   conectada para o Chef acessar — aceito para esta rodada.

## Objetivos

1. Ajustar o seed para o nome "Portela" e garantir que o Chef tem insumos,
   fornecedores e pelo menos um produto para testar o ciclo completo.
2. Verificar que o túnel entrega a aplicação completa (página carrega, JS
   hidrata, login funciona, navegação e CRUD respondem).
3. Escrever e validar um roteiro de teste que cubra o ciclo dos documentos e
   os casos de borda listados na spec mestra.
4. Corrigir os bloqueios encontrados no dry-run (antes da mão do Chef).
5. Registrar achados do Chef e triar: correção imediata, follow-up pós-piloto
   ou backlog de funcionalidade.

## Escopo

### 1. Seed final

| Item | Ação |
|---|---|
| Nome "Portela" | `Restaurant.name` no seed: `'Restaurante Demo'` → `'Portela'`. Slug e demais restaurantes inalterados. |
| Ficha de proteína PROT-001 | Já existe (`Peito de frango desfiado`, PB 5,50 / PL 5,00 / PC 3,60, porção 150 g). Nenhuma alteração. |
| Ficha de prato real (opcional) | Se o Chef informar receita, insere como `PROT-002` (ou código do Chef) com revisão aprovada, vinculada a um produto existente ou sem vínculo. Fora do seed; pode ser feito via API ou inserção direta. |
| Insumos e fornecedores | Os ~10 insumos com `Frigorífico`, `Laticínios`, etc. já existem. Suficiente para demonstração. |
| Produtos | Os produtos (`Pizza Frango`, `Brownie` etc.) são ADMIN-only; o Chef não pode criá-los. Para ficha de prato, vincula ao produto existente ou deixa sem vínculo (`productId` opcional). |
| Usuários | `admin@demo.com` (ADMIN, 4 empresas), `chef@demo.com` (CHEF, só Portela), `caixa@demo.com`, `cozinha@demo.com` — inalterados. |

**O que NÃO muda no seed:**
- Senhas e e-mails.
- Estrutura de restaurantes (4).
- Dados de pedido/compra histórica.
- Lote de produção (não se semeia lote).

### 2. Usuário Chef — permissões e telas

O Chef (`UserRole.CHEF`) foi implementado desde a fase 1. Permissões atuais:

| Módulo | Chef pode? | Controller |
|---|---|---|
| Fichas Técnicas | Criar, editar, aprovar, exportar | `@Roles(ADMIN, CHEF)` |
| Rendimento | Criar fator, ensaio, agregar, homologar | `@Roles(ADMIN, CHEF)` |
| Produção | Criar, planejar, consumir, controlar, fechar | `@Roles(ADMIN, CHEF, COOK)` (leitura COOK) |
| Desvios | Criar, transitar, verificar, fechar, reabrir | `@Roles(ADMIN, CHEF)` |
| Insumos | Criar, editar; **excluir é ADMIN** | `@Roles(ADMIN, CHEF)` (DELETE ADMIN) |
| Fornecedores | Criar, editar; **excluir é ADMIN** | `@Roles(ADMIN, CHEF)` (DELETE ADMIN) |
| Produtos | **NÃO** (só ADMIN) | `@Roles(ADMIN)` |
| Dashboard | **NÃO** (só ADMIN) | `@Roles(ADMIN)` |

Frontend (`/modulos`): CHEF vê 4 cards — Fichas Técnicas, Rendimento, Produção,
Desvios. Rótulo "Chef" visível no header.

**Verificar no dry-run:** o Chef consegue executar o roteiro completo sem bater
em 403, sem precisar de Admin para nada além de criar produto (se necessário).
Se o roteiro exigir criar produto e o Chef não puder, o Admin (Rodrigo) cria o
produto antes de entregar — isso é documentado no roteiro.

### 3. Túnel

#### Configuração atual (2026-12-14)

| Componente | Endereço | Porta local | Processo |
|---|---|---|---|
| Frontend (Next.js) | `https://gercoz.my-buh.com` | `:3002` | `next start -p 3002` |
| API (NestJS) | `https://gercoz-api.my-buh.com` | `:3001` | `npm run start:dev` |
| Cloudflared | — | token gerenciado remotamente | `cloudflared tunnel run --token` |

Variáveis em vigor:
- Backend `.env`: `ALLOWED_ORIGINS="http://localhost:3000,https://gercoz.my-buh.com"`
- Frontend `.env.local`: `NEXT_PUBLIC_API_URL="https://gercoz-api.my-buh.com"`

#### Verificações de prontidão (antes de entregar ao Chef)

- [ ] `curl https://gercoz-api.my-buh.com/health` → `{"status":"ok"}`
- [ ] `curl https://gercoz-api.my-buh.com/auth/login` com `admin@demo.com` → 200 + partialToken
- [ ] `curl -I -X OPTIONS https://gercoz-api.my-buh.com/auth/login -H 'Origin: https://gercoz.my-buh.com' -H 'Access-Control-Request-Method: POST'` → 204
- [ ] Abrir `https://gercoz.my-buh.com/auth` no navegador: página carrega **com CSS** (fundo cinza, card branco, campos estilizados)
- [ ] Login com `chef@demo.com` / `chef123` → lista de empresas → selecionar → `/modulos` com 4 cards
- [ ] Navegar para `/fichas`, `/rendimento`, `/producao`, `/desvios` — cada tela carrega sem 404
- [ ] Criar uma ficha técnica e um lote de produção pelo túnel (validação fim a fim)

#### Correção conhecida: build desatualizado

Em 2026-12-14, o servidor `next start` (PID 67356) roda com BUILD_ID defasado
em relação ao disco (`.next/BUILD_ID` `a8tGzz` vs. BUILD_ID em memória
`4EO0yS`). Isso causa 404 em chunks aninhados e CSS. Solução:

```bash
cd gercoz-frontend
npm run build
# Mata o next start antigo e sobe de novo:
kill $(lsof -t -i:3002) 2>/dev/null
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npx next start -p 3002 &
```

Essa correção é **Tarefa 1** do plano.

### 4. Roteiro de teste do Chef

O roteiro cobre o cenário de aceite da spec mestra e os casos de borda. Deve
ser um documento Markdown em `docs/piloto/roteiro-teste.md` (criado no plano,
não nesta spec).

Estrutura proposta:

1. **Preparação** — login, selecionar empresa, ver `/modulos`.
2. **Ficha técnica** — abrir PROT-001, ver FC/FCo/custo. Criar nova ficha
   (opcional, se tiver receita real).
3. **Rendimento** — ver fatores cadastrados, criar ensaio.
4. **Produção (cenário dos documentos)** — planejar lote com PROT-001,
   24 porções × 150 g, registrar consumo, pesar realizado (3,30 kg),
   22 porções conformes, fechar. Verificar aderência 91,67% e custo por porção.
5. **Desvio** — abrir AF-R14 por rendimento abaixo, conter, tratar, verificar,
   encerrar.
6. **Casos de borda** — FCo > 1, preço ausente, conversão kg↔g, correção de
   lote fechado, acesso cruzado negado.
7. **Exportação** — CSV da ficha e do diário.

Cada passo tem: ação, resultado esperado e campo para anotação do Chef.

### 5. Achados e correções

Fluxo de tratamento:

```
Achado do Chef → registrado em docs/piloto/achados.md
               → triagem:
                  ├─ Bloqueador (não consegue completar o roteiro): corrigir
                  │  nesta fase, com teste, antes de devolver ao Chef.
                  ├─ Correção de usabilidade (funciona, mas atrapalha):
                  │  corrigir nesta fase ou follow-up, com teste.
                  └─ Sugestão de funcionalidade: anotar como candidato a
                     fase seguinte; não implementar agora.
```

Template de achado:

```markdown
### Achado #N — [título curto]
- **Data:** 
- **Passo do roteiro:** 
- **O que aconteceu:** 
- **O que esperava:** 
- **Gravidade:** Bloqueador / Usabilidade / Sugestão
- **Triagem:** Corrigir nesta fase / Follow-up / Backlog
- **Commit de correção (se aplicável):** 
```

#### Correções candidatas identificadas antes do dry-run

| # | O quê | Onde | Provável causa |
|---|---|---|---|
| 1 | Túnel 404 em chunks aninhados e CSS | Frontend | `next start` com BUILD_ID defasado |
| 2 | Label "CHEF" em vez de "Chef" na página de seleção de empresa | `EmpresasPage` | `ROLE_LABELS` sem entrada `CHEF` |
| 3 | Botão "Trocar empresa" quebra após reload (empresas vazio) | `AuthContext` | `empresas` não persiste em localStorage |

A triagem final desses itens é feita no dry-run; podem ser incluídos como
tasks do plano ou descartados se não afetarem o Chef real.

## Fora de escopo

- Funcionalidade nova de produto (PDF, CMV, upload de evidência, notificação,
  movimentação de estoque).
- Migração para Postgres gerenciado (continua Docker local).
- Alteração do mecanismo de autenticação ou papéis.
- Internacionalização, acessibilidade, responsividade fina.
- Correções que não impeçam o Chef de completar o roteiro e não sejam
  apontadas por ele.

## Critérios de aceite

- [ ] Seed renomeia "Restaurante Demo" para "Portela"; `npm run db:reset`
  recria o banco com os dados de demonstração e a ficha PROT-001 aprovada.
- [ ] `chef@demo.com` / `chef123` loga, vê 1 empresa ("Portela"), acessa
  `/modulos` com 4 cards e navega para `/fichas`, `/rendimento`, `/producao`
  e `/desvios`.
- [ ] Túnel serve a aplicação completa (CSS carrega, JS hidrata, login e CRUD
  funcionam) em `https://gercoz.my-buh.com`.
- [ ] Roteiro de teste cobre o cenário de aceite e casos de borda da spec
  mestra e está documentado em `docs/piloto/roteiro-teste.md`.
- [ ] Dry-run executado pelo Rodrigo como Chef; bloqueadores corrigidos e
  commits publicados.
- [ ] Arquivo `docs/piloto/achados.md` criado com template e achados do Chef
  registrados conforme forem aparecendo.
- [ ] Backend: 38 suítes, build limpo. Frontend: 61 suítes, build limpo.
- [ ] Nenhuma regressão nos testes existentes.
- [ ] Runbook do túnel (`docs/runbooks/tunel-cloudflare.md`) está atualizado
  com a porta 3002 e o domínio real `gercoz.my-buh.com`.

## Riscos

| Risco | Mitigação |
|---|---|
| Máquina desligada ou túnel cai durante o teste do Chef | Avisar o Chef do horário de disponibilidade; runbook cobre reinício do túnel |
| O Chef não consegue usar o sistema sem treinamento | O roteiro é autoexplicativo; o Rodrigo pode fazer uma chamada de 15 min para orientar |
| O Chef não fornece a ficha de prato real | O piloto funciona com a ficha de proteína PROT-001; a ficha de prato é bônus |
| Banco de dados corrompido durante o piloto | `npm run db:reset` recria do zero; não há dados de produção |
| O Chef acessa como Admin e mexe em produtos/preços | Senha do admin não é compartilhada; o roteiro instrui usar `chef@demo.com` |
