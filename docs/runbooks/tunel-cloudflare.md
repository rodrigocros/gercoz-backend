# Túnel Cloudflare do piloto (histórico)

> **Retirado de uso.** Este documento descreve o túnel usado no piloto em
> `https://gercoz.my-buh.com` / `https://gercoz-api.my-buh.com`, que não está
> mais ativo. A produção atual roda em `https://my-buh.com` (Vercel) e
> `https://api.my-buh.com` (Railway) — ver `docs/runbooks/producao.md`.

O `cloudflared` rodava na máquina do Rodrigo com um túnel gerenciado por token
(`~/.cloudflared/gercoz.token`), com ingress (hostname → porta local)
configurado no painel Cloudflare. O backend rodava em `:3001` e o frontend em
`:3002`.

Se algum dia for necessário subir um túnel temporário sem domínio próprio:

```bash
cloudflared tunnel --url http://localhost:3002
```

O URL `https://<aleatorio>.trycloudflare.com` serve a página de login.
