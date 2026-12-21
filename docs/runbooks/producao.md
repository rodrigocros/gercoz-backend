# Runbook de produção — Gercoz

> **Domínio provisório:** `https://my-buh.com` (e `https://api.my-buh.com` para a
> API) até a compra do domínio oficial. Ao comprar o domínio definitivo, trocar
> os domínios na Vercel e na Railway, atualizar `ALLOWED_ORIGINS` e
> `NEXT_PUBLIC_API_URL` e refazer o build do frontend.

## Visão geral

| Serviço | Produção | Onde roda | Observações |
|---|---|---|---|
| Frontend (Next.js) | `https://my-buh.com` | Vercel | `www.my-buh.com` redireciona para o apex (308) |
| API (NestJS) | `https://api.my-buh.com` | Railway (`gercoz-api`, região `ams`) | Infra em `.railway/railway.ts` |
| Banco | Neon | Externo | `DATABASE_URL` configurada nas variáveis da Railway |
| DNS | Cloudflare | — | `@`/`www` → Vercel; `api` → CNAME `0empij3t.up.railway.app` |

O antigo túnel Cloudflare do piloto (`gercoz.my-buh.com` /
`gercoz-api.my-buh.com`) foi **retirado de uso**. Ver
`docs/runbooks/tunel-cloudflare.md` apenas como referência histórica.

## Configuração

### Backend (Railway)

- Infra como código: `gercoz-backend/.railway/railway.ts`
- Variável de produção `ALLOWED_ORIGINS`:
  `https://my-buh.com,https://www.my-buh.com`
- Healthcheck: `/health` na porta `3001`
- `gercoz-backend/.env` local:
  `ALLOWED_ORIGINS="http://localhost:3000,https://my-buh.com,https://www.my-buh.com"`

### Frontend (Vercel)

- Variável de produção `NEXT_PUBLIC_API_URL="https://api.my-buh.com"`
- `NEXT_PUBLIC_API_URL` é **inlined no build**: alterar a variável exige novo
  deploy na Vercel, não basta reiniciar.
- Domínios na Vercel: `my-buh.com` (principal) e `www.my-buh.com` (redirect).

## Verificação

```bash
curl -s -o /dev/null -w 'health: %{http_code}\n' \
  https://api.my-buh.com/health

curl -s -o /dev/null -w 'login: %{http_code}\n' -X POST \
  https://api.my-buh.com/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"chef@demo.com","password":"chef123"}'

curl -s -o /dev/null -w 'preflight: %{http_code}\n' -X OPTIONS \
  https://api.my-buh.com/auth/login \
  -H 'Origin: https://my-buh.com' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type'
```

Esperado: `health: 200`, `login: 200`, `preflight: 204`.

Para conferir o frontend e os assets:

```bash
TMP=$(mktemp -d)
curl -s "https://my-buh.com/auth?x=$(date +%s)" -o "$TMP/auth.html"
CSS=$(grep -o '/_next/static/css/[^"]*' "$TMP/auth.html" | head -n 1)
CHUNK=$(grep -o '/_next/static/chunks/app/[^"]*' "$TMP/auth.html" | head -n 1)
curl -s -o /dev/null -w 'css: %{http_code}\n' "https://my-buh.com$CSS"
curl -s -o /dev/null -w 'chunk: %{http_code}\n' "https://my-buh.com$CHUNK"
```

Esperado: `css: 200` e `chunk: 200`.

## Checklist de prontidão para o Chef

- [ ] `health`, `login` e `preflight` respondem como acima.
- [ ] `https://my-buh.com/auth` abre com CSS e formulário estilizado.
- [ ] Login com `chef@demo.com` / `chef123` mostra a empresa Portela.
- [ ] `/modulos` mostra os 4 cards (Fichas, Rendimento, Produção, Desvios).
- [ ] `/fichas`, `/rendimento`, `/producao` e `/desvios` carregam sem 404.
- [ ] Um chunk aninhado (`/_next/static/chunks/app/...`) responde `200`.

## Problemas comuns

| Sintoma | Causa provável | Correção |
|---|---|---|
| Login 200 mas chamadas do navegador falham | `NEXT_PUBLIC_API_URL` errado no build da Vercel | Corrigir a variável e refazer o deploy |
| Preflight 403 | Origem fora de `ALLOWED_ORIGINS` na Railway | Ajustar a variável na Railway (o serviço reinicia) |
| API fora do ar | Deploy/healthcheck da Railway falhando | Ver logs do serviço `gercoz-api` no painel da Railway |
| `api.my-buh.com` sem certificado | Domínio custom pendente na Railway/Cloudflare | Conferir sync do domínio na Railway e o CNAME `api` no Cloudflare |
| Frontend 404 em CSS/chunks | Build/deploy incompleto na Vercel | Refazer o deploy do frontend |
