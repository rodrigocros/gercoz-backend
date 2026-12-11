# Fornecedores e Históricos — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cadastro de fornecedores por restaurante, vínculo fornecedor↔ingrediente, lançamento de compras com entrada no estoque e dois históricos (preço e compras) com gráficos.

**Architecture:** Backend NestJS + Prisma/SQLite ganha `Supplier`, `Purchase` e `supplierId` no ingrediente/histórico, com módulo `suppliers` e endpoints de compra dentro de `ingredients`. Frontend Next.js ganha rota `/suppliers`, hooks React Query, formulários em modal e componentes Recharts. Isolamento por restaurante continua explícito em cada query.

**Tech Stack:** NestJS 11, Prisma 7 (SQLite/better-sqlite3), class-validator; Next 14 (App Router), React 18, React Query 5, react-hook-form + zod 4, Recharts 3, Base UI, Tailwind, Jest/Testing Library.

**Spec:** `gercoz-backend/docs/superpowers/specs/2026-12-11-fornecedores-e-historico-design.md`

## Global Constraints

- Toda query de domínio é escopada por `restaurantId`; acesso a registro de outro restaurante responde 404.
- Endpoints novos exigem `@Roles(UserRole.ADMIN)`, como `ingredients`.
- Nenhuma dependência de runtime nova (usar o que já está no `package.json`).
- Textos de interface em pt-BR; moeda `R$ 0,00`; datas `dd/MM/yyyy`.
- Obrigatórios do fornecedor: `name`, `contactName`, `address`, `city`, `state`, `country`. Não validar formato de telefone, e-mail, documento ou CEP.
- `country` é sempre `"Brasil"`, preenchido e desabilitado na UI.
- Trocar `unit` de ingrediente com compras é proibido (409).
- Excluir compra estorna estoque; se o estoque ficaria negativo, 409.
- Preço unitário é derivado de `totalValue / quantity`.
- Compra não altera `costPrice` do ingrediente.
- `Purchase.source` começa `MANUAL`; NF futura usará `INVOICE` + `externalRef`.

## Review Focus

- Troca de unidade depois de existir compra: deve ser recusada na API e o campo deve estar desabilitado na UI.
- Estorno que zeraria o estoque para negativo: deve ser recusado e não alterar nada.
- Compra com quantidade/valor zero ou negativo: deve ser recusada e não alterar o estoque.
- Fornecedor/ingrediente de outro restaurante: deve responder 404, nunca vazar dado.
- Período de histórico sem dados e fornecedor inativo/ausente: devem renderizar estado vazio, sem quebrar.

---

### Task 1: Schema Prisma e migração estrutural

**Files:**
- Modify: `gercoz-backend/prisma/schema.prisma`
- Modify: `gercoz-backend/src/common/prisma.service.ts:6-16`
- Create: `gercoz-backend/prisma/migrations/<gerada>_add_suppliers_and_purchases/migration.sql`

**Interfaces:**
- Produces: modelos `Supplier`, `Purchase`, enum `PurchaseSource`, campos `Ingredient.supplierId/supplier/legacySupplier`, `IngredientPriceHistory.supplierId`.
- Produces: `TENANT_MODELS` contendo `'Supplier'` e `'Purchase'`.

- [ ] **Step 1: Editar o schema**

Adicionar `PurchaseSource`, `Supplier`, `Purchase` conforme a spec. Em `Ingredient`, adicionar:

```prisma
  supplierId     String?
  supplier       Supplier? @relation(fields: [supplierId], references: [id])
  legacySupplier String?   @map("supplier")
```

Em `IngredientPriceHistory`, adicionar `supplierId String?` e `supplier Supplier? @relation(...)`.
Em `Restaurant`, adicionar `suppliers Supplier[]` e `purchases Purchase[]`.
Em `User`, adicionar `purchases Purchase[]`.

- [ ] **Step 2: Gerar e aplicar a migração estrutural**

Run: `cd gercoz-backend && npx prisma migrate dev --name add_suppliers_and_purchases && npx prisma generate`
Expected: migração aplicada, client regenerado sem erro.

- [ ] **Step 3: Isolar os novos modelos no tenant**

Adicionar `'Supplier', 'Purchase'` ao `Set` `TENANT_MODELS` em `src/common/prisma.service.ts`.

- [ ] **Step 4: Verificar o banco**

Run: `sqlite3 prisma/dev.db ".schema Supplier" | head -5 && sqlite3 prisma/dev.db "select name from pragma_table_info('Ingredient') where name in ('supplier','supplierId');"`
Expected: DDL de `Supplier` e as duas colunas listadas.

- [ ] **Step 5: Commit**

```bash
cd gercoz-backend && git add prisma src/common/prisma.service.ts
git commit -m "feat(db): add suppliers and purchases schema"
```

---

### Task 2: Migração dos fornecedores legados e seed

**Files:**
- Create: `gercoz-backend/prisma/migrate-suppliers.ts`
- Modify: `gercoz-backend/package.json` (script `db:migrate-suppliers`)
- Modify: `gercoz-backend/prisma/schema.prisma` (remover `legacySupplier`)
- Modify: `gercoz-backend/src/ingredients/dto/create-ingredient.dto.ts` (trocar `supplier` por `supplierId`)
- Modify: `gercoz-backend/src/ingredients/ingredients.service.ts` (remover o mapeamento temporário `supplier`→`legacySupplier`)
- Modify: `gercoz-backend/prisma/seed.ts`

**Interfaces:**
- Consumes: schema da Task 1.
- Produces: fornecedores legados criados e vinculados; seed cria fornecedores e compras de exemplo.

- [ ] **Step 1: Escrever o script idempotente**

`prisma/migrate-suppliers.ts` usa `PrismaClient` + `PrismaBetterSqlite3` como `seed.ts` e executa:

1. `ingredient.findMany({ where: { legacySupplier: { not: null } }, select: { id, restaurantId, legacySupplier } })`.
2. Para cada par distinto `(restaurantId, trim(legacySupplier))`, `supplier.upsert` pela chave composta `restaurantId_name`, criando `{ restaurantId, name, contactName: name, country: 'Brasil' }`.
3. `ingredient.update` de cada ingrediente com `supplierId`.
4. `ingredientPriceHistory.updateMany({ where: { ingredientId }, data: { supplierId } })`.
5. Loga `fornecedores criados/atualizados` e `ingredientes vinculados`.

- [ ] **Step 2: Rodar o script**

Run: `cd gercoz-backend && npx ts-node --compiler-options '{"module":"CommonJS"}' prisma/migrate-suppliers.ts`
Expected: log sem exceção.

- [ ] **Step 3: Conferir a migração dos dados**

Run: `sqlite3 prisma/dev.db "select count(*) from Ingredient where supplierId is null and legacySupplier is not null;"`
Expected: `0`.

- [ ] **Step 4: Remover a coluna legada e o mapeamento temporário**

Remover `legacySupplier` do `Ingredient` e rodar:
`npx prisma migrate dev --name drop_legacy_supplier_field && npx prisma generate`
Expected: migração aplicada; `pragma_table_info('Ingredient')` não lista mais `supplier`.

Em seguida, trocar `@IsOptional() @IsString() supplier?: string` por `@IsOptional() @IsString() supplierId?: string` em `CreateIngredientDto` e remover o destructuring `supplier`/`legacySupplier` de `IngredientsService.create`, voltando a `data: { ...dto, restaurantId }`. Sem isso o build quebra, porque a coluna deixou de existir.

- [ ] **Step 5: Atualizar o seed**

Em `seedRestaurantData`, criar um `Supplier` por nome distinto de `config.ingredients[].supplier` (`contactName`, `country`, `address`, `city`, `state` preenchidos com valores de exemplo) e usar `supplierId` ao criar ingredientes. Depois, criar compras de exemplo: para cada ingrediente, 6 compras em meses diferentes (`purchasedAt` recuando 1..6 meses), `quantity` entre 1 e 10, `unitPrice` variando, `totalValue = quantity * unitPrice`, `unit` = unidade do ingrediente, `source: 'MANUAL'`, `createdBy: adminId`. O seed **não** soma essas compras no estoque inicial.

- [ ] **Step 6: Recriar o banco de desenvolvimento**

Run: `npx prisma migrate reset --force`
Expected: migrations + seed sem erro; aviso: apaga dados locais de desenvolvimento.

- [ ] **Step 7: Conferir o seed**

Run: `sqlite3 prisma/dev.db "select (select count(*) from Supplier), (select count(*) from Purchase), (select count(*) from Ingredient where supplierId is null);"`
Expected: três números > 0, > 0 e `0`.

- [ ] **Step 8: Commit**

```bash
cd gercoz-backend && git add prisma package.json
git commit -m "feat(db): migrate legacy suppliers and seed purchases"
```

---

### Task 3: Módulo de fornecedores (service, DTOs, controller)

**Files:**
- Create: `gercoz-backend/src/suppliers/dto/create-supplier.dto.ts`
- Create: `gercoz-backend/src/suppliers/dto/update-supplier.dto.ts`
- Create: `gercoz-backend/src/suppliers/suppliers.service.ts`
- Create: `gercoz-backend/src/suppliers/suppliers.controller.ts`
- Create: `gercoz-backend/src/suppliers/suppliers.module.ts`
- Create: `gercoz-backend/src/suppliers/suppliers.service.spec.ts`
- Modify: `gercoz-backend/src/app.module.ts`

**Interfaces:**
- Produces: `SuppliersService.findAll(query: { isActive?: boolean; name?: string }, restaurantId: string)`, `findOne(id, restaurantId)`, `create(dto, restaurantId)`, `update(id, dto, restaurantId)`, `remove(id, restaurantId)`.
- Produces rotas: `GET/POST /suppliers`, `GET/PATCH/DELETE /suppliers/:id`.

- [ ] **Step 1: Escrever os testes do service**

`mockPrisma` com `supplier: { findMany, findFirst, create, update }`. Casos:

```ts
it('escopa findAll ao restaurante e filtra por nome/inativos');
it('cria fornecedor com restaurantId do chamador');
it('lança ConflictException ao duplicar nome (mock rejeita com { code: "P2002" })');
it('lança NotFoundException ao editar fornecedor de outro restaurante');
it('desativa em vez de excluir (isActive: false)');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- suppliers.service`
Expected: FAIL (módulo não existe).

- [ ] **Step 3: Implementar os DTOs**

`CreateSupplierDto` com `@IsString() @MinLength(1)` em `name`, `contactName`, `address`, `city`, `state`, `country`; `@IsOptional() @IsString()` em `phone`, `email`, `document`, `zipCode`, `addressNumber`, `complement`, `neighborhood`, `notes`; `@IsOptional()` em `isActive`. `UpdateSupplierDto extends PartialType(CreateSupplierDto)`.

- [ ] **Step 4: Implementar o service**

`findAll` filtra `restaurantId`, `isActive` e `name: { contains }`, ordena por `name`. `findOne` usa `findFirst({ where: { id, restaurantId } })` e 404. `create` usa `data: { ...dto, restaurantId }` e converte erro `P2002` em `ConflictException('Já existe um fornecedor com esse nome')`. `update`/`remove` verificam existência antes.

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- suppliers.service`
Expected: PASS.

- [ ] **Step 6: Controller e module**

Controller `@Controller('suppliers')`, `@UseGuards(RolesGuard)`, `@Roles(UserRole.ADMIN)`, recebendo `@CurrentUser() user: { restaurantId: string }` e `@Query()` como em `ingredients.controller.ts`. Registrar `SuppliersModule` em `AppModule`.

- [ ] **Step 7: Build**

Run: `npm run build`
Expected: sucesso.

- [ ] **Step 8: Commit**

```bash
git add src/suppliers src/app.module.ts
git commit -m "feat(suppliers): add supplier CRUD API"
```

---

### Task 4: Unidade travada com compras e histórico de preço com fornecedor

**Files:**
- Modify: `gercoz-backend/src/ingredients/ingredients.service.ts`
- Modify: `gercoz-backend/src/ingredients/ingredients.service.spec.ts`

**Interfaces:**
- Consumes: `Purchase` da Task 1; `supplierId` já no DTO pela Task 2.
- Produces: `update` lança `ConflictException` ao mudar `unit` com compras; histórico grava `supplierId`; `findAll/findOne` devolvem `supplier` e `purchaseCount`.
- Produces: `GET /ingredients/:id/price-history` no controller.

- [ ] **Step 1: Atualizar testes existentes e adicionar novos**

Ajustar as expectativas de `ingredientPriceHistory.create` para incluir `supplierId: existingIngredient.supplierId ?? null`. Adicionar `purchase: { count: jest.fn() }` ao `mockPrisma`. Novos casos:

```ts
it('recusa troca de unidade quando existem compras', async () => {
  mockPrisma.ingredient.findFirst.mockResolvedValue({ ...existingIngredient, unit: Unit.KG, supplierId: 'sup-1' });
  mockPrisma.purchase.count.mockResolvedValue(2);
  await expect(service.update('ing-1', { unit: Unit.UN }, 'user-1', 'rest-1')).rejects.toThrow(ConflictException);
  expect(mockPrisma.ingredient.update).not.toHaveBeenCalled();
});

it('permite troca de unidade sem compras');
it('grava supplierId no histórico ao mudar só o fornecedor, sem emitir evento de preço');
it('findOne inclui supplier e purchaseCount');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- ingredients.service`
Expected: FAIL nos casos novos.

- [ ] **Step 3: Implementar**

No início de `update`:

```ts
if (dto.unit && dto.unit !== existing.unit) {
  const purchases = await this.prisma.purchase.count({ where: { ingredientId: id, restaurantId } });
  if (purchases > 0) throw new ConflictException('Não é possível alterar a unidade de um ingrediente com compras');
}
```

`supplierChanged = 'supplierId' in dto && dto.supplierId !== existing.supplierId`.
Criar histórico quando `priceChanged || supplierChanged`, com `supplierId: 'supplierId' in dto ? dto.supplierId : existing.supplierId` e `price: dto.costPrice ?? existing.costPrice`. Emitir `ingredient.price_updated` só quando `priceChanged`.
`findAll`: `include: { supplier: true, _count: { select: { purchases: true } } }` e mapear `purchaseCount`. `findOne`: incluir `supplier` no `priceHistory` e mapear `purchaseCount`.

- [ ] **Step 4: Rodar os testes**

Run: `npm test -- ingredients.service`
Expected: PASS.

- [ ] **Step 5: Endpoint de histórico**

Adicionar `GET /ingredients/:id/price-history` no controller, chamando `findOne` e retornando `priceHistory`. Adicionar `@Get(':id/price-history')` **antes** de `@Get(':id')`.

- [ ] **Step 6: Commit**

```bash
git add src/ingredients
git commit -m "feat(ingredients): lock unit with purchases and record supplier in price history"
```

---

### Task 5: API de compras

**Files:**
- Create: `gercoz-backend/src/ingredients/dto/create-purchase.dto.ts`
- Modify: `gercoz-backend/src/ingredients/ingredients.service.ts`
- Modify: `gercoz-backend/src/ingredients/ingredients.controller.ts`
- Modify: `gercoz-backend/src/ingredients/ingredients.service.spec.ts`

**Interfaces:**
- Produces: `createPurchase(ingredientId, dto, userId, restaurantId)`, `findPurchases(ingredientId, restaurantId, range?: { from?: Date; to?: Date })`, `removePurchase(ingredientId, purchaseId, restaurantId)`.
- Produces rotas: `POST/GET /ingredients/:id/purchases`, `DELETE /ingredients/:id/purchases/:purchaseId`.

- [ ] **Step 1: Escrever os testes**

`mockPrisma` ganha `$transaction: jest.fn(async (cb) => cb(mockPrisma))` e `purchase: { create, findMany, findFirst, delete }`, `supplier: { findFirst }`.

```ts
it('cria compra com unitPrice = totalValue / quantity e incrementa o estoque');
it('recusa compra de fornecedor de outro restaurante (NotFoundException)');
it('recusa quantidade ou valor total <= 0 (BadRequestException) sem alterar estoque');
it('estorna estoque ao excluir compra');
it('recusa estorno que deixaria o estoque negativo (ConflictException) e não exclui');
it('findPurchases escopa por restaurante e ordena por purchasedAt desc');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- ingredients.service`
Expected: FAIL.

- [ ] **Step 3: Implementar o DTO**

`CreatePurchaseDto`: `@IsString() supplierId`, `@IsNumber() @Min(0.001) quantity`, `@IsNumber() @Min(0.01) totalValue`, `@IsOptional() @IsDateString() purchasedAt?`, `@IsOptional() @IsString() notes?`.

- [ ] **Step 4: Implementar o service**

`createPurchase` valida `quantity > 0`, `totalValue > 0` (400), busca ingrediente (404) e fornecedor do restaurante (404), calcula `unitPrice` e `purchasedAt`, e em `$transaction` cria a compra (`unit: ingredient.unit`, `source: 'MANUAL'`, `createdBy: userId`, `include: { supplier: true }`) e faz `ingredient.update({ data: { stock: { increment: quantity } } })`.
`findPurchases` filtra `ingredientId`, `restaurantId` e `purchasedAt` em `range`, inclui `supplier`, ordena desc.
`removePurchase` busca a compra (404), em `$transaction` lê o ingrediente e recusa (409) se `stock < purchase.quantity`; senão `purchase.delete` e `stock: { decrement: quantity }`.

- [ ] **Step 5: Rodar os testes**

Run: `npm test -- ingredients.service`
Expected: PASS.

- [ ] **Step 6: Rotas no controller**

`@Post(':id/purchases')`, `@Get(':id/purchases')` com `@Query() range`, `@Delete(':id/purchases/:purchaseId')`. Ficam antes de `@Get(':id')` para não colidir.

- [ ] **Step 7: Build e commit**

Run: `npm run build`
Expected: sucesso.

```bash
git add src/ingredients
git commit -m "feat(ingredients): add purchase endpoints"
```

---

### Task 6: Dataset de estados e cidades (IBGE)

**Files:**
- Create: `gercoz-frontend/scripts/generate-brazil-locations.mjs`
- Create: `gercoz-frontend/src/lib/brazil-locations.ts` (gerado)
- Create: `gercoz-frontend/src/lib/brazil-locations.test.ts`
- Modify: `gercoz-frontend/package.json` (script `generate:locations`)

**Interfaces:**
- Produces: `BRAZILIAN_STATES: { uf: string; name: string }[]`, `CITIES_BY_STATE: Record<string, string[]>`, `getCitiesByState(uf?: string): string[]`.

- [ ] **Step 1: Escrever o gerador**

O script baixa `https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome` e `https://servicodados.ibge.gov.br/api/v1/localidades/municipios?orderBy=nome`, agrupa municípios por `regiao-imediata.regiao-intermediaria.UF.sigla` e escreve `src/lib/brazil-locations.ts` com os três exports, começando por `/* eslint-disable */` e `// Gerado por scripts/generate-brazil-locations.mjs — não editar`, para o arquivo grande não quebrar o `next lint`.

- [ ] **Step 2: Gerar o arquivo**

Run: `cd gercoz-frontend && npm run generate:locations`
Expected: arquivo criado; 27 estados.

- [ ] **Step 3: Escrever o teste**

```ts
it('tem 27 UFs e São Paulo entre elas');
it('getCitiesByState("SP") inclui "São Paulo"');
it('getCitiesByState(undefined) retorna []');
```

- [ ] **Step 4: Rodar o teste**

Run: `npm test -- brazil-locations`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
cd gercoz-frontend && git add scripts src/lib/brazil-locations.ts src/lib/brazil-locations.test.ts package.json
git commit -m "feat(locations): add static IBGE states and cities dataset"
```

---

### Task 7: Hooks de fornecedores

**Files:**
- Create: `gercoz-frontend/src/hooks/use-suppliers.ts`
- Create: `gercoz-frontend/src/hooks/use-suppliers.test.tsx`

**Interfaces:**
- Produces: `Supplier` (id, name, contactName?, phone?, email?, document?, zipCode?, address?, addressNumber?, complement?, neighborhood?, city?, state?, country, notes?, isActive).
- Produces: `useSuppliers(params?)`, `useSupplier(id)`, `useCreateSupplier()`, `useUpdateSupplier()`, `useDeleteSupplier()`.
- Produces: `GET /suppliers`, `POST /suppliers`, `PATCH /suppliers/:id`, `DELETE /suppliers/:id`.

- [ ] **Step 1: Escrever o teste**

Espelhar `use-ingredients.test.tsx`: `api.get` recebe `/suppliers` com `{ params }`; `useCreateSupplier` faz `api.post('/suppliers', data)`; mutações invalidam `['suppliers']`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- use-suppliers`
Expected: FAIL.

- [ ] **Step 3: Implementar os hooks**

Seguir o padrão de `use-ingredients.ts`, com `queryKey: ['suppliers', params]` e `invalidateQueries({ queryKey: ['suppliers'] })`.

- [ ] **Step 4: Rodar o teste**

Run: `npm test -- use-suppliers`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-suppliers.ts src/hooks/use-suppliers.test.tsx
git commit -m "feat(suppliers): add supplier hooks"
```

---

### Task 8: Formulário de fornecedor

**Files:**
- Create: `gercoz-frontend/src/app/(admin)/suppliers/components/supplier-form.tsx`
- Create: `gercoz-frontend/src/app/(admin)/suppliers/components/supplier-form.test.tsx`

**Interfaces:**
- Consumes: `Supplier`, `useCreateSupplier`, `useUpdateSupplier`, `BRAZILIAN_STATES`, `getCitiesByState`.
- Produces: `export default function SupplierForm({ supplier, onSuccess }: { supplier?: Supplier | null; onSuccess: () => void })`.

- [ ] **Step 1: Escrever o teste**

Mockar os hooks de mutação. Casos:

```ts
it('mostra país Brasil preenchido e desabilitado');
it('bloqueia salvar sem nome/contato/endereço/estado/cidade e não chama a API');
it('no modo edição mostra estado e cidade do fornecedor');
it('cidade fica desabilitada até escolher um estado');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- supplier-form`
Expected: FAIL.

- [ ] **Step 3: Implementar o formulário**

`useForm` com zod (obrigatórios de `name`, `contactName`, `address`, `state`, `city`, `country`; demais opcionais; `isActive` boolean). Layout em grids de 2 colunas, igual a `ingredient-form.tsx`. `country` com `<input type="hidden" {...register('country')} />` **mais** `<Input id="country" disabled value="Brasil" />` — o hidden é necessário porque o react-hook-form omite do submit inputs `disabled`; `defaultValues.country = 'Brasil'`. Estado com `Select` de `BRAZILIAN_STATES`; ao mudar, `setValue('city', '')`. Cidade com `Select` de `getCitiesByState(watch('state'))`, `disabled` sem estado. Botão Salvar chama create/update e `onSuccess`.

- [ ] **Step 4: Rodar o teste**

Run: `npm test -- supplier-form`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(admin)/suppliers"
git commit -m "feat(suppliers): add supplier form"
```

---

### Task 9: Página `/suppliers` e card em `/modulos`

**Files:**
- Create: `gercoz-frontend/src/app/(admin)/suppliers/page.tsx`
- Create: `gercoz-frontend/src/app/(admin)/suppliers/page.test.tsx`
- Modify: `gercoz-frontend/src/app/modulos/page.tsx:19-27`
- Modify: `gercoz-frontend/src/app/modulos/page.test.tsx`

**Interfaces:**
- Consumes: `useSuppliers`, `useDeleteSupplier`, `SupplierForm`.

- [ ] **Step 1: Escrever o teste da página**

Mockar `useSuppliers`/`useDeleteSupplier`; verificar que renderiza Nome, Contato, Telefone, Cidade/UF, status e ações; que "Novo Fornecedor" abre o modal; que "Desativar" chama a mutação.

- [ ] **Step 2: Escrever o teste do card**

Adicionar ao `modulos/page.test.tsx`: `expect(screen.getByText('Fornecedor')).toBeInTheDocument()` para ADMIN e `queryByText('Fornecedor')` ausente para CASHIER.

- [ ] **Step 3: Rodar e ver falhar**

Run: `npm test -- suppliers/page modulos/page`
Expected: FAIL.

- [ ] **Step 4: Implementar a página**

Espelhar `(admin)/ingredients/page.tsx`: busca por nome, tabela, botão Novo Fornecedor, `Dialog` com `SupplierForm`, ações Editar e Desativar. Cidade/UF exibidos como `${city ?? '—'}/${state ?? '—'}`.

- [ ] **Step 5: Adicionar o card**

Em `MODULE_CONFIG.ADMIN`: `{ title: 'Fornecedor', subtitle: 'Cadastro', icon: '🏭', href: '/suppliers' }`.

- [ ] **Step 6: Rodar os testes**

Run: `npm test -- suppliers/page modulos/page`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add "src/app/(admin)/suppliers" src/app/modulos
git commit -m "feat(suppliers): add suppliers page and module card"
```

---

### Task 10: Formulário de ingrediente com fornecedor em select

**Files:**
- Modify: `gercoz-frontend/src/hooks/use-ingredients.ts:4-14`
- Modify: `gercoz-frontend/src/app/(admin)/ingredients/components/ingredient-form.tsx`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/ingredient-form.test.tsx`

**Interfaces:**
- Consumes: `useSuppliers()` (lista completa; o formulário filtra ativos + o já vinculado).
- Produces: `Ingredient` com `supplierId?: string`, `supplier?: { id: string; name: string } | null`, `purchaseCount?: number`.
- Produces: `useIngredientPriceHistory(id)` em `use-ingredients.ts` (query em `GET /ingredients/:id/price-history`).

- [ ] **Step 1: Escrever o teste**

Mockar `useSuppliers` e as mutações. Casos:

```ts
it('renderiza link "Cadastrar fornecedor" apontando para /suppliers');
it('mostra no select os fornecedores ativos');
it('mostra o fornecedor já vinculado mesmo que inativo');
it('desabilita a unidade quando purchaseCount > 0');
it('envia supplierId ao salvar');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- ingredient-form`
Expected: FAIL.

- [ ] **Step 3: Implementar**

Trocar `supplier` por `supplierId` no schema (`z.string().optional()`), nos `defaultValues` e no submit. Substituir o `Input` por `Select` alimentado por `useSuppliers()` filtrado para `s.isActive || s.id === ingredient?.supplierId`, com item "Sem fornecedor" (`value: ''`). Label com `htmlFor="supplier"` e, ao lado, `<Link href="/suppliers" aria-label="Cadastrar fornecedor">+</Link>`. Unidade com `id="unit"`, `disabled={!!ingredient?.purchaseCount}` e texto auxiliar "Não é possível alterar a unidade após registrar compras".

- [ ] **Step 4: Rodar o teste**

Run: `npm test -- ingredient-form`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/use-ingredients.ts "src/app/(admin)/ingredients"
git commit -m "feat(ingredients): select supplier and lock unit in form"
```

---

### Task 11: Registrar Compra (hooks, formulário e modal)

**Files:**
- Create: `gercoz-frontend/src/hooks/use-purchases.ts`
- Create: `gercoz-frontend/src/hooks/use-purchases.test.tsx`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/purchase-form.tsx`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/purchase-form.test.tsx`
- Modify: `gercoz-frontend/src/app/(admin)/ingredients/page.tsx`

**Interfaces:**
- Produces: `Purchase` (id, ingredientId, supplierId, supplier?, quantity, unit, unitPrice, totalValue, purchasedAt, source, invoiceNumber?, notes?, createdAt).
- Produces: `useIngredientPurchases(ingredientId, params?)`, `useCreatePurchase(ingredientId)`, `useDeletePurchase(ingredientId)`.
- Produces: `export default function PurchaseForm({ ingredient, onSuccess }: { ingredient: Ingredient; onSuccess: () => void })`.

- [ ] **Step 1: Escrever os testes**

Hooks: GET `/ingredients/:id/purchases`; POST com números; invalidação de `['purchases']` e `['ingredients']`.
Formulário: mostra preço unitário calculado (ex.: 10 un por R$ 25 → `R$ 2,50`); bloqueia quantidade/valor <= 0; envia `supplierId`, `quantity`, `totalValue`, `purchasedAt` e `notes`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- use-purchases purchase-form`
Expected: FAIL.

- [ ] **Step 3: Implementar os hooks**

Chaves `['purchases', ingredientId, params]`; mutações invalidam `['purchases']` e `['ingredients']`.

- [ ] **Step 4: Implementar o formulário**

Campos: Quantidade (number), Valor total (number), Fornecedor (`Select` de `useSuppliers({})` — todos, com " (inativo)" no nome quando `!isActive`; default `ingredient.supplierId`), Data (`type="date"`, default hoje) e Observação. Exibir unitário calculado a partir de `watch`. `zod`: `quantity` e `totalValue` `z.coerce.number().positive()`, `supplierId` `min(1)`. No submit, converter a data (`yyyy-MM-dd`) para `new Date(\`${date}T12:00:00\`).toISOString()` — meio-dia local evita o dia anterior por fuso ao gravar em UTC.

- [ ] **Step 5: Ligar no `page.tsx`**

Novo estado `purchaseFor`, botão "Registrar Compra" na linha, `Dialog` com `PurchaseForm`, `onSuccess` fecha e o modal invalida as queries.

- [ ] **Step 6: Rodar os testes**

Run: `npm test -- use-purchases purchase-form`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/hooks/use-purchases.ts src/hooks/use-purchases.test.tsx "src/app/(admin)/ingredients"
git commit -m "feat(ingredients): add purchase registration"
```

---

### Task 12: Histórico de Preço com fornecedor e período

**Files:**
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/price-history-utils.ts`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/price-history-utils.test.ts`
- Modify: `gercoz-frontend/src/app/(admin)/ingredients/components/price-history-chart.tsx`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/price-history-chart.test.tsx`
- Modify: `gercoz-frontend/src/app/(admin)/ingredients/page.tsx`

**Interfaces:**
- Produces: `filterPriceHistory(history, year?: number, month?: number)` e `pivotBySupplier(history): { label: string; ts: number; [supplier: string]: number | string }[]`.
- Produces: `PriceHistoryChart({ history, ingredientName })` com `history: { price: number; changedAt: string; supplier?: { name: string } | null }[]`.

- [ ] **Step 1: Escrever os testes dos utilitários**

```ts
it('filtra por ano e mês');
it('agrupa em uma série por fornecedor, usando "Sem fornecedor" quando ausente');
it('ignora pontos fora do período');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- price-history-utils`
Expected: FAIL.

- [ ] **Step 3: Implementar os utilitários**

`filterPriceHistory` compara `getFullYear`/`getMonth` (mês 0-based na entrada, exposto 1-based na UI). `pivotBySupplier` monta linhas `{ label: 'dd/MM/yy', ts, [supplierName]: price }` ordenadas por `ts`. Paleta fixa de cores exportada junto.

- [ ] **Step 4: Reescrever o gráfico**

Filtros de ano e mês (`Select`, opção "Todos") acima do gráfico. `LineChart` com um `<Line>` por nome de fornecedor e `<Legend />`; tooltip mostra `R$`. Abaixo, tabela compacta (data, preço, fornecedor). Sem dados: `<p>Sem histórico de preço no período.</p>`.

- [ ] **Step 5: Testar o gráfico**

Renderizar com dois fornecedores e conferir os nomes na legenda; renderizar vazio e conferir o estado vazio.

- [ ] **Step 6: Rodar os testes**

Run: `npm test -- price-history`
Expected: PASS.

- [ ] **Step 7: Buscar o histórico por id na página**

No `page.tsx`, ao abrir "Histórico de Preço", usar `useIngredientPriceHistory(historyFor.id)` (aguardar `isLoading`) em vez de `historyFor.priceHistory`.

- [ ] **Step 8: Commit**

```bash
git add "src/app/(admin)/ingredients"
git commit -m "feat(ingredients): price history by supplier and period"
```

---

### Task 13: Histórico de Compras

**Files:**
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/purchase-history-utils.ts`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/purchase-history-utils.test.ts`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/purchase-history.tsx`
- Create: `gercoz-frontend/src/app/(admin)/ingredients/components/purchase-history.test.tsx`
- Modify: `gercoz-frontend/src/app/(admin)/ingredients/page.tsx`

**Interfaces:**
- Produces: `filterPurchases(purchases, year?, month?)`, `monthlySpend(purchases): { label: string; total: number }[]`, `spendBySupplier(purchases): { name: string; total: number }[]`, `unitPriceBySupplier(purchases): { label: string; ts: number; [supplier: string]: number | string }[]`, `purchaseSummary(purchases): { total: number; count: number; average: number }`.
- Produces: `PurchaseHistory({ purchases, unit, onDelete })`.

- [ ] **Step 1: Escrever os testes dos utilitários**

```ts
it('soma gasto por mês/ano');
it('agrupa gasto por fornecedor');
it('resume total, quantidade e ticket médio');
it('filtra por período');
it('gera uma série de preço unitário por fornecedor');
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm test -- purchase-history-utils`
Expected: FAIL.

- [ ] **Step 3: Implementar os utilitários**

Agrupar por `purchasedAt` usando `format` de `date-fns` (`MM/yyyy` para meses, `dd/MM/yy` para pontos). Ignorar lista vazia sem divisão por zero no ticket médio.

- [ ] **Step 4: Implementar o componente**

Filtro de ano/mês. Cartões de total gasto, nº de compras e ticket médio. `BarChart` gasto por mês; `BarChart` gasto por fornecedor; `LineChart` preço unitário por fornecedor (uma linha por fornecedor). Tabela com data, fornecedor, quantidade + unidade, unitário, total, observação e botão "Estornar" que chama `onDelete(purchase.id)`.

- [ ] **Step 5: Testar o componente**

Renderizar com 2 compras: confere totais, fornecedores e botão de estorno chamando `onDelete` com o id. Lista vazia: estado vazio.

- [ ] **Step 6: Ligar na página**

Estado `purchaseHistoryFor`, botão "Histórico de Compras", hook `useIngredientPurchases(id)`, `useDeletePurchase` passado ao `onDelete`.

- [ ] **Step 7: Rodar os testes**

Run: `npm test -- purchase-history`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add "src/app/(admin)/ingredients"
git commit -m "feat(ingredients): purchase history charts"
```

---

### Task 14: Verificação final

**Files:** nenhum.

- [ ] **Step 1: Backend**

Run: `cd gercoz-backend && npm test && npm run build && npm run lint`
Expected: tudo verde.

- [ ] **Step 2: Frontend**

Run: `cd gercoz-frontend && npm test && npm run build && npm run lint`
Expected: tudo verde.

- [ ] **Step 3: Fluxo manual**

Subir backend (`npm run start:dev`) e frontend (`npm run dev`), entrar como ADMIN e percorrer:

1. `/modulos` → Fornecedor → criar fornecedor completo.
2. Editar ingrediente → escolher fornecedor → salvar.
3. Registrar Compra → estoque sobe; compra aparece no histórico.
4. Histórico de Preço → pontos com fornecedor e filtro de período.
5. Histórico de Compras → gasto por mês, por fornecedor, preço pago e estorno.
6. Desativar fornecedor → some do select, permanece nos históricos.

- [ ] **Step 4: Commit final (se houver ajuste)**

```bash
git add -A && git commit -m "chore: final adjustments for suppliers and purchase histories"
```
