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

## Achados do dry-run (2026-12-14)

### Achado #4 — "Trocar empresa" ainda esvazia a lista de empresas
- **Data:** 2026-12-14
- **Passo do roteiro:** 1 (Trocar empresa, depois de recarregar a página)
- **O que aconteceu:** depois de recarregar `/modulos` e clicar em **Trocar
  empresa**, a tela `/empresas` mostra "Não foi possível recuperar suas
  empresas" em vez do card Portela (que continua no `localStorage`).
- **O que esperava:** a tela **Selecione a empresa** mostra o card **Portela**
  com o rótulo **Chef**.
- **Causa:** `switchEmpresa` limpa o `accessToken` do `localStorage` e depois
  chama `POST /auth/logout`; o interceptor de requisição lê o token já
  removido, o logout responde 401, o interceptor de resposta não acha
  `refreshToken` (também já removido) e força `window.location.href = '/auth'`;
  o middleware redireciona para `/empresas` com um mount novo do
  `AuthProvider`, cujo caminho de `partialToken` não reidrata `empresas`.
  A Task 4 só cobriu o caminho com `accessToken`.
- **Gravidade:** Bloqueador
- **Triagem:** Corrigir nesta fase
- **Commit de correção:** `527392e`

### Achado #5 — Segunda seleção de empresa envia `Bearer null` após reload
- **Data:** 2026-12-14
- **Passo do roteiro:** 1 (selecionar Portela de novo depois de Trocar empresa)
- **O que aconteceu:** depois de recarregar `/modulos` e clicar em **Trocar
  empresa**, o card Portela aparece, mas clicar nele não navega: o
  `POST /auth/select-empresa` sai com `Authorization: Bearer null` e responde
  401.
- **O que esperava:** selecionar Portela e voltar para `/modulos`.
- **Causa:** no mount do `AuthProvider`, quando há `accessToken`, o `useEffect`
  retorna antes de reidratar o estado `partialToken`; depois do `switchEmpresa`
  (que só limpa o `accessToken`) o estado `partialToken` continua `null`.
- **Gravidade:** Bloqueador
- **Triagem:** Corrigir nesta fase
- **Commit de correção:** `a1bac8d`

### Achado #6 — Detalhe da ficha não traz itens, processo nem alergênicos
- **Data:** 2026-12-14
- **Passo do roteiro:** 2 (conferir Formulação e Processo) e 6 (aprovar a revisão 2)
- **O que aconteceu:** a ficha PROT-001 abre mostrando "Nenhum item na
  formulação" e o botão **Aprovar** fica desabilitado com "Adicione ao menos um
  item para aprovar", embora a ficha tenha o item Frango inteiro (os Custos
  aparecem corretos, R$ 72,00, porque vêm de outro endpoint).
- **O que esperava:** a aba **Formulação** mostra Frango inteiro, base PC,
  3,6 kg, FC 1,10, FCo 0,72; a aba **Processo** mostra as etapas; e uma revisão
  com itens pode ser aprovada.
- **Causa:** `TechnicalSheetsService.findOne` inclui as revisões sem o
  `revisionDetailInclude` (itens, etapas e alergênicos); o teste unitário
  cristalizava o include sem conteúdo.
- **Gravidade:** Bloqueador
- **Triagem:** Corrigir nesta fase
- **Commit de correção:** `6316d14`

### Achado #7 — Aviso de fator homologado não dizia onde estava a ação
- **Data:** 2026-12-14
- **Passo do roteiro:** 6 (criar a revisão 2 depois de homologar o FCo 0,72)
- **O que aconteceu:** ao abrir o editor da revisão 2, o rodapé mostrava
  "Há fator de FCo homologado para o item 1. Use o fator herdado ou limpe o
  valor manual." e o botão **Salvar rascunho** ficava desabilitado. A mensagem
  mandava limpar um valor que não é editável, e não dizia que a ação fica na
  aba **Formulação** (botão **Usar fator herdado**).
- **O que esperava:** a mensagem apontar o caminho para resolver o conflito;
  depois de **Formulação → Usar fator herdado**, o rascunho salva normalmente
  (o FCo continua 0,72, agora herdado do fator homologado).
- **Gravidade:** Usabilidade
- **Triagem:** Corrigir nesta fase
- **Commit de correção:** `f3faa10` (frontend)

### Achado #8 — CSV usa números brutos (ponto decimal e aderência em fração)
- **Data:** 2026-12-14
- **Passo do roteiro:** 8 (exportação CSV)
- **O que aconteceu:** os CSV saem em formato bruto: `Porcao;140;G`,
  `Realizado;3.3;22;0`, `Aderencia;0.9166666666666666` em vez de `91,7%` e
  ruído de ponto flutuante como `Custo por porcao;2.8000000000000003`.
  No Excel/Numbers em português os números com ponto podem precisar de ajuste
  de importação.
- **O que esperava:** os valores conferem com o cenário (aderência 0.9166… =
  91,7%), mas a leitura seria mais direta com vírgula decimal e percentual.
- **Gravidade:** Usabilidade
- **Triagem:** Corrigir nesta fase (resolvido no ciclo do motor de cálculo)
- **Resolução:** exportações CSV da ficha e do lote passam a usar vírgula
  decimal, BRL com 2 casas e percentual na aderência (pt-BR).
- **Commit de correção:** `4baaf87` (ficha) e `ff15bf8` (lote)

## Resultado do dry-run (2026-12-14)

Dry-run do roteiro completo (passos 1 a 8) executado como **Chef** no túnel
`https://gercoz.my-buh.com` / `https://gercoz-api.my-buh.com`, sobre banco
resetado e semeado (`npm run db:reset && npx prisma db seed`), com roteiro
automatizado via navegador (Chrome) e conferência visual dos valores.

- **Bloqueadores restantes:** nenhum. Todos os passos 1–8 concluíram sem
  bloqueador após as correções #4, #5, #6 e #7.
- **Correções desta fase (dry-run):**
  - Backend `6316d14` — detalhe da ficha traz itens, processo e alergênicos (#6).
  - Frontend `527392e` — restaura empresas com `partialToken` e evita redirect no logout (#4).
  - Frontend `a1bac8d` — reidrata `partialToken` junto com o accessToken (#5).
  - Frontend `f3faa10` — aviso de fator homologado aponta a aba Formulação (#7).
- **Valores conferidos:** PROT-001 (3,6 kg / 150 g / 24 / FC 1,1 / FCo 0,72 /
  R$ 72,00 / R$ 3,00 / 5,5 kg); agregado dos 3 ensaios (Σ 16,5 / 15 / 10,8 kg,
  FC 1,1, FCo 0,72, global 0,6545); LOTE-PILOTO-01 (consumos 2,6 kg L1 R$ 52,00
  e 1.000 g L2 R$ 20,00, controle 68 °C fora dos limites, aderência 91,7%,
  desvio -2, custo total R$ 200,00, custo/porção R$ 9,09); desvio AF-R14
  aberto→contido→tratado→em verificação→encerrado com eficácia aprovada;
  revisão 2 com porção 140 g aprovada e lote original congelado na rev. 1;
  TESTE-FCO com FCo 1,2 herdado (compra 0,917 kg, custo R$ 20,00, R$ 2,00/porção);
  LOTE-PILOTO-SOBRA (sobra 0,15 kg, valor R$ 8,18, custo total R$ 180,00,
  custo/porção R$ 8,18).
- **Acesso cruzado (7.7):** testado com a ficha `BETA-001` da **Lanchonete
  Beta**; o Chef recebeu "Ficha não encontrada" (404), sem vazar dados.
- **Limitação conhecida (7.2):** "insumo sem preço" não é reproduzível pela UI
  (custo do insumo é obrigatório); coberto por testes automatizados.
- **Exportação (8):** CSV da ficha PROT-001 rev. 2 e do lote LOTE-PILOTO-01
  baixados e conferidos; pré-visualização de impressão gerada em PDF para a
  ficha e para o lote. Formato numérico bruto do CSV registrado no achado #8.
- **Observação de teste:** a ficha `TESTE-FCO` (caso 7.1) ficou como rascunho
  não aprovado, como previsto no roteiro; o banco do teste do Chef deve ser
  resetado/semeado antes da execução dele.
