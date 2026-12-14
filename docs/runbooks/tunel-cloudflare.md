# Túnel Cloudflare do piloto

## Visão geral

| Serviço | Local | Público |
|---|---|---|
| Frontend (Next.js) | `http://localhost:3002` | `https://gercoz.my-buh.com` |
| API (NestJS) | `http://localhost:3001` | `https://gercoz-api.my-buh.com` |
| Postgres | `localhost:5434` | não exposto |

O `cloudflared` roda na máquina do Rodrigo com um túnel gerenciado por token
(`~/.cloudflared/gercoz.token`). O ingress (hostname → porta local) é
configurado no painel Cloudflare; não é necessário `cert.pem` para operar o
túnel via token.

> Não recrie o túnel para o piloto. Os dois hostnames já existem e o token já
> está instalado.

## Pré-requisitos

- `cloudflared` instalado (`brew install cloudflared`).
- Postgres de dev no ar (`docker compose ps` deve mostrar
  `gercoz-backend-db-1` saudável na porta 5434).
- Backend em `:3001` e frontend em `:3002`.
- Token em `~/.cloudflared/gercoz.token` (permissão `600`).

## Subir os serviços locais

Backend:

```bash
cd gercoz-backend
npm run start:dev
```

Frontend de produção local (o build precisa da URL pública da API):

```bash
cd gercoz-frontend
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npm run build
kill $(lsof -t -i:3002) 2>/dev/null || true
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npx next start -p 3002
```

O `cloudflared` já roda como processo do sistema. Se precisar reiniciar:

```bash
pkill -f 'cloudflared tunnel --no-autoupdate run' 2>/dev/null || true
nohup cloudflared tunnel --no-autoupdate run \
  --token "$(cat ~/.cloudflared/gercoz.token)" \
  > /tmp/cloudflared-gercoz.log 2>&1 &
```

## Variáveis

Backend `.env`:

```env
ALLOWED_ORIGINS="http://localhost:3000,https://gercoz.my-buh.com"
```

Frontend `.env.local`:

```env
NEXT_PUBLIC_API_URL="https://gercoz-api.my-buh.com"
```

`NEXT_PUBLIC_API_URL` é **inlined no build**. Mudar o `.env.local` e rodar
`next start` sem rebuildar não muda a URL usada pelo navegador.

## A armadilha do build desatualizado

`next start` lê o build em `.next` no momento em que sobe. Se você rodar
`npm run build` com o servidor antigo ainda no ar, o HTML pode continuar
respondendo `200` enquanto CSS e chunks aninhados respondem `404` — o servidor
está com um BUILD_ID defasado em relação ao disco.

Sempre que buildar:

```bash
kill $(lsof -t -i:3002) 2>/dev/null || true
NEXT_PUBLIC_API_URL=https://gercoz-api.my-buh.com npx next start -p 3002 &
```

## Verificação

```bash
curl -s -o /dev/null -w 'health: %{http_code}\n' \
  https://gercoz-api.my-buh.com/health

curl -s -o /dev/null -w 'login: %{http_code}\n' -X POST \
  https://gercoz-api.my-buh.com/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"chef@demo.com","password":"chef123"}'

curl -s -o /dev/null -w 'preflight: %{http_code}\n' -X OPTIONS \
  https://gercoz-api.my-buh.com/auth/login \
  -H 'Origin: https://gercoz.my-buh.com' \
  -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: content-type'
```

Esperado: `health: 200`, `login: 200`, `preflight: 204`.

Para conferir que o frontend está servindo os assets:

```bash
TMP=$(mktemp -d)
curl -s "https://gercoz.my-buh.com/auth?x=$(date +%s)" -o "$TMP/auth.html"
CSS=$(grep -o '/_next/static/css/[^"]*' "$TMP/auth.html" | head -n 1)
CHUNK=$(grep -o '/_next/static/chunks/app/[^"]*' "$TMP/auth.html" | head -n 1)
curl -s -o /dev/null -w 'css: %{http_code}\n' "https://gercoz.my-buh.com$CSS"
curl -s -o /dev/null -w 'chunk: %{http_code}\n' "https://gercoz.my-buh.com$CHUNK"
```

Esperado: `css: 200` e `chunk: 200`. Se um deles der `404`, o `next start`
está defasado — refaça o build e reinicie.

## Checklist de prontidão para o Chef

- [ ] `health`, `login` e `preflight` respondem como acima.
- [ ] `https://gercoz.my-buh.com/auth` abre com CSS e formulário estilizado.
- [ ] Login com `chef@demo.com` / `chef123` mostra a empresa Portela.
- [ ] `/modulos` mostra os 4 cards (Fichas, Rendimento, Produção, Desvios).
- [ ] `/fichas`, `/rendimento`, `/producao` e `/desvios` carregam sem 404.
- [ ] Um chunk aninhado (`/_next/static/chunks/app/...`) responde `200`.

## Problemas comuns

| Sintoma | Causa provável | Correção |
|---|---|---|
| HTML 200, CSS/chunk 404 | `next start` defasado após build | Rebuildar e reiniciar o `next start` |
| API 502/1033 no túnel | Backend parado ou na porta errada | Subir o backend em `:3001` |
| Login 200 mas chamadas do navegador falham | `NEXT_PUBLIC_API_URL` inlined errado | Rebuildar com a URL pública e reiniciar |
| Preflight 403 | Origem fora de `ALLOWED_ORIGINS` | Ajustar o `.env` do backend e reiniciar |
| `cloudflared tunnel list` pede certificado | Túnel é gerenciado por token | Operar pelo painel Cloudflare; não precisa de `cert.pem` |

## Fallback rápido (sem domínio próprio)

Só para confirmar que o app sobe atrás do proxy:

```bash
cloudflared tunnel --url http://localhost:3002
```

O URL `https://<aleatorio>.trycloudflare.com` deve servir a página de login.
Isso não substitui o túnel nomeado do piloto.
