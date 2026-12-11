# Túnel Cloudflare para o piloto

## Pré-requisitos
- `cloudflared` instalado (`brew install cloudflared`).
- Backend em `localhost:3001` e frontend em `localhost:3000`.

## Túnel nomeado com dois hostnames
1. `cloudflared tunnel login`
2. `cloudflared tunnel create gercoz-piloto`
3. Criar `~/.cloudflared/config.yml`:

```yaml
tunnel: <TUNNEL_ID>
credentials-file: /Users/<usuario>/.cloudflared/<TUNNEL_ID>.json
ingress:
  - hostname: gercoz-app.<dominio>
    service: http://localhost:3000
  - hostname: gercoz-api.<dominio>
    service: http://localhost:3001
  - service: http_status:404
```

4. `cloudflared tunnel route dns gercoz-piloto gercoz-app.<dominio>`
5. `cloudflared tunnel route dns gercoz-piloto gercoz-api.<dominio>`
6. `cloudflared tunnel run gercoz-piloto`

## Variáveis
- Backend `.env`: `ALLOWED_ORIGINS="https://gercoz-app.<dominio>"`
- Frontend `.env.local`: `NEXT_PUBLIC_API_URL="https://gercoz-api.<dominio>"`
- Reiniciar o frontend depois de mudar `NEXT_PUBLIC_API_URL`.

## Verificação
- `curl https://gercoz-api.<dominio>/health` → `{"status":"ok"}`
- Abrir `https://gercoz-app.<dominio>`, logar com `admin@demo.com` / `admin123`.
- Login, troca de empresa, listagem de ingredientes e produtos.

## Verificação rápida (sem domínio próprio)
1. `cloudflared tunnel --url http://localhost:3000`
2. O URL `https://<aleatorio>.trycloudflare.com` deve servir a página de login.

Este teste confirma que o app sobe atrás do proxy, mas não substitui o túnel nomeado.
