# Fase 5 — Piloto Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preparar e validar o piloto: seed com "Portela", usuário Chef utilizável sozinho, túnel entregando a aplicação completa, roteiro de teste e fluxo de correções dos achados.

**Architecture:** Não há módulo novo. O backend só muda o seed e um teste e2e. O frontend ganha duas correções pequenas de usabilidade (rótulo do papel `CHEF` e persistência da lista de empresas no reload). A documentação operacional nasce em `docs/piloto/` e o runbook do túnel é atualizado. O restante é verificação manual do dry-run.

**Tech Stack:** NestJS 11 + Prisma 7 + Postgres, Jest/supertest; Next.js App Router, React, Jest + Testing Library; Cloudflare Tunnel (`cloudflared`).

**Spec:** `gercoz-backend/docs/superpowers/specs/2026-12-14-fase-5-piloto-design.md` (autoridade derivada de `2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md`).

## Global Constraints

- **Sem funcionalidade nova.** Só bug, usabilidade e documentação. Achado que exigir feature vira spec de fase seguinte.
- **Credenciais estáveis.** `admin@demo.com`/`admin123`, `chef@demo.com`/`chef123`, `caixa@demo.com`/`cashier123`, `cozinha@demo.com`/`cook123` não mudam.
- **Restaurante principal:** `name: 'Portela'`, `slug: 'demo'`. Os outros três restaurantes e seus dados não mudam.
- **Chef só acessa Portela.** Nenhuma alteração de papéis ou guards nesta fase.
- **Seed não cria lote de produção.** O Chef cria o lote no roteiro.
- **Túnel:** app em `https://gercoz.my-buh.com` (porta local `3002`), API em `https://gercoz-api.my-buh.com` (porta local `3001`). O frontend é buildado com `NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com`.
- **`next start` precisa ser reiniciado depois de cada `npm run build`.** Servidor antigo com BUILD_ID defasado devolve 404 em chunks aninhados e CSS.
- **Testes frontend:** arquivos sob `(admin)` exigem `--runTestsByPath`; os demais usam `npx jest <arquivo>`.
- **Gates finais:** backend `npm test` (baseline 38 suítes / 400 testes) e `npm run build`; frontend `npm test` (baseline 61 suítes / 384 testes) e `npm run build`. Nenhuma regressão.
- **Commits frequentes**, um por task, em cada repositório.

## Review Focus

1. **Build desatualizado no túnel.** O HTML pode responder 200 enquanto CSS e chunks aninhados retornam 404. A verificação da Task 1 checa os dois assets, não só `/auth`.
2. **Seed renomeado sem quebrar e2e.** O teste `decimal-http.e2e-spec.ts` precisa localizar Portela por nome, não por posição no array.
3. **`empresas` some no reload.** O botão "Trocar empresa" fica quebrado para o Chef solo. A Task 4 persiste e reidrata a lista, cobrindo login e montagem.
4. **Chef não cria produto.** O roteiro não pode exigir criação de produto pelo Chef; se precisar de um prato novo, o Admin cria antes.

---

## File Structure

**Backend (`gercoz-backend`):**

- `prisma/seed.ts` — renomeia o restaurante principal para Portela.
- `test/decimal-http.e2e-spec.ts` — passa a afirmar a empresa Portela no login.
- `docs/runbooks/tunel-cloudflare.md` — runbook real do piloto (porta 3002, domínios, restart pós-build).
- `docs/piloto/roteiro-teste.md` — roteiro do Chef (novo).
- `docs/piloto/achados.md` — registro e triagem de achados (novo).

**Frontend (`gercoz-frontend`):**

- `src/app/empresas/page.tsx` + `src/app/empresas/page.test.tsx` — rótulo `CHEF`.
- `src/contexts/auth-context.tsx` + `src/contexts/auth-context.test.tsx` — persistência de `empresas`.

---

## Before you start

- Backend e frontend limpos, na `main`, com os remotes atualizados.
- Branches: `feat/fase-5-piloto` no backend e no frontend (não é necessário worktree; as mudanças são pequenas).
- Banco de dev no ar (`docker compose ps` deve mostrar `gercoz-backend-db-1` saudável na porta 5434) e banco de teste na 5435.
- Frontend sem worktrees aninhados que o Jest possa varrer.

---

### Task 1: Rebuild e reinício do frontend no túnel

**Files:** nenhum (operação).

**Interfaces:**
- Produces: frontend em `:3002` com o build atual e `NEXT_PUBLIC_API_URL` correto, servindo CSS e chunks aninhados pelo túnel.

- [ ] **Step 1: Confirmar o estado quebrado**

```bash
curl -s https://gercoz.my-buh.com/auth -o "$TMPDIR/auth.html"
CSS=$(grep -o '/_next/static/css/[^"]*' "$TMPDIR/auth.html" | head -n 1)
CHUNK=$(grep -o '/_next/static/chunks/app/[^"]*' "$TMPDIR/auth.html" | head -n 1)
echo "$CSS"; echo "$CHUNK"
curl -s -o /dev/null -w 'css: %{http_code}\n' "https://gercoz.my-buh.com$CSS"
curl -s -o /dev/null -w 'chunk: %{http_code}\n' "https://gercoz.my-buh.com$CHUNK"
```

Esperado antes da correção: pelo menos um dos dois responde `404`, mesmo com `/auth` respondendo `200`.

- [ ] **Step 2: Rebuildar com a URL da API do túnel**

```bash
cd gercoz-frontend
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npm run build
```

- [ ] **Step 3: Matar o `next start` antigo e subir o novo**

```bash
kill $(lsof -t -i:3002) 2>/dev/null || true
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npx next start -p 3002 \
  > "$TMPDIR/gercoz-frontend.log" 2>&1 &
sleep 3
```

- [ ] **Step 4: Verificar CSS, chunk aninhado, login e CORS pelo túnel**

```bash
curl -s https://gercoz.my-buh.com/auth -o "$TMPDIR/auth.html"
CSS=$(grep -o '/_next/static/css/[^"]*' "$TMPDIR/auth.html" | head -n 1)
CHUNK=$(grep -o '/_next/static/chunks/app/[^"]*' "$TMPDIR/auth.html" | head -n 1)
curl -s -o /dev/null -w 'css: %{http_code}\n' "https://gercoz.my-buh.com$CSS"     # 200
curl -s -o /dev/null -w 'chunk: %{http_code}\n' "https://gercoz.my-buh.com$CHUNK" # 200
curl -s -o /dev/null -w 'health: %{http_code}\n' https://gercoz-api.my-buh.com/health
curl -s -o /dev/null -w 'login: %{http_code}\n' -X POST \
  https://gercoz-api.my-buh.com/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"chef@demo.com","password":"chef123"}'
```

Esperado: `css: 200`, `chunk: 200`, `health: 200`, `login: 200`.

- [ ] **Step 5: Registrar o comando no runbook**

A atualização completa é a Task 5; se o runbook ainda não tiver a seção de restart, anote a linha exata usada aqui para não perder o comando.

---

### Task 2: Seed — renomear o restaurante principal para Portela

**Files:**
- Modify: `prisma/seed.ts`
- Modify: `test/decimal-http.e2e-spec.ts`

**Interfaces:**
- Produces: a empresa `Portela` no login do `admin@demo.com`; o e2e localiza a empresa por `nome`, não por índice.

- [ ] **Step 1: Escrever o teste que falha**

Em `test/decimal-http.e2e-spec.ts`, dentro do teste existente, depois de `expect(loginBody.empresas.length).toBeGreaterThan(0);`, adicione:

```ts
const portela = loginBody.empresas.find((empresa) => empresa.nome === 'Portela');
expect(portela).toBeDefined();
```

E troque o `send` do `select-empresa` para usar a empresa encontrada:

```ts
.send({ restaurantId: portela!.id })
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd gercoz-backend
npm run test:db:up
npm run test:db:migrate
dotenv -e .env.test -- jest --config ./test/jest-e2e.json --runInBand test/decimal-http.e2e-spec.ts
```

Esperado: falha em `expect(portela).toBeDefined()` porque o seed ainda cria "Restaurante Demo".

- [ ] **Step 3: Renomear no seed**

Em `prisma/seed.ts`, na criação do `restaurant1`, troque:

```ts
data: { name: 'Restaurante Demo', slug: 'demo', phone: '(11) 99999-9999', address: 'Rua Demo, 123' },
```

por:

```ts
data: { name: 'Portela', slug: 'demo', phone: '(11) 99999-9999', address: 'Rua Demo, 123' },
```

Não altere slug, telefone, endereço, usuários, senhas nem os outros restaurantes.

- [ ] **Step 4: Rodar e ver passar**

```bash
npm run test:db:migrate
dotenv -e .env.test -- jest --config ./test/jest-e2e.json --runInBand test/decimal-http.e2e-spec.ts
```

Esperado: verde.

- [ ] **Step 5: Recriar o banco de dev**

```bash
npm run db:reset
npx prisma db seed
```

`prisma migrate reset --force` aplica as migrações; neste ambiente ele não
executou o seed configurado em `prisma.config.ts`, então rode `npx prisma db
seed` em seguida. Confirme no log que o seed terminou e que o restaurante
aparece como Portela.

- [ ] **Step 6: Commit**

```bash
git add prisma/seed.ts test/decimal-http.e2e-spec.ts
git commit -m "feat(seed): renomeia restaurante principal para Portela"
```

---

### Task 3: Frontend — rótulo "Chef" na seleção de empresa

**Files:**
- Modify: `src/app/empresas/page.tsx`
- Create: `src/app/empresas/page.test.tsx`

**Interfaces:**
- Produces: `ROLE_LABELS` com `CHEF: 'Chef'`; o teste cobre a empresa com papel `CHEF`.

- [ ] **Step 1: Escrever o teste que falha**

Crie `src/app/empresas/page.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import EmpresasPage from './page';
import { useAuth } from '@/contexts/auth-context';
import { useRouter } from 'next/navigation';

jest.mock('@/contexts/auth-context');
jest.mock('next/navigation', () => ({ useRouter: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  (useRouter as jest.Mock).mockReturnValue({ push: jest.fn() });
});

it('mostra o rótulo Chef para a empresa com papel CHEF', () => {
  (useAuth as jest.Mock).mockReturnValue({
    user: { name: 'Chef', role: 'CHEF' },
    empresas: [{ id: 'r1', nome: 'Portela', role: 'CHEF' }],
    selectEmpresa: jest.fn(),
    logout: jest.fn(),
  });

  render(<EmpresasPage />);
  expect(screen.getByText('Portela')).toBeInTheDocument();
  expect(screen.getByText('Chef')).toBeInTheDocument();
  expect(screen.queryByText('CHEF')).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd gercoz-frontend
npx jest src/app/empresas/page.test.tsx
```

Esperado: falha porque o texto renderizado é `CHEF` (sem entrada no `ROLE_LABELS`).

- [ ] **Step 3: Adicionar o rótulo**

Em `src/app/empresas/page.tsx`:

```ts
const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Admin',
  CASHIER: 'Caixa',
  COOK: 'Cozinheiro',
  CHEF: 'Chef',
};
```

- [ ] **Step 4: Rodar e ver passar**

```bash
npx jest src/app/empresas/page.test.tsx
```

- [ ] **Step 5: Commit**

```bash
git add src/app/empresas/page.tsx src/app/empresas/page.test.tsx
git commit -m "fix(empresas): exibe rótulo Chef na seleção de empresa"
```

---

### Task 4: Frontend — restaurar `empresas` no reload

**Files:**
- Modify: `src/contexts/auth-context.tsx`
- Create: `src/contexts/auth-context.test.tsx`

**Interfaces:**
- Consumes: `localStorage` (`accessToken`, `empresas`).
- Produces: ao montar com `accessToken`, o provider reidrata `empresas` do `localStorage`; `login` grava a lista; `logout` limpa a lista.

- [ ] **Step 1: Escrever o teste de reidratação**

Crie `src/contexts/auth-context.test.tsx`:

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './auth-context';

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/lib/api', () => ({ api: { post: jest.fn() } }));

function EmpresasProbe() {
  const { empresas } = useAuth();
  return <div>{empresas.map((e) => e.nome).join(',') || 'vazio'}</div>;
}

function fakeToken(payload: Record<string, unknown>) {
  return `x.${btoa(JSON.stringify(payload))}.y`;
}

beforeEach(() => {
  localStorage.clear();
});

it('reidrata as empresas do localStorage quando há accessToken', async () => {
  localStorage.setItem(
    'accessToken',
    fakeToken({ sub: 'u1', restaurantId: 'r1', role: 'CHEF', name: 'Chef' }),
  );
  localStorage.setItem(
    'empresas',
    JSON.stringify([{ id: 'r1', nome: 'Portela', role: 'CHEF' }]),
  );

  render(
    <AuthProvider>
      <EmpresasProbe />
    </AuthProvider>,
  );

  await waitFor(() => expect(screen.getByText('Portela')).toBeInTheDocument());
});
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
npx jest src/contexts/auth-context.test.tsx
```

Esperado: falha, pois o provider deixa `empresas` vazio ao montar.

- [ ] **Step 3: Implementar a persistência**

Em `src/contexts/auth-context.tsx`:

No `login`, depois de `setEmpresas(data.empresas);`, grave a lista:

```ts
localStorage.setItem('empresas', JSON.stringify(data.empresas));
```

No `useEffect`, no ramo em que há `accessToken` e o token decodifica, antes do `return`, restaure a lista:

```ts
const savedEmpresas = localStorage.getItem('empresas');
if (savedEmpresas) {
  try {
    setEmpresas(JSON.parse(savedEmpresas));
  } catch {
    localStorage.removeItem('empresas');
  }
}
```

No `logout`, remova a chave:

```ts
localStorage.removeItem('empresas');
```

Não altere `selectEmpresa` nem `switchEmpresa`: a lista precisa sobreviver à troca de empresa.

- [ ] **Step 4: Rodar e ver passar**

```bash
npx jest src/contexts/auth-context.test.tsx
```

- [ ] **Step 5: Adicionar o teste de login**

No mesmo arquivo, amplie os imports do topo para incluir `fireEvent` e `api`
(`import { fireEvent, render, screen, waitFor } from '@testing-library/react';`
e `import { api } from '@/lib/api';`) e adicione:

```tsx
function LoginProbe() {
  const { login } = useAuth();
  return <button onClick={() => login('chef@demo.com', 'chef123')}>entrar</button>;
}

it('guarda as empresas no localStorage depois do login', async () => {
  (api.post as jest.Mock).mockResolvedValue({
    data: {
      partialToken: fakeToken({ sub: 'u1' }),
      empresas: [{ id: 'r1', nome: 'Portela', role: 'CHEF' }],
    },
  });

  render(
    <AuthProvider>
      <LoginProbe />
    </AuthProvider>,
  );

  fireEvent.click(screen.getByText('entrar'));
  await waitFor(() =>
    expect(localStorage.getItem('empresas')).toContain('Portela'),
  );
});
```

Rode de novo `npx jest src/contexts/auth-context.test.tsx`; ambos devem passar.

- [ ] **Step 6: Commit**

```bash
git add src/contexts/auth-context.tsx src/contexts/auth-context.test.tsx
git commit -m "fix(auth): restaura empresas no reload para troca de empresa"
```

---

### Task 5: Atualizar o runbook do túnel

**Files:**
- Modify: `docs/runbooks/tunel-cloudflare.md`

**Interfaces:**
- Produces: runbook com os domínios reais, portas locais, variáveis, restart pós-build e verificações.

- [ ] **Step 1: Substituir o conteúdo**

O runbook atual descreve um túnel nomeado genérico e a porta 3000. Reescreva com:

- **Serviços locais:** frontend `next start -p 3002`, backend `npm run start:dev` em `:3001`, Postgres `docker compose` em `:5434`.
- **Domínios:** `https://gercoz.my-buh.com` → `http://localhost:3002`; `https://gercoz-api.my-buh.com` → `http://localhost:3001`.
- **Túnel:** já criado e rodando via token (`~/.cloudflared/gercoz.token`); o ingress é gerenciado no painel Cloudflare. Não recriar o túnel para o piloto.
- **Variáveis:** backend `ALLOWED_ORIGINS="http://localhost:3000,https://gercoz.my-buh.com"`; frontend `NEXT_PUBLIC_API_URL="https://gercoz-api.my-buh.com"`.
- **Build + restart:**

```bash
cd gercoz-frontend
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npm run build
kill $(lsof -t -i:3002) 2>/dev/null || true
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npx next start -p 3002 &
```

- **Verificação:** `/health`, login do Chef, preflight CORS, CSS e um chunk aninhado (`/_next/static/chunks/app/...`) com 200. Deixe explícito que o HTML pode responder 200 com assets 404 quando o `next start` está defasado.
- **Fallback:** quick tunnel (`cloudflared tunnel --url http://localhost:3002`) só para teste de proxy; não substitui o túnel nomeado.

- [ ] **Step 2: Verificar os comandos**

Rode os `curl` do runbook contra o ambiente atual; todos devem bater com o esperado. Se algum não bater, corrija o runbook antes de commitar.

- [ ] **Step 3: Commit**

```bash
git add docs/runbooks/tunel-cloudflare.md
git commit -m "docs(runbook): atualiza túnel do piloto para a porta 3002"
```

---

### Task 6: Escrever o roteiro de teste do Chef

**Files:**
- Create: `docs/piloto/roteiro-teste.md`

**Interfaces:**
- Produces: roteiro autoexplicativo, com ação, resultado esperado e espaço de anotação.

- [ ] **Step 1: Criar o documento**

Estrutura mínima:

```markdown
# Roteiro de teste do piloto — Chef

**Ambiente:** https://gercoz.my-buh.com
**Login:** chef@demo.com / chef123
**Empresa:** Portela

> Use o navegador do tablet/notebook. Se algo não funcionar, anote em
> `docs/piloto/achados.md` (ou envie foto/print para o Rodrigo) e siga para o
> próximo passo. Não tente corrigir no meio do teste.

## 1. Entrar e escolher a empresa
- [ ] Abrir o endereço, informar e-mail e senha.
- [ ] Selecionar "Portela".
- [ ] Conferir os 4 cards: Fichas Técnicas, Rendimento, Produção, Desvios.

## 2. Ficha técnica
- [ ] Abrir Fichas Técnicas e localizar PROT-001 "Peito de frango desfiado".
- [ ] Conferir: rendimento 3,60 kg, porção 150 g, 24 porções, FC 1,10, FCo 0,72.
- [ ] Abrir o detalhe e conferir o custo por porção.
- [ ] (Opcional) Criar uma ficha do prato real, se o Chef tiver a receita.

## 3. Rendimento
- [ ] Abrir Rendimento e conferir os fatores cadastrados.
- [ ] Criar um ensaio com 3 medições (PB, PL, PC) e ver o agregado.

## 4. Produção — cenário dos documentos
- [ ] Criar um lote com PROT-001, 24 porções × 150 g (3,60 kg).
- [ ] Registrar o consumo real dos insumos.
- [ ] Informar realizado: 3,30 kg úteis, 22 porções conformes, 0 rejeitadas.
- [ ] Informar custo real de R$ 200,00 (ex.: R$ 128,00 em "outros custos";
      o frango do seed soma R$ 72,00).
- [ ] Fechar o lote.
- [ ] Conferir: desvio de −2 porções, aderência 91,67%, R$ 9,09 por porção.

## 5. Desvio AF-R14
- [ ] Abrir um desvio por rendimento abaixo da meta, ligado ao lote.
- [ ] Preencher requisito, gravidade, descrição, responsável e prazo.
- [ ] Conter, tratar (causa + ação), verificar eficácia e encerrar.

## 6. Casos de borda
- [ ] FCo > 1 em uma ficha de teste.
- [ ] Insumo sem preço: o custo aparece como incompleto, não como zero.
- [ ] Conversão kg ↔ g em um item.
- [ ] Correção de lote fechado (só Admin; observe a mensagem).
- [ ] Tentar abrir uma tela de outro restaurante e confirmar o bloqueio.

## 7. Exportação
- [ ] Exportar a ficha em CSV.
- [ ] Exportar o diário do lote em CSV.
- [ ] Imprimir a ficha pelo navegador.

## Anotações
| Passo | O que aconteceu | O que esperava |
|---|---|---|
| | | |
```

- [ ] **Step 2: Revisar contra a spec mestra**

Confira que o roteiro cobre os 7 passos do cenário de aceite e os casos de borda listados na spec mestra. Se faltar algum, inclua.

- [ ] **Step 3: Commit**

```bash
git add docs/piloto/roteiro-teste.md
git commit -m "docs(piloto): roteiro de teste do Chef"
```

---

### Task 7: Criar o registro de achados

**Files:**
- Create: `docs/piloto/achados.md`

**Interfaces:**
- Produces: template de achado e a triagem inicial dos três candidatos identificados antes do dry-run.

- [ ] **Step 1: Criar o documento**

```markdown
# Achados do piloto

Registre um achado por vez. Gravidade: **Bloqueador** (impede completar o
roteiro), **Usabilidade** (funciona, mas atrapalha) ou **Sugestão**
(funcionalidade nova; vira backlog).

## Template

### Achado #N — [título curto]
- **Data:**
- **Passo do roteiro:**
- **O que aconteceu:**
- **O que esperava:**
- **Gravidade:** Bloqueador / Usabilidade / Sugestão
- **Triagem:** Corrigir nesta fase / Follow-up / Backlog
- **Commit de correção:**

## Triagem inicial (antes do dry-run)

| # | Achado | Gravidade | Triagem | Status |
|---|---|---|---|---|
| 1 | Túnel 404 em chunks aninhados e CSS | Bloqueador | Corrigir nesta fase | Task 1 |
| 2 | Label "CHEF" na seleção de empresa | Usabilidade | Corrigir nesta fase | Task 3 |
| 3 | "Trocar empresa" quebra após reload | Bloqueador | Corrigir nesta fase | Task 4 |
```

- [ ] **Step 2: Commit**

```bash
git add docs/piloto/achados.md
git commit -m "docs(piloto): registro de achados do piloto"
```

---

### Task 8: Dry-run como Chef e correções de bloqueadores

**Files:**
- Modify: `docs/piloto/achados.md`
- Modify: qualquer arquivo exigido por um bloqueador encontrado (com teste).

**Interfaces:**
- Consumes: tasks 1–7 concluídas.
- Produces: roteiro executado de ponta a ponta como `chef@demo.com`; bloqueadores corrigidos; achados registrados.

- [ ] **Step 1: Preparar o ambiente**

```bash
cd gercoz-backend
npm run db:reset
npx prisma db seed
cd ../gercoz-frontend
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npm run build
kill $(lsof -t -i:3002) 2>/dev/null || true
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npx next start -p 3002 &
```

Confirme que o backend está em `:3001` e que o túnel responde.

- [ ] **Step 2: Executar o roteiro como Chef**

Abra `https://gercoz.my-buh.com/auth`, entre com `chef@demo.com` / `chef123`,
selecione Portela e siga `docs/piloto/roteiro-teste.md` do passo 1 ao 7.

Registre cada problema em `docs/piloto/achados.md` no momento em que aparecer,
com o passo, o que aconteceu e o que esperava.

- [ ] **Step 3: Triar e corrigir bloqueadores**

Para cada achado **Bloqueador**:
1. Escreva um teste que reproduza o comportamento (backend ou frontend).
2. Rode e veja falhar.
3. Corrija o mínimo.
4. Rode o teste e veja passar.
5. Rode a suíte afetada e o build.
6. Commit com mensagem `fix(<área>): <descrição>`.

Achados de **Usabilidade** podem ser corrigidos nesta fase se forem baratos;
caso contrário, marque `Follow-up`. **Sugestões** vão para `Backlog`, sem
implementação.

- [ ] **Step 4: Reexecutar o roteiro**

Depois das correções, refaça do passo 1 ao 7. O dry-run só termina quando o
Chef (Rodrigo) consegue completar o ciclo sem bloqueador.

- [ ] **Step 5: Registrar o resultado e commitar**

Atualize `docs/piloto/achados.md` com o status final de cada item e a data do
dry-run. Commit:

```bash
git add docs/piloto/achados.md
git commit -m "docs(piloto): resultado do dry-run"
```

Se houve commits de correção, eles já foram feitos nos passos anteriores.

---

### Task 9: Gates finais e publicação

**Files:** nenhum.

- [ ] **Step 1: Backend — testes e build**

```bash
cd gercoz-backend
npm test
npm run build
```

Esperado: 38 suítes / 400 testes verdes (baseline; o e2e alterado roda em
`npm run test:e2e`, não no `npm test`) e build limpo.

- [ ] **Step 2: Backend — e2e do seed**

```bash
npm run test:e2e
```

Esperado: todas as suítes e2e verdes, incluindo `decimal-http.e2e-spec.ts` com
Portela.

- [ ] **Step 3: Frontend — testes e build**

```bash
cd ../gercoz-frontend
npm test
npm run build
```

Esperado: 63 suítes (61 + `empresas/page.test.tsx` + `auth-context.test.tsx`)
e os 384 testes anteriores + os novos, todos verdes; build exit 0.

- [ ] **Step 4: Revisar o diff e o status**

```bash
cd ../gercoz-backend && git status --short && git log --oneline -6
cd ../gercoz-frontend && git status --short && git log --oneline -6
```

Nenhum arquivo não intencional (`.DS_Store`, logs, `graft/`) deve entrar nos
commits.

- [ ] **Step 5: Publicar**

```bash
cd ../gercoz-backend && git push origin feat/fase-5-piloto
cd ../gercoz-frontend && git push origin feat/fase-5-piloto
```

Depois do review/aprovação, mescle em `main` e envie ao origin, como nas fases
anteriores.

---

## Self-Review

- **Cobertura da spec:** seed final (Task 2), usuário Chef/permissões (verificação
  na Task 8), túnel (Tasks 1 e 5), roteiro (Task 6), achados/correções (Tasks 7
  e 8), gates (Task 9). A ficha de prato real é operacional e opcional, como a
  spec declara.
- **Sem funcionalidade nova:** as duas mudanças de frontend são correções de
  bug; o backend só muda o seed e o teste.
- **Nenhum placeholder:** domínios, portas, credenciais, comandos e valores
  esperados estão explícitos.
- **Consistência de tipos:** `Empresa` (`id`, `nome`, `role`) é o mesmo shape
  usado pelo `AuthContext`, pela `EmpresasPage` e pelo e2e.
