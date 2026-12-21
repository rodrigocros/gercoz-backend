# Roteiro de teste do piloto — Chef

**Ambiente:** https://my-buh.com (domínio provisório até a compra do domínio oficial)
**Login:** chef@demo.com / chef123
**Empresa:** Portela
**Tempo estimado:** 40–50 minutos

> Use o navegador do tablet/notebook. Se algo não funcionar, anote em
> `docs/piloto/achados.md` (ou envie foto/print para o Rodrigo) e siga para o
> próximo passo. **Não tente corrigir no meio do teste.**

Cada passo tem uma caixa para marcar e, quando fizer sentido, um campo de
anotação. Os valores entre parênteses são os esperados; se o que aparecer na
tela for diferente, anote na tabela do final.

---

## 1. Entrar e escolher a empresa

- [ ] Abrir `https://my-buh.com/auth`.
  - Esperado: a página carrega com o card de login estilizado (não é só texto
    sem formatação).
- [ ] Informar **Email** `chef@demo.com` e **Senha** `chef123`, clicar em
      **Entrar**.
  - Esperado: tela **Selecione a empresa** com 1 card: **Portela**, com o
    rótulo **Chef** (não "CHEF").
- [ ] Clicar em **Portela**.
  - Esperado: `/modulos` com 4 cards: **Fichas Técnicas**, **Rendimento**,
    **Produção** e **Desvios**. No topo, o nome do usuário e o rótulo **Chef**.
- [ ] Clicar em **Trocar empresa**.
  - Esperado: volta para a tela **Selecione a empresa** com o card Portela
    ainda visível (a lista não fica vazia).
- [ ] Clicar em **Portela** de novo para voltar a `/modulos`.

**Anotações do passo 1:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## 2. Ficha técnica

- [ ] Abrir **Fichas Técnicas** (card do módulo ou menu).
  - Esperado: a lista mostra **PROT-001 — Peito de frango desfiado** com status
    **Aprovada**.
- [ ] Abrir a ficha PROT-001.
  - Esperado: cabeçalho com código, nome e setor; abas **Formulação**,
    **Processo**, **Rendimento**, **Custos** e **Histórico**.
- [ ] Conferir a aba **Formulação**:
  - [ ] Insumo **Frango inteiro**, base **PC**, quantidade **3,6 kg**, **FC
        1,1** (1,10), **FCo 0,72**.
- [ ] Conferir a aba **Rendimento**:
  - [ ] Rendimento útil **3,6 kg**, porção padrão **150 g**, porções previstas
        **24**, política de sobra **Tudo em porções**.
- [ ] Conferir a aba **Custos**:
  - [ ] Custo total **R$ 72,00**; custo por porção **R$ 3,00**; necessidade de
        compra **Frango inteiro 5,5 kg**.
- [ ] (Opcional) Se você tiver a receita de um prato real, clique em **Nova
      ficha**, preencha os dados e a formulação (o vínculo com um produto do
      cardápio é opcional; produtos são cadastrados pelo Admin). Se não tiver,
      pule este item e siga para o passo 3.

**Anotações do passo 2:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## 3. Rendimento

- [ ] Abrir **Rendimento**.
  - Esperado: abas **Fatores** e **Ensaios**; inicialmente nenhum fator
    cadastrado.
- [ ] Na aba **Ensaios**, clicar em **Novo ensaio** e criar 3 ensaios do mesmo
      insumo (**Frango inteiro**), com os mesmos **Método**, **Equipamento** e
      **Ponto de pesagem** (ex.: "Ficha técnica", "Balança de cozinha",
      "Cozinha quente"). Em cada ensaio preencher e clicar em **Registrar
      ensaio**; depois de registrar, clicar em **Registrar outro ensaio** para
      o próximo e, no terceiro, em **Ver ensaios**:
  - [ ] Ensaio 1: **PB 5,50**, **PL 5,00**, **PC 3,60** (em kg).
  - [ ] Ensaio 2: **PB 5,50**, **PL 5,00**, **PC 3,60** (em kg).
  - [ ] Ensaio 3: **PB 5,50**, **PL 5,00**, **PC 3,60** (em kg).
- [ ] Clicar em **Calcular agregado** (insumo **Frango inteiro**, equipamento e
      ponto de pesagem iguais aos dos ensaios ou "Todos").
  - Esperado: **3 ensaios**, **Σ PB 16,5 kg**, **Σ PL 15 kg**, **Σ PC 10,8 kg**,
        **FC 1,1**, **FCo 0,72**, **Rend. global 0,6545** (equivale a 65,45%).
- [ ] Opcional: clicar em **Criar fator medido** e depois em **Homologar** para
      deixar o fator medido como homologado.

**Anotações do passo 3:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## 4. Produção — cenário dos documentos

### 4.1 Criar o lote

- [ ] Abrir **Produção** e clicar em **Novo lote**.
- [ ] Preencher:
  - [ ] **Código do lote:** `LOTE-PILOTO-01`
  - [ ] **Revisão aprovada:** `PROT-001 · Peito de frango desfiado — rev. 1`
        (ao selecionar, o resumo deve mostrar rendimento 3,6 kg, porção padrão
        150 g e porções planejadas 24)
  - [ ] **Meta:** **Porções** = `24`
  - [ ] Clicar em **Calcular necessidade de compra** → esperado:
        **Frango inteiro 5,5 kg** (sem aviso de insumo sem preço)
  - [ ] **Equipe:** `Cozinha` e **Turno:** `Manhã` (opcional)
- [ ] Clicar em **Criar lote**.
  - Esperado: abre o detalhe do lote `LOTE-PILOTO-01` com status **Planejado**.
- [ ] Clicar em **Iniciar** e confirmar em **Confirmar**.
  - Esperado: status **Em andamento**; aparecem as seções de consumo,
    controles e desvios.

### 4.2 Registrar o consumo real (cobre conversão kg ↔ g e mistura de lotes)

- [ ] Na seção **Registrar consumo**, lançar duas linhas de **Frango inteiro**:
  - [ ] Linha 1: quantidade `2,6`, unidade `kg`, **Lote de origem**
        `L1 — Frigorífico`, clicar em **Registrar consumo**.
        → custo da linha **R$ 52,00** (preço R$ 20,00/kg).
  - [ ] Linha 2: quantidade `1000`, unidade `g`, **Lote de origem**
        `L2 — Frigorífico`, clicar em **Registrar consumo**.
        → custo da linha **R$ 20,00** (1000 g = 1 kg).
  - [ ] As duas linhas ficam listadas com lote de origem e preço vigente;
        total de insumos **R$ 72,00**.

### 4.3 Registrar um controle de temperatura (fora do limite)

- [ ] Na seção **Registrar controle**, preencher:
  - [ ] **Tipo:** `Temperatura`; **Valor:** `68`; **Unidade:** `°C`;
        **Limite mínimo:** `74`; **Limite máximo:** `90`;
        **Operador:** `Chef`; **Ação:** `Reaquecer`.
  - [ ] Clicar em **Registrar controle**.
  - [ ] Esperado: o controle aparece listado com a marca **Fora dos limites**.

### 4.4 Fechar o lote

- [ ] Clicar em **Fechar lote** e preencher no diálogo:
  - [ ] **Peso real:** `3,3` (kg)
  - [ ] **Porções reais:** `22`
  - [ ] **Porções rejeitadas:** `0`
  - [ ] **Custo de embalagem:** `0`
  - [ ] **Outros custos:** `128,00` (soma com os R$ 72,00 dos insumos para dar
        o custo real de R$ 200,00)
  - [ ] Clicar em **Fechar lote** e confirmar em **Fechar**.
  - [ ] Esperado: status **Fechado**.

### 4.5 Conferir o resumo do lote

Na seção **Resumo**, conferir:

- [ ] Peso planejado **3,6 kg** · Peso realizado **3,3 kg**
- [ ] Porções planejadas **24** · Porções realizadas **22**
- [ ] **Aderência 91,7%** (22 ÷ 24 = 91,67%; a tela arredonda para 1 casa)
- [ ] **Desvio (porções) -2**
- [ ] Porções conformes **22** · rejeitadas **0**
- [ ] **Custo total R$ 200,00**
- [ ] **Custo por porção R$ 9,09** (200 ÷ 22)

**Anotações do passo 4:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## 5. Desvio AF-R14

- [ ] No próprio lote fechado, na seção de desvios, clicar em **Abrir desvio**
      (o lote já vem selecionado). Se preferir, abrir **Desvios → Abrir
      desvio** e escolher `LOTE-PILOTO-01`.
- [ ] Preencher:
  - [ ] **Requisito:** `AF-R14 — rendimento abaixo da meta`
  - [ ] **Gravidade:** `Média`
  - [ ] **Quantidade impactada:** `2` · **Unidade:** `porções`
  - [ ] **Responsável:** `Chef` · **Prazo:** uma data futura
  - [ ] **Descrição:** `Lote rendeu 22 porções das 24 planejadas.`
  - [ ] Clicar em **Abrir desvio**.
  - [ ] Esperado: o desvio abre com status **Aberto**, ligado ao
        `LOTE-PILOTO-01` e com responsável e prazo visíveis.
- [ ] Clicar em **Conter** → preencher **Contenção** (ex.: "Lote
      identificado e separado para análise") → **Conter**.
  - Esperado: status **Contido**.
- [ ] Clicar em **Tratar** → preencher **Causa** (ex.: "Perda na desfiagem"),
      **Ação corretiva** (ex.: "Ajustar tempo de cozimento e treinar equipe") e
      **Disposição** → **Tratar**.
  - Esperado: status **Em tratamento**.
- [ ] Clicar em **Enviar para verificação** e confirmar.
  - Esperado: status **Em verificação**.
- [ ] Clicar em **Verificar** → preencher **Método** (ex.: "Pesagem do próximo
      lote"), **Resultado** (ex.: "24 porções conformes"), **Evidência** (ex.:
      "Foto da pesagem e registro no lote seguinte") e marcar **Eficácia
      comprovada** → **Verificar**.
- [ ] Clicar em **Encerrar** → preencher **Disposição** (ex.: "Ação eficaz,
      encerrar") → **Encerrar**.
  - Esperado: status **Encerrado**, com a linha do tempo mostrando todas as
    etapas (abertura, contenção, tratamento, verificação, encerramento).

**Anotações do passo 5:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## 6. Nova revisão v2 e histórico congelado

- [ ] Abrir **Fichas Técnicas → PROT-001** (revisão 1 aprovada).
- [ ] Clicar em **Criar nova revisão**, informar o motivo (ex.: `Ajuste de
      porção após o piloto`) e clicar em **Criar revisão**.
  - Esperado: abre o editor da revisão **2** em rascunho (a revisão 1 continua
    no **Histórico**).
- [ ] Se aparecer no rodapé o aviso *"Há fator de FCo homologado para o item
      1. Vá em "Formulação" e clique em "Usar fator herdado"."*, abrir a aba
      **Formulação** e clicar em **Usar fator herdado** no campo **FCo 1**
      (o botão **Salvar rascunho** fica desabilitado enquanto esse conflito
      existir, porque o FCo 0,72 agora tem um fator homologado).
- [ ] No editor, abrir a aba **Rendimento**, alterar **Porção padrão** para
      `140` g e clicar em **Salvar rascunho**.
- [ ] Voltar a **Fichas Técnicas → PROT-001**, clicar em **Enviar para
      revisão** e depois em **Aprovar** → **Confirmar aprovação**.
  - Esperado: revisão **2** aprovada; a revisão 1 aparece como substituída no
    **Histórico**.
- [ ] Abrir novamente o lote `LOTE-PILOTO-01`.
  - [ ] Esperado: o lote **continua na rev. 1**, com os dois consumos de
        Frango inteiro, os preços vigentes, o custo total de R$ 200,00, o custo
        por porção de R$ 9,09, o desvio ligado e a aderência 91,7% — nada muda
        com a aprovação da v2.
- [ ] Abrir **Produção → Novo lote** e verificar a lista **Revisão aprovada**.
  - Esperado: só aparece a **rev. 2** de PROT-001 para lotes novos. (Não é
        preciso criar outro lote aqui; cancele voltando para a lista.)

**Anotações do passo 6:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## 7. Casos de borda

### 7.1 Fator com FCo > 1

- [ ] Abrir **Rendimento → Fatores → Novo fator**.
  - [ ] **Insumo:** `Frango inteiro`; **Tipo:** `FCo`; **Valor:** `1,2`;
        **Fonte:** `Ensaio de absorção` (os demais campos são opcionais);
        clicar em **Salvar**.
  - [ ] Esperado: o fator aparece na lista com valor **1,2** e status
        **Referência** (estimativa, não homologada).
  - [ ] Clicar em **Homologar** e confirmar.
  - [ ] Esperado: status **Homologado** — o sistema aceita FCo maior que 1.
- [ ] Abrir **Fichas Técnicas → Nova ficha**, criar uma ficha de teste
      `TESTE-FCO` (preencha Código, Nome e Setor) e clicar em **Criar ficha**.
- [ ] No editor do rascunho:
  - [ ] Na aba **Rendimento**, preencher **Rendimento** `1` kg, **Porção
        padrão** `100` g e **Porções previstas** `10`.
  - [ ] Na aba **Formulação**, clicar em **Adicionar item**, escolher **Frango
        inteiro**, base **PC**, quantidade `1` kg.
  - [ ] Conferir que o **FCo** aparece como **1,2** com o texto "Herdado do
        fator homologado" (o FC fica manual: digite `1,10`).
  - [ ] Clicar em **Salvar rascunho** e abrir a aba **Custos**.
  - [ ] Esperado: o custo e a necessidade de compra são calculados sem travar,
        usando FCo 1,2. (Não é preciso aprovar; pode sair.)

### 7.2 Insumo sem preço (limitação conhecida)

- [ ] O cadastro de insumo exige custo (**Custo (R$)** é obrigatório e não
      aceita ficar em branco). Portanto **não há como deixar um insumo sem
      preço pela interface** para testar o "custo incompleto".
  - [ ] Se você tentar salvar com o custo em branco, o formulário trata como
        **R$ 0,00** (preço zero, não preço ausente). Anote se isso confundir.
  - [ ] A regra "preço ausente deixa o custo incompleto, nunca zero" é coberta
        por testes automatizados; registre em achados se você tentou e algo
        diferente aconteceu.

### 7.3 Conversão kg ↔ g e mistura de lotes

- [ ] Já exercitado em **4.2**: o consumo de `1000 g` de Frango inteiro foi
      aceito como 1 kg (R$ 20,00), junto com `2,6 kg` do outro lote de origem.

### 7.4 Tempo de controle fora do limite

- [ ] Já exercitado em **4.3**: o controle de temperatura com valor 68 °C
      abaixo do mínimo 74 °C aparece com **Fora dos limites**.

### 7.5 Peso que deixa sobra

- [ ] Abrir **Produção → Novo lote**, criar o lote `LOTE-PILOTO-SOBRA` com a
      revisão aprovada atual (rev. 2), meta **Porções** = `24`, clicar em
      **Criar lote**, depois **Iniciar** e confirmar.
- [ ] Na seção **Registrar consumo**, lançar **Frango inteiro**, quantidade
      `2,6`, unidade `kg`, lote de origem `L1 — Frigorífico` → **Registrar
      consumo**.
- [ ] Clicar em **Fechar lote** e preencher:
  - [ ] **Peso real:** `3,3`; **Porções reais:** `22`; **Porções rejeitadas:**
        `0`; **Sobra:** `0,15`; **Destino da sobra:** `Venda no dia seguinte`;
        **Outros custos:** `128,00`
  - [ ] Clicar em **Fechar lote** e confirmar em **Fechar**.
- [ ] Conferir no **Resumo**:
  - [ ] **Sobra 0,15 kg**; **Destino da sobra:** Venda no dia seguinte;
        **Política de sobra:** Tudo em porções; **Valor da sobra R$ 8,18**
        (0,15 kg × R$ 180,00 ÷ 3,3 kg); **Custo total R$ 180,00** (R$ 52,00 do
        consumo + R$ 128,00 de outros custos); **Custo por porção R$ 8,18**;
        **Aderência 91,7%**; **Desvio (porções) -2**.

### 7.6 Correção de lote fechado (só Admin)

- [ ] Abrir o lote fechado `LOTE-PILOTO-01`.
  - [ ] Esperado: aparecem **Exportar CSV** e **nenhum botão "Corrigir
        lote"** (a correção é exclusiva do Admin). Se o botão aparecer ou
        permitir corrigir, anote como bloqueador.

### 7.7 Acesso cruzado entre restaurantes

- [ ] O Rodrigo deixa abaixo o link de uma ficha (ou lote) de outro
      restaurante (ex.: Lanchonete Beta). Abra o link e confira que o sistema
      **nega o acesso** (erro/404, sem exibir dados da outra empresa).
  - Link de outro restaurante: `____________________________`

**Anotações do passo 7:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## 8. Exportação

- [ ] Abrir a ficha **PROT-001** (rev. 2) e clicar em **Exportar CSV**.
  - Esperado: baixa um arquivo `.csv` com código/nome da ficha, número da
        revisão e data, além de rendimento, porção, custo total e custo por
        porção.
- [ ] Abrir o lote `LOTE-PILOTO-01` e clicar em **Exportar CSV**.
  - Esperado: baixa um arquivo `.csv` com lote, ficha, revisão, planejado,
        realizado, aderência, desvio, sobra, custo total, custo por porção,
        datas e consumos.
- [ ] Na ficha **PROT-001**, usar a impressão do navegador (Ctrl+P / Cmd+P) e
      conferir que a ficha aparece legível na pré-visualização.
- [ ] Conferir que os dois CSV abrem corretamente (Excel, Numbers ou Google
      Planilhas) com os valores do cenário.
  - Observação: o CSV é exportado em formato bruto (ponto decimal e aderência
    como fração): a ficha traz `Porcao;140;G` e a aderência do lote aparece como
    `0.9166666666666666` (= 91,7%). Os valores conferem com o cenário.

**Anotações do passo 8:**

| O que aconteceu | O que esperava |
|---|---|
| | |

---

## Resumo de anotações

| Passo | O que aconteceu | O que esperava | Gravidade (Bloqueador / Usabilidade / Sugestão) |
|---|---|---|---|
| | | | |
| | | | |
| | | | |
| | | | |
| | | | |

Ao terminar, envie este arquivo preenchido (ou as fotos/prints) para o
Rodrigo. Cada problema vira uma linha em `docs/piloto/achados.md`.
