# Fase 4 — Desvio AF-R14 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o ciclo AF-R14 de desvio ponta a ponta — abrir, conter, tratar (e re-tratar), verificar eficácia, encerrar e reabrir — com histórico de eventos, lista filtrável e vínculo opcional ao lote.

**Architecture:** Backend NestJS + Prisma ganha um módulo `deviations` autocontido (schema, código, DTOs, serviço, controlador, testes) e o detalhe do lote passa a embutir os desvios para ADMIN/CHEF. Frontend Next.js ganha a rota `/desvios` (lista + abertura) e `/desvios/[id]` (detalhe + ações), com tipos em `src/types/deviation.ts`, regras puras em `src/lib/deviation.ts`, hooks em `src/hooks/use-deviations.ts` e componentes da rota em `src/app/(admin)/desvios/`. A bancada do lote exibe a seção “Desvios do lote” e o `/modulos` ganha o card.

**Tech Stack:** NestJS 11, Prisma 7 + Postgres, class-validator, Jest; Next.js App Router, React, TypeScript, TanStack Query, Tailwind/shadcn, Jest + Testing Library.

**Spec:** `gercoz-backend/docs/superpowers/specs/2026-12-14-fase-4-desvio-design.md` (autoridade derivada de `2026-12-11-ficha-tecnica-rendimento-lote-desvio-design.md`).

## Global Constraints

- Rotas `/deviations*` são exclusivas de `ADMIN` e `CHEF`; `COOK` e `CASHIER` recebem 403.
- Máquina de estados estrita: qualquer combinação fora da tabela da spec responde 409 com mensagem em pt-BR.
- Toda mutação de desvio exige `version`; divergência → 409 `Desvio alterado por outro usuário`; sucesso incrementa `version`.
- Código do desvio é gerado no servidor como `DV-<ano>-<sequência>`, por restaurante, reiniciando a cada ano; o cliente nunca envia código.
- Texto é aparado; obrigatório vazio → 400 com mensagem por campo; `impactedQuantity` sem `impactedUnit` → 400.
- Encerrar exige `verificationPassed = true` **e** `verifiedAt` posterior ao último `reopenedAt`; reabrir preserva os campos de verificação e grava `reopenedAt`.
- Reabrir exige `newDueAt` futuro e `notes`; `treat` é aceito em `CONTAINED` e em `IN_TREATMENT` (re-tratativa, evento `IN_TREATMENT → IN_TREATMENT`).
- Prazo efetivo é `newDueAt ?? dueAt` na lista, no detalhe e no selo `Atrasado`; prazo vencido não bloqueia nada.
- Vínculo com lote é opcional e imutável depois da criação; detalhe do lote embute `deviations` só para ADMIN/CHEF.
- Sem PATCH genérico, sem exclusão, sem CSV de desvio, sem upload de evidência, sem abertura automática.
- Frontend: erros sempre via `extractApiError`; 409 mantém diálogo aberto e chama `refetch`; toque ≥ 44 px (`h-11`); `inputMode="decimal"` no numérico; nada depende de hover; nenhuma dependência de runtime nova (`package.json`/lock intocados).
- Testes com `(admin)` no caminho usam `--runTestsByPath`; os demais usam `npx jest <arquivo>`.
- Gates ao fim de cada task: backend `npm test` (baseline 33 suítes / 345 testes) e `npm run build`; frontend `npm test` (baseline 54 suítes / 320 testes) e `npm run build`.

## Review Focus

1. **Verificação aprovada antes da reabertura não pode encerrar.** Um desvio reaberto guarda `verificationPassed = true` do ciclo anterior; `/close` precisa comparar `verifiedAt > reopenedAt`. Teste na Task 5 (backend) e aviso na Task 10 (frontend).
2. **Código duplicado sob concorrência.** Dois `POST /deviations` no mesmo instante podem calcular o mesmo código; o retry precisa acontecer fora da transação (Postgres aborta a transação no P2002). Teste na Task 2 e na Task 3.
3. **409 por versão obsoleta.** A mensagem do backend precisa aparecer no diálogo, o detalhe recarregar e os valores digitados sobreviverem. Testes nas Tasks 4, 5 e 10.
4. **COOK não vê desvio no lote.** O detalhe do lote é legível por COOK; o array `deviations` precisa sumir por completo (não vir vazio) e a seção não pode renderizar. Testes nas Tasks 6 e 11.
5. **Prazo efetivo após reabrir.** Depois de reabrir com `newDueAt` futuro, a lista e o detalhe não podem continuar marcando `Atrasado` pelo prazo original. Testes nas Tasks 7, 9 e 10.

---

## File Structure

**Backend (`gercoz-backend`):**

- `prisma/schema.prisma` — enums `DeviationStatus`/`Severity`, modelos `Deviation`/`DeviationEvent`, relações inversas.
- `prisma/migrations/<timestamp>_deviations/` — migração gerada.
- `src/deviations/deviations.code.ts` — geração pura do código.
- `src/deviations/deviations.types.ts` — resumo, detalhe e evento.
- `src/deviations/deviations.service.ts` — regras e transações.
- `src/deviations/deviations.controller.ts` — rotas e papéis.
- `src/deviations/deviations.module.ts`
- `src/deviations/dto/create-deviation.dto.ts`
- `src/deviations/dto/list-deviations.dto.ts`
- `src/deviations/dto/deviation-transition.dto.ts`
- `src/deviations/dto/verify-deviation.dto.ts`
- `src/deviations/dto/close-deviation.dto.ts`
- `src/deviations/*.spec.ts`
- `src/app.module.ts` — registra o módulo.
- `src/production/production.types.ts`, `production.service.ts`, `production.controller.ts` — embutem desvios no lote.

**Frontend (`gercoz-frontend`):**

- `src/types/deviation.ts` — tipos e payloads.
- `src/lib/deviation.ts` + `src/lib/deviation.test.ts` — rótulos, ações, prazo efetivo, validações e payloads.
- `src/hooks/use-deviations.ts` + `src/hooks/use-deviations.test.tsx` — consultas e mutações.
- `src/app/(admin)/desvios/page.tsx` — lista, filtros e abertura.
- `src/app/(admin)/desvios/components/open-deviation-dialog.tsx` — formulário de abertura.
- `src/app/(admin)/desvios/[id]/page.tsx` — detalhe e ações.
- `src/app/(admin)/desvios/[id]/components/deviation-dialogs.tsx` — diálogos de conter, tratar, verificar, encerrar e reabrir.
- Testes ao lado de cada arquivo.
- `src/app/(admin)/producao/[id]/components/deviations-section.tsx` + teste.
- `src/app/(admin)/producao/[id]/page.tsx`, `src/app/modulos/page.tsx` — integração.

---

## Before you start

- Backend: `git worktree add .worktrees/fase-4-desvio -b feat/fase-4-desvio main` e trabalhe lá. Frontend: `git worktree add .worktrees/fase-4-desvio-frontend -b feat/fase-4-desvio-frontend main`. As tasks 1–6 são no backend; 7–11, no frontend.
- Backend: banco de dev no ar (`npm run db:up`) e baseline verde (`npm test`).
- Frontend: baseline verde (`npm test`). Só rode `npm test` na `main` depois de remover worktrees aninhados (Jest varre `.worktrees/`).

---

### Task 1: Schema Prisma, enums e migração

**Files:**
- Modify: `prisma/schema.prisma`
- Create (gerado): `prisma/migrations/<timestamp>_deviations/`

**Interfaces:**
- Produces: enums `DeviationStatus` (`OPEN`, `CONTAINED`, `IN_TREATMENT`, `IN_VERIFICATION`, `CLOSED`) e `Severity` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`); modelos `Deviation` e `DeviationEvent`; relações `Restaurant.deviations`, `ProductionOrder.deviations`, `User.deviationEvents`.

- [ ] **Step 1: Adicionar enums e modelos ao schema**

Anexe ao final de `prisma/schema.prisma` (enums junto dos demais enums, modelos junto dos demais modelos):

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
  at          DateTime         @default(now()) @db.Timestamptz(3)
  notes       String?

  deviation Deviation @relation(fields: [deviationId], references: [id], onDelete: Cascade)
  user      User      @relation(fields: [userId], references: [id])

  @@index([deviationId, at])
}
```

Adicione as relações inversas:

- `Restaurant` (junto de `productionOrders`): `deviations Deviation[]`
- `ProductionOrder` (junto de `controls`): `deviations Deviation[]`
- `User` (junto de `purchases`): `deviationEvents DeviationEvent[]`

- [ ] **Step 2: Validar e migrar**

```bash
npx prisma format
npx prisma validate
npm run db:up
npx prisma migrate dev --name deviations
npx prisma generate
```

Expected: `validate` OK; migração criada e aplicada; client regenerado.

- [ ] **Step 3: Confirmar que o projeto ainda compila**

Run: `npm run build`
Expected: compila sem erros (nenhum código novo ainda).

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(deviations): schema e migração de desvios"
```

---

### Task 2: Geração do código do desvio

**Files:**
- Create: `src/deviations/deviations.code.ts`
- Test: `src/deviations/deviations.code.spec.ts`

**Interfaces:**
- Produces: `buildDeviationCode(year: number, existingCodes: string[]): string`.

- [ ] **Step 1: Escrever os testes que falham**

`src/deviations/deviations.code.spec.ts`:

```ts
import { buildDeviationCode } from './deviations.code';

describe('buildDeviationCode', () => {
  it('começa em 0001 quando não há código no ano', () => {
    expect(buildDeviationCode(2026, [])).toBe('DV-2026-0001');
  });

  it('incrementa o maior código do ano, ignorando lacunas', () => {
    expect(
      buildDeviationCode(2026, ['DV-2026-0007', 'DV-2026-0002', 'DV-2026-0005']),
    ).toBe('DV-2026-0008');
  });

  it('reinicia no ano seguinte', () => {
    expect(buildDeviationCode(2027, ['DV-2026-0012'])).toBe('DV-2027-0001');
  });

  it('ignora códigos malformados e de outro prefixo', () => {
    expect(
      buildDeviationCode(2026, ['LOTE-1', 'DV-2026-XYZ', 'DV-26-0009', 'DV-2026-0003']),
    ).toBe('DV-2026-0004');
  });

  it('passa de 9999 sem truncar a sequência', () => {
    expect(buildDeviationCode(2026, ['DV-2026-9999'])).toBe('DV-2026-10000');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/deviations/deviations.code.spec.ts`
Expected: FAIL — `Cannot find module './deviations.code'`.

- [ ] **Step 3: Implementar**

`src/deviations/deviations.code.ts`:

```ts
const CODE_PATTERN = /^DV-(\d{4})-(\d+)$/;

export const buildDeviationCode = (
  year: number,
  existingCodes: string[],
): string => {
  const prefix = `DV-${year}-`;
  const max = existingCodes.reduce((highest, code) => {
    const match = CODE_PATTERN.exec(code);
    if (!match || Number(match[1]) !== year) return highest;
    return Math.max(highest, Number(match[2]));
  }, 0);
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
};
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx jest src/deviations/deviations.code.spec.ts`
Expected: PASS (5 testes).

- [ ] **Step 5: Commit**

```bash
git add src/deviations/deviations.code.ts src/deviations/deviations.code.spec.ts
git commit -m "feat(deviations): geração do código DV-ano-sequência"
```

---

### Task 3: Módulo de desvios — criar, listar e detalhar

**Files:**
- Create: `src/deviations/deviations.types.ts`
- Create: `src/deviations/dto/create-deviation.dto.ts`
- Create: `src/deviations/dto/list-deviations.dto.ts`
- Create: `src/deviations/deviations.service.ts`
- Create: `src/deviations/deviations.controller.ts`
- Create: `src/deviations/deviations.module.ts`
- Create: `src/deviations/deviations.service.spec.ts`
- Create: `src/deviations/deviations.controller.spec.ts`
- Modify: `src/app.module.ts`

**Interfaces:**
- Consumes: `buildDeviationCode` (Task 2), `PrismaService`, `Prisma` types, `Deviation`, `DeviationEvent`, `DeviationStatus`, `Severity`, `ProductionStatus` do client.
- Produces:
  - `DeviationsService.list(query: ListDeviationsQuery, restaurantId: string): Promise<DeviationSummary[]>`
  - `DeviationsService.create(dto: CreateDeviationDto, userId: string, restaurantId: string): Promise<DeviationDetail>`
  - `DeviationsService.findOne(id: string, restaurantId: string): Promise<DeviationDetail>`
  - `DeviationsService.transition(...)` (Task 4), `verify(...)`/`close(...)` (Task 5)
  - Tipos `DeviationSummary`, `DeviationDetail`, `DeviationEventDetail`
  - Constante interna `DEVIATION_INCLUDE` com `order` e `events` (usada também nas Tasks 4–6).

- [ ] **Step 1: Criar os tipos**

`src/deviations/deviations.types.ts`:

```ts
import type {
  DeviationStatus,
  ProductionStatus,
  Severity,
} from '@prisma/client';

export interface DeviationEventDetail {
  id: string;
  fromStatus: DeviationStatus | null;
  toStatus: DeviationStatus;
  userId: string;
  userName: string;
  at: Date;
  notes: string | null;
}

export interface DeviationSummary {
  id: string;
  code: string;
  status: DeviationStatus;
  severity: Severity;
  requirement: string;
  responsible: string | null;
  dueAt: Date | null;
  newDueAt: Date | null;
  openedAt: Date;
  order: { id: string; code: string } | null;
}

export interface DeviationDetail extends Omit<DeviationSummary, 'order'> {
  orderId: string | null;
  order: { id: string; code: string; status: ProductionStatus } | null;
  originStep: string | null;
  impactedQuantity: number | null;
  impactedUnit: string | null;
  description: string;
  containment: string | null;
  cause: string | null;
  correctiveAction: string | null;
  disposition: string | null;
  verificationMethod: string | null;
  verificationResult: string | null;
  verificationPassed: boolean | null;
  evidence: string | null;
  verifiedBy: string | null;
  verifiedAt: Date | null;
  closedAt: Date | null;
  reopenedAt: Date | null;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  events: DeviationEventDetail[];
}
```

- [ ] **Step 2: Criar os DTOs**

`src/deviations/dto/create-deviation.dto.ts` — campos e mensagens exatas:

```ts
import {
  IsDateString, IsEnum, IsNumber, IsOptional, IsString, MinLength,
} from 'class-validator';
import { Severity } from '@prisma/client';
import { ToNumber } from '../../common/to-number.transform';

export class CreateDeviationDto {
  @IsOptional() @IsString() orderId?: string;
  @IsOptional() @IsString() originStep?: string;
  @IsString({ message: 'Informe o requisito' })
  @MinLength(1, { message: 'Informe o requisito' })
  requirement: string;
  @IsEnum(Severity, { message: 'Gravidade inválida' })
  severity: Severity;
  @IsOptional() @ToNumber() @IsNumber({}, { message: 'Quantidade impactada inválida' })
  impactedQuantity?: number;
  @IsOptional() @IsString() impactedUnit?: string;
  @IsString({ message: 'Informe a descrição' })
  @MinLength(1, { message: 'Informe a descrição' })
  description: string;
  @IsString({ message: 'Informe o responsável' })
  @MinLength(1, { message: 'Informe o responsável' })
  responsible: string;
  @IsDateString({}, { message: 'Informe o prazo' })
  dueAt: string;
}
```

`src/deviations/dto/list-deviations.dto.ts`:

```ts
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { DeviationStatus, Severity } from '@prisma/client';

export class ListDeviationsQuery {
  @IsOptional() @IsEnum(DeviationStatus, { message: 'Estado inválido' })
  status?: DeviationStatus;
  @IsOptional() @IsEnum(Severity, { message: 'Gravidade inválida' })
  severity?: Severity;
  @IsOptional() @IsString() orderId?: string;
}
```

- [ ] **Step 3: Escrever os testes do serviço que falham**

`src/deviations/deviations.service.spec.ts` — setup:

```ts
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma.service';
import { DeviationsService } from './deviations.service';

const baseDeviation = {
  id: 'dev-1',
  restaurantId: 'rest-1',
  orderId: null,
  code: 'DV-2026-0001',
  openedAt: new Date('2026-12-14T10:00:00Z'),
  originStep: null,
  requirement: 'Temperatura da câmara',
  severity: 'HIGH',
  impactedQuantity: null,
  impactedUnit: null,
  description: 'Câmara acima de 8 °C',
  containment: null,
  cause: null,
  correctiveAction: null,
  disposition: null,
  responsible: 'Ana',
  dueAt: new Date('2026-12-20T18:00:00Z'),
  status: 'OPEN',
  verificationMethod: null,
  verificationResult: null,
  verificationPassed: null,
  evidence: null,
  verifiedBy: null,
  verifiedAt: null,
  closedAt: null,
  reopenedAt: null,
  newDueAt: null,
  version: 1,
  createdBy: 'user-1',
  createdAt: new Date('2026-12-14T10:00:00Z'),
  updatedAt: new Date('2026-12-14T10:00:00Z'),
  order: null,
  events: [],
};

const mockPrisma = {
  deviation: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
  },
  deviationEvent: { create: jest.fn() },
  productionOrder: { findFirst: jest.fn() },
  $transaction: jest.fn((callback) => callback(mockPrisma)),
};

const createDto = {
  requirement: 'Temperatura da câmara',
  severity: 'HIGH' as const,
  description: 'Câmara acima de 8 °C',
  responsible: 'Ana',
  dueAt: '2026-12-20T18:00:00.000Z',
};

describe('DeviationsService — criação e leitura', () => {
  let service: DeviationsService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        DeviationsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get(DeviationsService);
    mockPrisma.$transaction.mockImplementation((callback) =>
      callback(mockPrisma),
    );
  });

  it('cria desvio sem lote com evento null → OPEN', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([]);
    mockPrisma.deviation.create.mockResolvedValue({ id: 'dev-1' });
    mockPrisma.deviation.findFirst.mockResolvedValue(baseDeviation);

    const result = await service.create(createDto, 'user-1', 'rest-1');

    expect(mockPrisma.deviation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          code: 'DV-2026-0001',
          status: 'OPEN',
          createdBy: 'user-1',
          restaurantId: 'rest-1',
          orderId: null,
        }),
      }),
    );
    expect(mockPrisma.deviation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ restaurantId: 'rest-1' }),
      }),
    );
    expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
      data: {
        deviationId: 'dev-1',
        fromStatus: null,
        toStatus: 'OPEN',
        userId: 'user-1',
      },
    });
    expect(result.id).toBe('dev-1');
    expect(result.events).toEqual([]);
  });

  it('recusa quantidade impactada sem unidade', async () => {
    await expect(
      service.create(
        { ...createDto, impactedQuantity: 2.5 },
        'user-1',
        'rest-1',
      ),
    ).rejects.toThrow(new BadRequestException('Informe a unidade da quantidade impactada'));
    expect(mockPrisma.deviation.create).not.toHaveBeenCalled();
  });

  it('recusa lote de outro restaurante', async () => {
    mockPrisma.productionOrder.findFirst.mockResolvedValue(null);
    await expect(
      service.create({ ...createDto, orderId: 'order-x' }, 'user-1', 'rest-1'),
    ).rejects.toThrow(new NotFoundException('Lote não encontrado'));
  });

  it('tenta outro código quando o create colide (P2002)', async () => {
    mockPrisma.deviation.findMany
      .mockResolvedValueOnce([{ code: 'DV-2026-0001' }])
      .mockResolvedValueOnce([{ code: 'DV-2026-0002' }]);
    mockPrisma.deviation.create
      .mockRejectedValueOnce({ code: 'P2002' })
      .mockResolvedValueOnce({ id: 'dev-2' });
    mockPrisma.deviation.findFirst.mockResolvedValue({
      ...baseDeviation,
      id: 'dev-2',
      code: 'DV-2026-0002',
    });

    await service.create(createDto, 'user-1', 'rest-1');

    expect(mockPrisma.deviation.create).toHaveBeenCalledTimes(2);
    expect(mockPrisma.deviation.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ code: 'DV-2026-0002' }),
      }),
    );
  });

  it('lista filtrando por estado, gravidade e lote', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([
      { ...baseDeviation, events: undefined },
    ]);

    await service.list(
      { status: 'OPEN', severity: 'HIGH', orderId: 'order-1' },
      'rest-1',
    );

    expect(mockPrisma.deviation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          restaurantId: 'rest-1',
          status: 'OPEN',
          severity: 'HIGH',
          orderId: 'order-1',
        },
        orderBy: { openedAt: 'desc' },
      }),
    );
  });

  it('devolve dueAt e newDueAt no resumo', async () => {
    mockPrisma.deviation.findMany.mockResolvedValue([
      {
        ...baseDeviation,
        dueAt: new Date('2026-12-20T18:00:00Z'),
        newDueAt: new Date('2026-12-30T18:00:00Z'),
        events: undefined,
      },
    ]);

    const [summary] = await service.list({}, 'rest-1');

    expect(summary.dueAt).toEqual(new Date('2026-12-20T18:00:00Z'));
    expect(summary.newDueAt).toEqual(new Date('2026-12-30T18:00:00Z'));
  });

  it('detalhe de outro restaurante → 404', async () => {
    mockPrisma.deviation.findFirst.mockResolvedValue(null);
    await expect(service.findOne('dev-1', 'rest-2')).rejects.toThrow(
      new NotFoundException('Desvio não encontrado'),
    );
  });
});
```

- [ ] **Step 4: Rodar e ver falhar**

Run: `npx jest src/deviations/deviations.service.spec.ts`
Expected: FAIL — `Cannot find module './deviations.service'`.

- [ ] **Step 5: Implementar serviço, controlador e módulo**

`src/deviations/deviations.service.ts` — estrutura obrigatória:

```ts
import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { DeviationStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma.service';
import { buildDeviationCode } from './deviations.code';
import { CreateDeviationDto } from './dto/create-deviation.dto';
import { ListDeviationsQuery } from './dto/list-deviations.dto';
import {
  DeviationDetail, DeviationEventDetail, DeviationSummary,
} from './deviations.types';

export const DEVIATION_INCLUDE = {
  order: { select: { id: true, code: true, status: true } },
  events: {
    include: { user: { select: { name: true } } },
    orderBy: { at: 'asc' as const },
  },
} satisfies Prisma.DeviationInclude;

export type DeviationWithRelations = Prisma.DeviationGetPayload<{
  include: typeof DEVIATION_INCLUDE;
}>;

@Injectable()
export class DeviationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListDeviationsQuery, restaurantId: string): Promise<DeviationSummary[]>;
  async create(dto: CreateDeviationDto, userId: string, restaurantId: string): Promise<DeviationDetail>;
  async findOne(id: string, restaurantId: string): Promise<DeviationDetail>;

  // privados obrigatórios:
  // private toSummary(deviation): DeviationSummary
  // private toDetail(deviation): DeviationDetail   // events → userName: event.user.name
  // private requiredText(value: string | null | undefined, message: string): string
  // private trimOrNull(value?: string | null): string | null
  // private async nextCode(restaurantId: string): Promise<string>
}
```

Regras de `create`:

1. `requirement`, `description` e `responsible` passam por `requiredText` (trim; vazio → `BadRequestException` com a mesma mensagem do DTO).
2. `originStep`/`impactedUnit` viram `null` quando vazios; `impactedQuantity` presente exige `impactedUnit` (`Informe a unidade da quantidade impactada`).
3. Com `orderId`, buscar `productionOrder.findFirst({ where: { id: orderId, restaurantId }, select: { id: true } })`; ausente → `NotFoundException('Lote não encontrado')`.
4. Até 5 tentativas, cada uma **fora** da transação anterior: `nextCode` → `$transaction` criando `deviation` (com `openedAt: new Date()`, `status: OPEN`, `code`, `createdBy: userId`) e o evento `null → OPEN` → retornar `{ id }`.
5. Em erro `P2002`, repetir; depois de 5, `ConflictException('Não foi possível gerar o código do desvio')`.
6. Sucesso → `return this.findOne(id, restaurantId)` (o evento recém-criado precisa aparecer).

`nextCode`: ano corrente em UTC (`new Date().getUTCFullYear()`), `findMany({ where: { restaurantId, code: { startsWith: \`DV-${year}-\` } }, select: { code: true } })`, `buildDeviationCode(year, codes)`.

`list`: `findMany({ where: { restaurantId, ...(status ? { status } : {}), ...(severity ? { severity } : {}), ...(orderId ? { orderId } : {}) }, orderBy: { openedAt: 'desc' }, include: { order: { select: { id: true, code: true } } } })` e mapear `toSummary` (sem `events`).

`findOne`: `findFirst({ where: { id, restaurantId }, include: DEVIATION_INCLUDE })`; ausente → `NotFoundException('Desvio não encontrado')`; `toDetail`.

`src/deviations/deviations.controller.ts`:

```ts
@Controller('deviations')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN, UserRole.CHEF)
export class DeviationsController {
  constructor(private readonly service: DeviationsService) {}

  @Get()
  findAll(@Query() query: ListDeviationsQuery, @CurrentUser() user: { restaurantId: string });

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateDeviationDto, @CurrentUser() user: { userId: string; restaurantId: string });

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: { restaurantId: string });
}
```

`deviations.module.ts` importa o módulo em `src/app.module.ts` (mesmo padrão de `ProductionModule`).

`src/deviations/deviations.controller.spec.ts`:

```ts
import { UserRole } from '@prisma/client';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { DeviationsController } from './deviations.controller';

describe('DeviationsController — permissões', () => {
  it('exige ADMIN ou CHEF na classe', () => {
    expect(Reflect.getMetadata(ROLES_KEY, DeviationsController)).toEqual([
      UserRole.ADMIN,
      UserRole.CHEF,
    ]);
  });
});
```

- [ ] **Step 6: Rodar e ver passar**

Run: `npx jest src/deviations`
Expected: 3 suítes verdes (code, service, controller).

- [ ] **Step 7: Gates e commit**

Run: `npm test && npm run build`
Expected: 35 suítes / 359 testes verdes; build limpo.

```bash
git add src/deviations src/app.module.ts
git commit -m "feat(deviations): criação, listagem e detalhe de desvios"
```

---

### Task 4: Máquina de estados (conter, tratar, enviar para verificação, reabrir)

**Files:**
- Create: `src/deviations/dto/deviation-transition.dto.ts`
- Modify: `src/deviations/deviations.service.ts`
- Modify: `src/deviations/deviations.controller.ts`
- Modify: `src/deviations/deviations.service.spec.ts`
- Create: `src/deviations/deviations.transitions.spec.ts`

**Interfaces:**
- Consumes: `DEVIATION_INCLUDE`, `DeviationsService.findOne` (Task 3).
- Produces: `DeviationsService.transition(id: string, dto: DeviationTransitionDto, userId: string, restaurantId: string): Promise<DeviationDetail>`; rota `POST /deviations/:id/transition`.

- [ ] **Step 1: Criar o DTO de transição**

```ts
import {
  IsDateString, IsIn, IsInt, IsOptional, IsString, Min,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export const TRANSITION_ACTIONS = ['contain', 'treat', 'verify', 'reopen'] as const;
export type TransitionAction = (typeof TRANSITION_ACTIONS)[number];

export class DeviationTransitionDto {
  @IsIn(TRANSITION_ACTIONS, { message: 'Ação inválida' })
  action: TransitionAction;
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsOptional() @IsString() containment?: string;
  @IsOptional() @IsString() cause?: string;
  @IsOptional() @IsString() correctiveAction?: string;
  @IsOptional() @IsString() disposition?: string;
  @IsOptional() @IsDateString({}, { message: 'Informe um novo prazo válido' })
  newDueAt?: string;
  @IsOptional() @IsString() notes?: string;
}
```

- [ ] **Step 2: Escrever os testes que falham**

`src/deviations/deviations.transitions.spec.ts` — mesmo setup de mock da Task 3 (importe `baseDeviation` de um helper local ou repita o fixture; o mock precisa de `deviation.update` e `$transaction`). Helper dos testes:

```ts
const dtoFor = (action: 'contain' | 'treat' | 'verify' | 'reopen', version = 1) => {
  switch (action) {
    case 'contain':
      return { action, version, containment: 'Produto isolado' } as const;
    case 'treat':
      return { action, version, cause: 'Termostato', correctiveAction: 'Trocar sensor' } as const;
    case 'verify':
      return { action, version } as const;
    case 'reopen':
      return {
        action, version,
        newDueAt: '2027-01-10T18:00:00.000Z',
        notes: 'Reincidiu',
      } as const;
  }
};
```

Testes:

```ts
it.each([
  ['OPEN', 'contain', 'CONTAINED'],
  ['CONTAINED', 'treat', 'IN_TREATMENT'],
  ['IN_TREATMENT', 'treat', 'IN_TREATMENT'],
  ['IN_TREATMENT', 'verify', 'IN_VERIFICATION'],
  ['CLOSED', 'reopen', 'IN_TREATMENT'],
] as const)('%s + %s → %s', async (from, action, to) => {
  // deviation.findFirst (dentro da tx) → { ...baseDeviation, status: from }
  // deviation.update → { ...baseDeviation, status: to }
  // findFirst (retorno do findOne) → { ...baseDeviation, status: to }
  await service.transition('dev-1', dtoFor(action), 'user-1', 'rest-1');
  expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ status: to, version: { increment: 1 } }),
    }),
  );
  expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ fromStatus: from, toStatus: to, userId: 'user-1' }),
  });
});

it.each([
  ['OPEN', 'treat'],
  ['OPEN', 'verify'],
  ['OPEN', 'reopen'],
  ['CONTAINED', 'contain'],
  ['IN_VERIFICATION', 'contain'],
  ['CLOSED', 'verify'],
] as const)('%s não aceita %s → 409', async (from, action) => {
  // deviation.findFirst → { ...baseDeviation, status: from }
  await expect(service.transition('dev-1', dtoFor(action), 'user-1', 'rest-1'))
    .rejects.toThrow(ConflictException);
  expect(mockPrisma.deviation.update).not.toHaveBeenCalled();
});
```

Mais:

```ts
it('contain sem contenção → 400', /* 'Informe a contenção' */);
it('treat sem causa → 400', /* 'Informe a causa' */);
it('treat sem ação corretiva → 400', /* 'Informe a ação corretiva' */);
it('reopen sem novo prazo → 400', /* 'Informe um novo prazo' */);
it('reopen com prazo no passado → 400', /* 'Informe um novo prazo futuro' */);
it('reopen sem justificativa → 400', /* 'Informe a justificativa da reabertura' */);
it('reopen grava reopenedAt e preserva a verificação', async () => {
  // deviation com verificationPassed true, verifiedAt preenchido
  // expect update.data.reopenedAt instanceof Date; verificationPassed mantido no retorno
});
it('versão divergente → 409 "Desvio alterado por outro usuário"', async () => {
  // deviation.version 3, dto.version 2
});
it('notas opcionais vão para o evento', async () => {
  // contain com notes 'Produto isolado'
  expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ notes: 'Produto isolado' }),
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx jest src/deviations/deviations.transitions.spec.ts`
Expected: FAIL — `service.transition is not a function`.

- [ ] **Step 4: Implementar `transition` e a rota**

`transition` dentro de `$transaction`:

1. `tx.deviation.findFirst({ where: { id, restaurantId } })`; ausente → 404.
2. `version` diferente → `ConflictException('Desvio alterado por outro usuário')`.
3. Validar estado + campos por ação (mensagens exatas):

| Ação | Estado aceito | Exige | Mensagem de estado inválido | Para |
|---|---|---|---|---|
| `contain` | `OPEN` | `containment` | `Só é possível conter um desvio aberto` | `CONTAINED` |
| `treat` | `CONTAINED`, `IN_TREATMENT` | `cause`, `correctiveAction` | `Só é possível tratar um desvio contido ou em tratamento` | `IN_TREATMENT` |
| `verify` | `IN_TREATMENT` | — | `Só é possível enviar para verificação um desvio em tratamento` | `IN_VERIFICATION` |
| `reopen` | `CLOSED` | `newDueAt` futuro, `notes` | `Só é possível reabrir um desvio encerrado` | `IN_TREATMENT` |

4. Dados do update: campos da ação (trim; `disposition` quando enviado), `status` de destino, `version: { increment: 1 }`; em `reopen`, `reopenedAt: new Date()`, `newDueAt: new Date(dto.newDueAt)`, sem tocar nos campos de verificação.
5. `tx.deviationEvent.create` **sempre** (inclusive re-tratativa, com `fromStatus === toStatus`), `notes` quando houver.
6. Retorno: `this.findOne(id, restaurantId)` após a transação.

Rota:

```ts
@Post(':id/transition')
@HttpCode(HttpStatus.OK)
transition(
  @Param('id') id: string,
  @Body() dto: DeviationTransitionDto,
  @CurrentUser() user: { userId: string; restaurantId: string },
) {
  return this.service.transition(id, dto, user.userId, user.restaurantId);
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx jest src/deviations`
Expected: todas as suítes verdes.

- [ ] **Step 6: Gates e commit**

Run: `npm test && npm run build`

```bash
git add src/deviations
git commit -m "feat(deviations): máquina de estados com re-tratativa"
```

---

### Task 5: Verificação de eficácia e encerramento

**Files:**
- Create: `src/deviations/dto/verify-deviation.dto.ts`
- Create: `src/deviations/dto/close-deviation.dto.ts`
- Modify: `src/deviations/deviations.service.ts`
- Modify: `src/deviations/deviations.controller.ts`
- Create: `src/deviations/deviations.close.spec.ts`

**Interfaces:**
- Produces:
  - `DeviationsService.verify(id: string, dto: VerifyDeviationDto, userId: string, restaurantId: string): Promise<DeviationDetail>`
  - `DeviationsService.close(id: string, dto: CloseDeviationDto, userId: string, restaurantId: string): Promise<DeviationDetail>`
  - Rotas `POST /deviations/:id/verify` e `POST /deviations/:id/close`.

- [ ] **Step 1: Criar os DTOs**

`verify-deviation.dto.ts`:

```ts
import {
  IsBoolean, IsInt, IsOptional, IsString, Min, MinLength,
} from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class VerifyDeviationDto {
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsString({ message: 'Informe o método de verificação' })
  @MinLength(1, { message: 'Informe o método de verificação' })
  verificationMethod: string;
  @IsString({ message: 'Informe o resultado da verificação' })
  @MinLength(1, { message: 'Informe o resultado da verificação' })
  verificationResult: string;
  @IsString({ message: 'Informe a evidência' })
  @MinLength(1, { message: 'Informe a evidência' })
  evidence: string;
  @IsBoolean({ message: 'Informe se a eficácia foi comprovada' })
  verificationPassed: boolean;
  @IsOptional() @IsString() notes?: string;
}
```

`close-deviation.dto.ts`:

```ts
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { ToNumber } from '../../common/to-number.transform';

export class CloseDeviationDto {
  @ToNumber() @IsInt() @Min(1) version: number;
  @IsOptional() @IsString() disposition?: string;
  @IsOptional() @IsString() notes?: string;
}
```

- [ ] **Step 2: Escrever os testes que falham**

`src/deviations/deviations.close.spec.ts` (mesmo setup; mock de `deviation.update` e `deviationEvent.create`):

```ts
const verifyDto = {
  version: 1,
  verificationMethod: 'Termômetro calibrado',
  verificationResult: '4 °C em três medições',
  evidence: 'FOTO-1234',
  verificationPassed: true,
};

it('verificação aprovada grava campos e não cria evento', async () => {
  // status IN_VERIFICATION
  await service.verify('dev-1', verifyDto, 'user-2', 'rest-1');
  expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        verificationPassed: true,
        verifiedBy: 'user-2',
        verifiedAt: expect.any(Date),
        status: 'IN_VERIFICATION',
        version: { increment: 1 },
      }),
    }),
  );
  expect(mockPrisma.deviationEvent.create).not.toHaveBeenCalled();
});

it('verificação reprovada volta para IN_TREATMENT com evento', async () => {
  await service.verify('dev-1', { ...verifyDto, verificationPassed: false }, 'user-2', 'rest-1');
  expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ status: 'IN_TREATMENT' }) }),
  );
  expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      fromStatus: 'IN_VERIFICATION', toStatus: 'IN_TREATMENT',
    }),
  });
});

it('verificar fora de IN_VERIFICATION → 409', /* 'Só é possível verificar um desvio em verificação' */);

it('encerrar sem eficácia aprovada → 409', /* 'Encerramento exige verificação aprovada' */);

it('encerrar com aprovação anterior à reabertura → 409', async () => {
  // status IN_VERIFICATION, verificationPassed true,
  // reopenedAt 2026-12-16T10:00Z, verifiedAt 2026-12-15T10:00Z
  await expect(service.close('dev-1', { version: 1 }, 'user-1', 'rest-1'))
    .rejects.toThrow(new ConflictException('Encerramento exige verificação após a reabertura'));
});

it('encerra com aprovação posterior à reabertura', async () => {
  // reopenedAt 2026-12-16T10:00Z, verifiedAt 2026-12-17T10:00Z
  await service.close('dev-1', { version: 1, disposition: 'Descartado' }, 'user-1', 'rest-1');
  expect(mockPrisma.deviation.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        status: 'CLOSED', disposition: 'Descartado', closedAt: expect.any(Date),
      }),
    }),
  );
  expect(mockPrisma.deviationEvent.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ fromStatus: 'IN_VERIFICATION', toStatus: 'CLOSED' }),
  });
});

it('versão divergente no verify e no close → 409', /* 'Desvio alterado por outro usuário' */);
it('tenant: verify/close de outro restaurante → 404', /* 'Desvio não encontrado' */);
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx jest src/deviations/deviations.close.spec.ts`
Expected: FAIL.

- [ ] **Step 4: Implementar**

`verify`, em transação: carrega + checa versão; status precisa ser `IN_VERIFICATION` (senão `ConflictException('Só é possível verificar um desvio em verificação')`); trim dos quatro campos obrigatórios; update com `verificationMethod`, `verificationResult`, `evidence`, `verificationPassed`, `verifiedBy: userId`, `verifiedAt: new Date()`, `status` (`IN_TREATMENT` se reprovado, `IN_VERIFICATION` se aprovado), `version: { increment: 1 }`; evento só quando reprovado (`IN_VERIFICATION → IN_TREATMENT`, `notes` opcional); retorna `findOne`.

`close`, em transação: carrega + checa versão; status `IN_VERIFICATION` (senão `Só é possível encerrar um desvio em verificação`); `verificationPassed !== true` → `Encerramento exige verificação aprovada`; se `reopenedAt` existir e (`verifiedAt` nulo ou `verifiedAt <= reopenedAt`) → `Encerramento exige verificação após a reabertura`; update `status: CLOSED`, `closedAt: new Date()`, `disposition` quando enviado, `version: { increment: 1 }`; evento `IN_VERIFICATION → CLOSED`; retorna `findOne`.

Rotas (ambas `@HttpCode(HttpStatus.OK)`, `@Post(':id/verify')` e `@Post(':id/close')`), passando `user.userId` e `user.restaurantId`.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx jest src/deviations`
Expected: tudo verde.

- [ ] **Step 6: Gates e commit**

Run: `npm test && npm run build`

```bash
git add src/deviations
git commit -m "feat(deviations): verificação de eficácia e encerramento"
```

---

### Task 6: Desvios no detalhe do lote (ADMIN/CHEF; oculto para COOK)

**Files:**
- Modify: `src/production/production.types.ts`
- Modify: `src/production/production.service.ts`
- Modify: `src/production/production.controller.ts`
- Modify: `src/production/production.service.spec.ts`
- Modify: `src/production/production.controller.spec.ts`

**Interfaces:**
- Consumes: `DeviationStatus`, `Severity` do client.
- Produces:
  - `ProductionOrderDeviation { id: string; code: string; status: DeviationStatus; severity: Severity; requirement: string; openedAt: Date }`
  - `ProductionOrderDetail.deviations?: ProductionOrderDeviation[]` (opcional; ausente para COOK)
  - `ProductionService.findAll(query, restaurantId, includeDeviations = true)`
  - `ProductionService.findOne(id, restaurantId, includeDeviations = true)`

- [ ] **Step 1: Escrever os testes que falham**

Em `production.service.spec.ts` (dentro de “criação e leitura”):

```ts
it('inclui os desvios do lote para ADMIN/CHEF', async () => {
  mockPrisma.productionOrder.findFirst.mockResolvedValue({
    ...orderFixture,
    deviations: [{
      id: 'dev-1', code: 'DV-2026-0001', status: 'OPEN', severity: 'HIGH',
      requirement: 'Temperatura', openedAt: new Date('2026-12-14T10:00:00Z'),
    }],
  });
  const result = await service.findOne('order-1', 'rest-1');
  expect(result.deviations).toEqual([
    expect.objectContaining({ id: 'dev-1', code: 'DV-2026-0001' }),
  ]);
});

it('omite os desvios quando includeDeviations é false', async () => {
  mockPrisma.productionOrder.findFirst.mockResolvedValue({
    ...orderFixture,
    deviations: [],
  });
  const result = await service.findOne('order-1', 'rest-1', false);
  expect(result).not.toHaveProperty('deviations');
});
```

`orderFixture` precisa ganhar `deviations: []` no fixture base (o include novo exige o campo).

Em `production.controller.spec.ts`:

```ts
it('lista sem desvios para COOK', async () => {
  service.findAll.mockResolvedValue([]);
  await controller.findAll({}, { restaurantId: 'rest-1', role: UserRole.COOK });
  expect(service.findAll).toHaveBeenCalledWith(
    expect.anything(), 'rest-1', false,
  );
});

it('detalhe sem desvios para COOK e com desvios para CHEF', async () => {
  service.findOne.mockResolvedValue({});
  await controller.findOne('order-1', { restaurantId: 'rest-1', role: UserRole.COOK });
  expect(service.findOne).toHaveBeenCalledWith('order-1', 'rest-1', false);

  await controller.findOne('order-1', { restaurantId: 'rest-1', role: UserRole.CHEF });
  expect(service.findOne).toHaveBeenCalledWith('order-1', 'rest-1', true);
});
```

O mock do controlador no teste atual só tem `findAll`/`exportCsv`; adicione `findOne` e `findAll` conforme necessário.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/production/production.service.spec.ts src/production/production.controller.spec.ts`
Expected: FAIL (campo ausente / argumentos diferentes).

- [ ] **Step 3: Implementar**

- `production.types.ts`: adicione `import type { DeviationStatus, Severity }` e a interface `ProductionOrderDeviation`; em `ProductionOrderDetail`, `deviations?: ProductionOrderDeviation[]`.
- `production.service.ts`: em `ORDER_INCLUDE`, adicione
  ```ts
  deviations: {
    select: { id: true, code: true, status: true, severity: true, requirement: true, openedAt: true },
    orderBy: { openedAt: 'desc' as const },
  },
  ```
- `toDetail(order, includeDeviations = true)`: inclua `...(includeDeviations ? { deviations: order.deviations } : {})` no retorno (os campos já são serializáveis; não recalcule nada).
- `findAll`/`findOne` aceitam o terceiro parâmetro e o repassam a `toDetail`.
- `production.controller.ts`: `findAll` e `findOne` recebem também `role` no `@CurrentUser()` e passam `user.role !== UserRole.COOK`; demais rotas continuam usando o default `true`.
- `exportCsv` continua chamando `findOne(id, restaurantId)` (inclui desvios; ADMIN/CHEF only).

- [ ] **Step 4: Rodar e ver passar**

Run: `npx jest src/production`
Expected: verdes.

- [ ] **Step 5: Gates e commit**

Run: `npm test && npm run build`

```bash
git add src/production
git commit -m "feat(production): desvios do lote para ADMIN e CHEF"
```

---

### Task 7: Frontend — tipos e regras puras

**Files:**
- Create: `src/types/deviation.ts`
- Create: `src/lib/deviation.ts`
- Test: `src/lib/deviation.test.ts`

**Interfaces:**
- Consumes: `formatDateTime` (não necessário na lib), `parseDecimal` de `@/lib/number`, `dateTimeLocalToIso` de `@/lib/datetime`, tipos de `production` quando necessário.
- Produces:
  - Tipos: `DeviationStatus`, `Severity`, `DeviationPageAction`, `DeviationTransitionAction`, `DeviationOrderRef`, `DeviationSummary`, `DeviationDetail`, `DeviationEvent`, `DeviationListFilters`, `CreateDeviationInput`, `DeviationTransitionInput`, `VerifyDeviationInput`, `CloseDeviationInput`, `CreateDeviationValues`, `DeviationActionValues`, `VerifyDeviationValues`, `CloseDeviationValues`.
  - Lib: `deviationStatusLabel`, `deviationStatusVariant`, `severityLabel`, `severityVariant`, `deviationPageActions`, `effectiveDueAt`, `isDeviationOverdue`, `validateCreateDeviation`, `buildCreateDeviationInput`, `validateTransition`, `buildTransitionInput`, `validateVerify`, `buildVerifyInput`, `validateClose`, `buildCloseInput`.

- [ ] **Step 1: Criar os tipos**

`src/types/deviation.ts` (nomes exatos; datas em ISO string):

```ts
import type { ProductionStatus } from './production';

export type DeviationStatus =
  | 'OPEN' | 'CONTAINED' | 'IN_TREATMENT' | 'IN_VERIFICATION' | 'CLOSED';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

/** Ações da tela de detalhe (a transição `verify` vira `advance-verification`). */
export type DeviationPageAction =
  | 'contain' | 'treat' | 'advance-verification' | 'verify' | 'close' | 'reopen';
export type DeviationTransitionAction = 'contain' | 'treat' | 'verify' | 'reopen';

export interface DeviationOrderRef {
  id: string;
  code: string;
  status?: ProductionStatus;
}

export interface DeviationSummary {
  id: string;
  code: string;
  status: DeviationStatus;
  severity: Severity;
  requirement: string;
  responsible: string | null;
  dueAt: string | null;
  newDueAt: string | null;
  openedAt: string;
  order: DeviationOrderRef | null;
}

export interface DeviationEvent {
  id: string;
  fromStatus: DeviationStatus | null;
  toStatus: DeviationStatus;
  userId: string;
  userName: string;
  at: string;
  notes: string | null;
}

export interface DeviationDetail extends Omit<DeviationSummary, 'order'> {
  orderId: string | null;
  order: DeviationOrderRef | null;
  originStep: string | null;
  impactedQuantity: number | null;
  impactedUnit: string | null;
  description: string;
  containment: string | null;
  cause: string | null;
  correctiveAction: string | null;
  disposition: string | null;
  verificationMethod: string | null;
  verificationResult: string | null;
  verificationPassed: boolean | null;
  evidence: string | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
  closedAt: string | null;
  reopenedAt: string | null;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  events: DeviationEvent[];
}

export interface DeviationListFilters {
  status?: DeviationStatus;
  severity?: Severity;
  orderId?: string;
}

export interface CreateDeviationInput {
  orderId?: string;
  originStep?: string;
  requirement: string;
  severity: Severity;
  impactedQuantity?: number;
  impactedUnit?: string;
  description: string;
  responsible: string;
  dueAt: string;
}

export interface DeviationTransitionInput {
  action: DeviationTransitionAction;
  version: number;
  containment?: string;
  cause?: string;
  correctiveAction?: string;
  disposition?: string;
  newDueAt?: string;
  notes?: string;
}

export interface VerifyDeviationInput {
  version: number;
  verificationMethod: string;
  verificationResult: string;
  evidence: string;
  verificationPassed: boolean;
  notes?: string;
}

export interface CloseDeviationInput {
  version: number;
  disposition?: string;
  notes?: string;
}

export interface CreateDeviationValues {
  orderId: string;
  originStep: string;
  requirement: string;
  severity: Severity | '';
  impactedQuantity: string;
  impactedUnit: string;
  description: string;
  responsible: string;
  dueAt: string;
}

export interface DeviationActionValues {
  containment: string;
  cause: string;
  correctiveAction: string;
  disposition: string;
  newDueAt: string;
  notes: string;
}

export interface VerifyDeviationValues {
  verificationMethod: string;
  verificationResult: string;
  evidence: string;
  verificationPassed: 'true' | 'false' | '';
  notes: string;
}

export interface CloseDeviationValues {
  disposition: string;
  notes: string;
}
```

- [ ] **Step 2: Escrever os testes que falham**

`src/lib/deviation.test.ts` — casos:

```ts
import {
  buildCloseInput, buildCreateDeviationInput, buildTransitionInput, buildVerifyInput,
  deviationPageActions, deviationStatusLabel, deviationStatusVariant, effectiveDueAt,
  isDeviationOverdue, severityLabel, severityVariant, validateClose,
  validateCreateDeviation, validateTransition, validateVerify,
} from './deviation';

const empty = {
  containment: '', cause: '', correctiveAction: '', disposition: '',
  newDueAt: '', notes: '',
};

it.each([
  ['OPEN', 'Aberto', 'default'],
  ['CONTAINED', 'Contido', 'secondary'],
  ['IN_TREATMENT', 'Em tratamento', 'secondary'],
  ['IN_VERIFICATION', 'Em verificação', 'outline'],
  ['CLOSED', 'Encerrado', 'outline'],
] as const)('status %s → %s/%s', (status, label, variant) => {
  expect(deviationStatusLabel(status)).toBe(label);
  expect(deviationStatusVariant(status)).toBe(variant);
});

it.each([
  ['LOW', 'Baixa'], ['MEDIUM', 'Média'], ['HIGH', 'Alta'], ['CRITICAL', 'Crítica'],
] as const)('gravidade %s → %s', (severity, label) => {
  expect(severityLabel(severity)).toBe(label);
});

it.each([
  ['OPEN', ['contain']],
  ['CONTAINED', ['treat']],
  ['IN_TREATMENT', ['treat', 'advance-verification']],
  ['IN_VERIFICATION', ['verify', 'close']],
  ['CLOSED', ['reopen']],
] as const)('ações em %s', (status, actions) => {
  expect(deviationPageActions(status)).toEqual(actions);
});

it('prazo efetivo usa newDueAt quando existe', () => {
  expect(effectiveDueAt({ dueAt: '2026-12-20T00:00:00Z', newDueAt: null }))
    .toBe('2026-12-20T00:00:00Z');
  expect(effectiveDueAt({ dueAt: '2026-12-20T00:00:00Z', newDueAt: '2026-12-30T00:00:00Z' }))
    .toBe('2026-12-30T00:00:00Z');
});

it('não marca atrasado depois de reabrir com prazo futuro', () => {
  const now = new Date('2026-12-25T12:00:00Z');
  expect(isDeviationOverdue(
    { status: 'IN_TREATMENT', dueAt: '2026-12-20T00:00:00Z', newDueAt: '2026-12-30T00:00:00Z' },
    now,
  )).toBe(false);
  expect(isDeviationOverdue(
    { status: 'IN_TREATMENT', dueAt: '2026-12-20T00:00:00Z', newDueAt: null },
    now,
  )).toBe(true);
  expect(isDeviationOverdue(
    { status: 'CLOSED', dueAt: '2026-12-20T00:00:00Z', newDueAt: null },
    now,
  )).toBe(false);
});

it('valida a abertura', () => {
  const errors = validateCreateDeviation({
    orderId: '', originStep: '', requirement: ' ', severity: '',
    impactedQuantity: '2,5', impactedUnit: '', description: '',
    responsible: '', dueAt: '',
  });
  expect(errors).toEqual({
    requirement: 'Informe o requisito',
    severity: 'Escolha a gravidade',
    impactedUnit: 'Informe a unidade da quantidade impactada',
    description: 'Informe a descrição',
    responsible: 'Informe o responsável',
    dueAt: 'Informe o prazo',
  });
});

it('monta o payload de abertura sem campos vazios e com ISO', () => {
  const input = buildCreateDeviationInput({
    orderId: 'order-1', originStep: ' ', requirement: ' Temperatura ',
    severity: 'HIGH', impactedQuantity: '2,5', impactedUnit: 'kg',
    description: ' Câmara quente ', responsible: ' Ana ',
    dueAt: '2026-12-20T18:00',
  });
  expect(input).toEqual({
    orderId: 'order-1', requirement: 'Temperatura', severity: 'HIGH',
    impactedQuantity: 2.5, impactedUnit: 'kg', description: 'Câmara quente',
    responsible: 'Ana', dueAt: expect.stringMatching(/^2026-12-20T/),
  });
  expect(input).not.toHaveProperty('originStep');
});

it('valida e monta cada transição', () => {
  expect(validateTransition('contain', { ...empty, containment: ' ' }))
    .toEqual({ containment: 'Informe a contenção' });
  expect(validateTransition('treat', { ...empty, cause: '', correctiveAction: '' }))
    .toEqual({ cause: 'Informe a causa', correctiveAction: 'Informe a ação corretiva' });
  expect(validateTransition('reopen', { ...empty, newDueAt: '', notes: '' }))
    .toEqual({ newDueAt: 'Informe um novo prazo', notes: 'Informe a justificativa da reabertura' });

  expect(buildTransitionInput('contain', 3, {
    ...empty, containment: ' Produto isolado ', notes: ' ',
  })).toEqual({ action: 'contain', version: 3, containment: 'Produto isolado' });
});

it('valida verificação e encerramento', () => {
  expect(validateVerify({
    verificationMethod: '', verificationResult: '', evidence: '',
    verificationPassed: '', notes: '',
  })).toEqual({
    verificationMethod: 'Informe o método de verificação',
    verificationResult: 'Informe o resultado da verificação',
    evidence: 'Informe a evidência',
    verificationPassed: 'Informe se a eficácia foi comprovada',
  });
  expect(validateClose({ disposition: ' ', notes: '' })).toEqual({});
  expect(buildCloseInput(4, { disposition: ' Descartado ', notes: '' }))
    .toEqual({ version: 4, disposition: 'Descartado' });
  expect(buildVerifyInput(3, {
    verificationMethod: ' Termômetro ', verificationResult: ' 4 °C ',
    evidence: ' FOTO-1 ', verificationPassed: 'true', notes: '',
  })).toEqual({
    version: 3, verificationMethod: 'Termômetro', verificationResult: '4 °C',
    evidence: 'FOTO-1', verificationPassed: true,
  });
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx jest src/lib/deviation.test.ts`
Expected: FAIL — módulo inexistente.

- [ ] **Step 4: Implementar a lib**

Regras:

- `deviationStatusVariant`: `OPEN → default`, `CONTAINED`/`IN_TREATMENT → secondary`, `IN_VERIFICATION`/`CLOSED → outline`.
- `severityVariant`: `LOW → outline`, `MEDIUM → secondary`, `HIGH → default`, `CRITICAL → destructive`, retornando `'default' | 'secondary' | 'destructive' | 'outline'`.
- `deviationPageActions` conforme a tabela testada.
- `effectiveDueAt({ dueAt, newDueAt }) => newDueAt ?? dueAt`.
- `isDeviationOverdue({ status, dueAt, newDueAt }, now = new Date())`: `false` para `CLOSED` ou sem prazo; senão `new Date(effective) < now`.
- `validateCreateDeviation`: usa `parseDecimal` para quantidade; exige unidade só quando há quantidade; retorna o objeto exato do teste.
- `buildCreateDeviationInput`: trim; omite strings vazias; `dueAt` via `dateTimeLocalToIso`; quantidade via `parseDecimal`.
- `validateTransition(action, values)`: por ação, mensagens exatas do teste; `reopen` valida presença e futuro (`new Date(values.newDueAt) > new Date()`).
- `buildTransitionInput`: sempre `action` + `version`; inclui só campos preenchidos e aparados; `newDueAt` ISO quando houver.
- `validateVerify` / `buildVerifyInput` / `validateClose` / `buildCloseInput`: mensagens e payloads do teste.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx jest src/lib/deviation.test.ts`
Expected: PASS.

- [ ] **Step 6: Gates e commit**

Run: `npm test && npm run build`

```bash
git add src/types/deviation.ts src/lib/deviation.ts src/lib/deviation.test.ts
git commit -m "feat(desvios): tipos e regras puras do AF-R14"
```

---

### Task 8: Frontend — hooks de consulta e mutação

**Files:**
- Create: `src/hooks/use-deviations.ts`
- Test: `src/hooks/use-deviations.test.tsx`

**Interfaces:**
- Consumes: `api` de `@/lib/api`; tipos da Task 7.
- Produces:
  - `useDeviations(filters: DeviationListFilters)`
  - `useDeviation(id: string)`
  - `useCreateDeviation()`
  - `useTransitionDeviation()`
  - `useVerifyDeviation()`
  - `useCloseDeviation()`

- [ ] **Step 1: Escrever os testes que falham**

`src/hooks/use-deviations.test.tsx` — siga o padrão de `use-production.test.tsx` (QueryClient wrapper com retry `false`, `api` mockado):

```ts
jest.mock('@/lib/api', () => ({
  api: { get: jest.fn(), post: jest.fn() },
}));

it('lista desvios com filtros na query key', async () => {
  (api.get as jest.Mock).mockResolvedValue({ data: [] });
  const { result } = renderHook(
    () => useDeviations({ status: 'OPEN', severity: 'HIGH' }),
    { wrapper },
  );
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(api.get).toHaveBeenCalledWith('/deviations', {
    params: { status: 'OPEN', severity: 'HIGH' },
  });
});

it('detalhe fica desabilitado sem id', () => {
  renderHook(() => useDeviation(''), { wrapper });
  expect(api.get).not.toHaveBeenCalled();
});

it('criar invalida desvios e produção', async () => {
  const invalidate = jest.fn();
  const { result } = renderHook(() => useCreateDeviation(), { wrapper: wrapperWith(invalidate) });
  await result.current.mutateAsync({ requirement: 'x' } as never);
  expect(api.post).toHaveBeenCalledWith('/deviations', { requirement: 'x' });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['deviations'] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['production'] });
});

it('transição chama a rota certa com id', /* POST /deviations/dev-1/transition */);
it('verificação chama /verify', /* POST /deviations/dev-1/verify */);
it('encerramento chama /close', /* POST /deviations/dev-1/close */);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest src/hooks/use-deviations.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar**

Padrão de `use-production.ts`:

- `invalidate = (qc) => { qc.invalidateQueries({ queryKey: ['deviations'] }); qc.invalidateQueries({ queryKey: ['production'] }); }`.
- Query keys: `['deviations', 'list', filters]`, `['deviations', 'detail', id]`.
- `useDeviations`: `api.get('/deviations', { params: filters })`.
- `useDeviation`: `enabled: !!id`.
- Mutações: `({ id, ...input }) => api.post(...)`; todas invalidam `deviations` e `production` no sucesso (o lote embute desvios).

- [ ] **Step 4: Rodar e ver passar**

Run: `npx jest src/hooks/use-deviations.test.tsx`

- [ ] **Step 5: Gates e commit**

Run: `npm test && npm run build`

```bash
git add src/hooks/use-deviations.ts src/hooks/use-deviations.test.tsx
git commit -m "feat(desvios): hooks de consulta e mutação"
```

---

### Task 9: Frontend — lista `/desvios` e diálogo de abertura

**Files:**
- Create: `src/app/(admin)/desvios/page.tsx`
- Create: `src/app/(admin)/desvios/components/open-deviation-dialog.tsx`
- Test: `src/app/(admin)/desvios/page.test.tsx`
- Test: `src/app/(admin)/desvios/components/open-deviation-dialog.test.tsx`

**Interfaces:**
- Consumes: `useDeviations`, `useCreateDeviation` (Task 8); `useProductionOrders` de `@/hooks/use-production`; lib da Task 7; `extractApiError`.
- Produces: rota `/desvios` que honra `?orderId=` e `?novo=1`; `OpenDeviationDialogProps { open, onOpenChange, orders: ProductionOrderDetail[], defaultOrderId?: string, onCreated?: (id: string) => void }`.

- [ ] **Step 1: Escrever os testes que falham**

`page.test.tsx` — mocks de `next/navigation` (`useSearchParams`) e dos hooks:

```ts
it('mostra código, requisito, gravidade, estado, prazo e lote', () => {
  // useDeviations → [DEV_OPEN]
  expect(screen.getByText('DV-2026-0001')).toBeInTheDocument();
  expect(screen.getByText('Temperatura da câmara')).toBeInTheDocument();
  expect(screen.getByText('Alta')).toBeInTheDocument();
  expect(screen.getByText('Aberto')).toBeInTheDocument();
  expect(screen.getByText('Alta')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'DV-2026-0001' }))
    .toHaveAttribute('href', '/desvios/dev-1');
});

it('marca Atrasado só quando o prazo efetivo venceu', () => {
  // dois desvios: um com newDueAt futuro (sem selo), outro vencido (selo)
  expect(screen.getAllByText('Atrasado')).toHaveLength(1);
});

it('abre o diálogo com ?novo=1 e lote pré-selecionado', () => {
  (useSearchParams as jest.Mock).mockReturnValue(
    new URLSearchParams('novo=1&orderId=order-1'),
  );
  render(<DesviosPage />);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Lote' }))
    .toHaveTextContent('LOTE-1');
});

it('navega para o detalhe criado', async () => {
  // onCreated → router.push('/desvios/dev-9')
});

it('filtra por estado e gravidade', async () => {
  // seleciona 'Aberto' e 'Alta'; expect(useDeviations).toHaveBeenLastCalledWith(
  //   { status: 'OPEN', severity: 'HIGH', orderId: undefined })
});
```

`open-deviation-dialog.test.tsx`:

```ts
it('valida localmente antes de chamar a API', async () => {
  render(<OpenDeviationDialog open onOpenChange={jest.fn()} orders={[]} />);
  await user.click(screen.getByRole('button', { name: 'Abrir desvio' }));
  expect(await screen.findByText('Informe o requisito')).toBeInTheDocument();
  expect(mockCreate).not.toHaveBeenCalled();
});

it('envia o payload montado e chama onCreated', async () => {
  mockCreate.mockResolvedValue({ id: 'dev-9' });
  // preenche requisito, gravidade, descrição, responsável, prazo
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({
    requirement: 'Temperatura', severity: 'HIGH',
  }));
  expect(onCreated).toHaveBeenCalledWith('dev-9');
});

it('mostra erro do backend e mantém o diálogo', async () => {
  mockCreate.mockRejectedValue({ response: { data: { message: 'Lote não encontrado' } } });
  // submit
  expect(await screen.findByRole('alert')).toHaveTextContent('Lote não encontrado');
  expect(mockOnOpenChange).not.toHaveBeenCalledWith(false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest --runTestsByPath "src/app/(admin)/desvios/page.test.tsx" "src/app/(admin)/desvios/components/open-deviation-dialog.test.tsx"`
Expected: FAIL.

- [ ] **Step 3: Implementar a lista**

`page.tsx`:

- `useSearchParams` para `novo` e `orderId`; estado de filtros `status`, `severity`, `orderId` (inicializado pelo parâmetro).
- `useProductionOrders({})` para as opções de lote (ADMIN/CHEF podem ler).
- `useDeviations({ status: status || undefined, severity: severity || undefined, orderId: orderId || undefined })`.
- Cabeçalho: `Desvios` + botão `Abrir desvio` (`h-11`).
- Filtros: `Select` de estado (Todos + 5), `Select` de gravidade (Todos + 4), `Select` de lote (Todos + `code`), todos `h-11`.
- Tabela: Código (link), Requisito, Gravidade (`Badge`), Estado (`Badge`), Responsável, Prazo (`formatDateTime(effectiveDueAt)` + `Badge variant="destructive"` `Atrasado` quando `isDeviationOverdue`), Lote.
- Estados de carregamento/erro com `extractApiError`.
- `<OpenDeviationDialog open={open} onOpenChange={...} orders={orders} defaultOrderId={orderId} onCreated={(id) => router.push(`/desvios/${id}`)} />`; abrir automaticamente quando `novo === '1'`.

`open-deviation-dialog.tsx`:

- Campos com `Label` + `Input`/`Select`/textarea nativo estilizado: Lote (opcional), Etapa de origem, Requisito, Gravidade, Quantidade impactada (`inputMode="decimal"`) + Unidade, Descrição, Responsável, Prazo (`type="datetime-local"`).
- `useCreateDeviation`; validação via `validateCreateDeviation`; erro de API em `<p role="alert">`; botão `Abrir desvio` `h-11`, desabilitado enquanto `isPending`.
- Sucesso: `onCreated?.(data.id)` e `onOpenChange(false)`.
- Reset dos valores ao abrir com `defaultOrderId`.

- [ ] **Step 4: Rodar e ver passar**

Run: os dois arquivos com `--runTestsByPath`.

- [ ] **Step 5: Gates e commit**

Run: `npm test && npm run build`

```bash
git add "src/app/(admin)/desvios"
git commit -m "feat(desvios): lista, filtros e abertura de desvio"
```

---

### Task 10: Frontend — detalhe `/desvios/[id]` e diálogos de ação

**Files:**
- Create: `src/app/(admin)/desvios/[id]/page.tsx`
- Create: `src/app/(admin)/desvios/[id]/components/deviation-dialogs.tsx`
- Test: `src/app/(admin)/desvios/[id]/page.test.tsx`
- Test: `src/app/(admin)/desvios/[id]/components/deviation-dialogs.test.tsx`

**Interfaces:**
- Consumes: `useDeviation`, `useTransitionDeviation`, `useVerifyDeviation`, `useCloseDeviation` (Task 8); lib da Task 7; `ConfirmDialog`; `extractApiError`/`isConflictError`.
- Produces:
  - `ContainDialog`, `TreatmentDialog`, `VerificationDialog`, `CloseDeviationDialog`, `ReopenDialog`, todos com props `{ deviation: DeviationDetail; open: boolean; onOpenChange: (open: boolean) => void; onConflict?: () => void }`; `TreatmentDialog` recebe ainda `mode: 'first' | 'retreat'` (`'first'` em `CONTAINED`, `'retreat'` em `IN_TREATMENT`).
  - Detalhe com linha do tempo e matriz de ações.

- [ ] **Step 1: Escrever os testes que falham**

`page.test.tsx`:

```ts
it('mostra cabeçalho, campos das etapas e linha do tempo', () => {
  // DEV com containment, cause, correctiveAction e dois eventos
  expect(screen.getByText('DV-2026-0001')).toBeInTheDocument();
  expect(screen.getByText('Produto isolado')).toBeInTheDocument();
  expect(screen.getByText('Falha no termostato')).toBeInTheDocument();
  expect(screen.getByText('Aberto')).toBeInTheDocument();
  expect(screen.getByText('Encerrado')).toBeInTheDocument();
});

it('mostra ações do estado atual', () => {
  // IN_TREATMENT → 'Revisar tratamento' e 'Enviar para verificação'
  // IN_VERIFICATION → 'Verificar' e 'Encerrar'
  // CLOSED → 'Reabrir'
});

it('avisa que a verificação anterior à reabertura não encerra', () => {
  // verificationPassed true, verifiedAt < reopenedAt
  expect(screen.getByText(/verificação anterior à reabertura/i)).toBeInTheDocument();
});

it('usa o prazo efetivo no cabeçalho', () => {
  // dueAt vencido + newDueAt futuro → sem selo Atrasado
});
```

`deviation-dialogs.test.tsx`:

```ts
it('ContainDialog exige contenção', /* erro 'Informe a contenção', API não chamada */);
it('TreatmentDialog de re-tratativa envia treat em IN_TREATMENT', async () => {
  // espera action 'treat', version, cause, correctiveAction
});
it('VerificationDialog envia passed false e mantém o diálogo em 409', async () => {
  // mockVerify rejeita { response: { status: 409, data: { message: 'Desvio alterado...' } } }
  // alerta visível e onOpenChange(false) não chamado
});
it('CloseDeviationDialog envia disposition e notes', /* action close */);
it('ReopenDialog exige prazo futuro e justificativa', /* erros locais */);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx jest --runTestsByPath "src/app/(admin)/desvios/[id]/page.test.tsx" "src/app/(admin)/desvios/[id]/components/deviation-dialogs.test.tsx"`
Expected: FAIL.

- [ ] **Step 3: Implementar o detalhe**

`page.tsx`:

- `useParams<{ id: string }>()` + `useDeviation(id)`; loading/erro/404 com link de volta.
- Cabeçalho: código + `Badge` de estado e gravidade; requisito; lote (link `/producao/[id]`); responsável; prazo efetivo (`formatDateTime(effectiveDueAt)`) + `Atrasado` quando vencido e não encerrado; `Aberto em`.
- Seções: `Descrição` (`description`, `originStep`, quantidade impactada + unidade), `Contenção`, `Causa e ação corretiva`, `Disposição`, `Verificação` (método, resultado, evidência, aprovada/reprovada, verificador/data), `Reabertura` (`reopenedAt`, `newDueAt`).
- Aviso quando `verificationPassed && reopenedAt && (!verifiedAt || verifiedAt <= reopenedAt)`: “A verificação anterior à reabertura não encerra o desvio — verifique novamente.”
- Linha do tempo: eventos em ordem (já vêm asc) com `fromStatus → toStatus`, `userName`, `formatDateTime(at)`, `notes`.
- Barra de ações por `deviationPageActions(status)`:
  - `contain` → `ContainDialog`
  - `treat` → `TreatmentDialog` (`mode` = `'first'` em `CONTAINED`, `'retreat'` em `IN_TREATMENT`; rótulo `Tratar`/`Revisar tratamento`)
  - `advance-verification` → `ConfirmDialog` “Enviar para verificação?” chamando `useTransitionDeviation` com `{ action: 'verify', version }`
  - `verify` → `VerificationDialog`
  - `close` → `CloseDeviationDialog`
  - `reopen` → `ReopenDialog`
- 409: erro no diálogo + `refetch()`; sucesso fecha o diálogo (query invalida).

`deviation-dialogs.tsx`:

- `FormField` local e `formatDecimalInput` não são necessários aqui (sem numérico); reutilize `Input`, `Label`, `Select` e um `textarea` com classes do repo.
- Cada diálogo valida localmente pela lib, mostra `role="alert"`, mantém aberto em erro e chama a mutação correspondente com `version` do desvio.
- `TreatmentDialog` envia também `disposition` e `notes` quando preenchidos.
- `VerificationDialog` envia `verificationPassed` booleano.
- `ReopenDialog` envia `newDueAt` ISO + `notes`.

- [ ] **Step 4: Rodar e ver passar**

Run: os dois arquivos com `--runTestsByPath`.

- [ ] **Step 5: Gates e commit**

Run: `npm test && npm run build`

```bash
git add "src/app/(admin)/desvios/[id]"
git commit -m "feat(desvios): detalhe, linha do tempo e ações do AF-R14"
```

---

### Task 11: Integrações — seção no lote e card no `/modulos`

**Files:**
- Create: `src/app/(admin)/producao/[id]/components/deviations-section.tsx`
- Test: `src/app/(admin)/producao/[id]/components/deviations-section.test.tsx`
- Modify: `src/app/(admin)/producao/[id]/page.tsx`
- Modify: `src/app/(admin)/producao/[id]/page.test.tsx`
- Modify: `src/app/modulos/page.tsx`
- Modify: `src/app/modulos/page.test.tsx`

**Interfaces:**
- Consumes: `ProductionOrderDetail.deviations?` (type da Task 7 estendido em `production.ts`), `deviationStatusLabel`, `severityLabel`.
- Produces: `DeviationsSection({ order }: { order: ProductionOrderDetail })` que retorna `null` sem `order.deviations`; card `Desvios` em ADMIN e CHEF.

- [ ] **Step 1: Estender o tipo do lote**

Em `src/types/production.ts`, adicione `deviations?: ProductionOrderDeviation[]` em `ProductionOrderDetail`, com a interface:

```ts
export interface ProductionOrderDeviation {
  id: string;
  code: string;
  status: DeviationStatus;
  severity: Severity;
  requirement: string;
  openedAt: string;
}
```

Importe `DeviationStatus`/`Severity` de `./deviation` com `import type` nos dois lados (`production.ts` importa de `deviation.ts`; `deviation.ts` importa `ProductionStatus` de `production.ts`), de modo que o ciclo exista só em tipos e seja apagado na compilação — nenhum import de runtime circular.

- [ ] **Step 2: Escrever os testes que falham**

`deviations-section.test.tsx`:

```ts
it('lista os desvios do lote com link', () => {
  render(<DeviationsSection order={{ ...order, deviations: [DEV] }} />);
  expect(screen.getByText('Desvios do lote')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'DV-2026-0001' }))
    .toHaveAttribute('href', '/desvios/dev-1');
  expect(screen.getByText('Aberto')).toBeInTheDocument();
  expect(screen.getByText('Alta')).toBeInTheDocument();
});

it('oferece abrir desvio já vinculado ao lote', () => {
  expect(screen.getByRole('link', { name: 'Abrir desvio' }))
    .toHaveAttribute('href', '/desvios?novo=1&orderId=order-1');
});

it('não renderiza nada quando o detalhe não traz desvios (COOK)', () => {
  const { container } = render(<DeviationsSection order={order} />);
  expect(container).toBeEmptyDOMElement();
});
```

`page.test.tsx` (acrescentar):

```ts
it('mostra a seção de desvios para ADMIN', /* order.deviations presente */);
it('não mostra a seção para COOK', /* role COOK e sem deviations */);
```

`modulos/page.test.tsx` (acrescentar):

```ts
it('mostra Desvios para ADMIN e navega para /desvios', () => {
  renderWithRole('ADMIN');
  fireEvent.click(screen.getByText('Desvios'));
  expect(mockPush).toHaveBeenCalledWith('/desvios');
});
it('mostra Desvios para CHEF', () => { renderWithRole('CHEF'); ... });
it('não mostra Desvios para COOK nem CASHIER', () => { ... });
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `npx jest --runTestsByPath "src/app/(admin)/producao/[id]/components/deviations-section.test.tsx" "src/app/(admin)/producao/[id]/page.test.tsx" src/app/modulos/page.test.tsx`
Expected: FAIL.

- [ ] **Step 4: Implementar**

`deviations-section.tsx`: `if (!order.deviations) return null;`; seção `Desvios do lote` com tabela/lista (código como link, requisito, gravidade, estado, aberto em) e link `Abrir desvio` (`h-11`) para `/desvios?novo=1&orderId=${order.id}`; texto vazio “Nenhum desvio registrado.” quando o array existe e está vazio.

`page.tsx`: montar `<DeviationsSection order={order} />` depois de `ControlsSection` (a seção se esconde sozinha quando o campo não vem, o que cobre COOK).

`modulos/page.tsx`: em `ADMIN` e `CHEF`, adicionar `{ title: 'Desvios', subtitle: 'Ocorrências', icon: '⚠️', href: '/desvios' }`.

- [ ] **Step 5: Rodar e ver passar**

Run: o comando do Step 3.

- [ ] **Step 6: Gates e commit**

Run: `npm test && npm run build`

```bash
git add src/types/production.ts "src/app/(admin)/producao/[id]" src/app/modulos
git commit -m "feat(desvios): seção no lote e card no menu"
```

---

## Fechamento da fase

- Backend: `npm test` (esperado ≥ 38 suítes / ≥ 380 testes) e `npm run build`; migração aplicada no banco de dev.
- Frontend: `npm test` (esperado ≥ 60 suítes / ≥ 380 testes) e `npm run build`.
- Review final do diff completo, correções, merge local em `main` nos dois repos e remoção dos worktrees (skill `finishing-a-development-branch`).
- Push dos dois repos ao final.
- Fora desta fase: movimentação de estoque, upload de evidência, notificação, abertura automática por rendimento — registrar como follow-up, não como pendência.
