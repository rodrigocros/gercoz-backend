import * as fs from 'fs';
import * as path from 'path';
import { PrismaClient, YieldBasisKind } from '@prisma/client';

const CATALOG_CSV = path.join(
  __dirname,
  'data',
  'gastro-intelligence-fatores-rendimento-v1.0-catalogo.csv',
);

type CatalogRow = {
  id: string;
  categoria: string;
  alimento_pt_busca: string;
  descricao_original: string;
  metodo_pt: string;
  metodo_original: string;
  apresentacao_origem: string;
  tipo_fator: string;
  fator: string;
  rendimento_percentual: string;
  kg_saida_por_1kg_base: string;
  fator_com_residuos: string;
  n: string;
  incerteza: string;
  min_fator: string;
  max_fator: string;
  temp_centro_estudo_c: string;
  base_denominador: string;
  base_numerador: string;
  fonte: string;
  localizador: string;
  url: string;
  status: string;
  observacao: string;
};

const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
};

const loadCatalogRows = (): CatalogRow[] => {
  const text = fs.readFileSync(CATALOG_CSV, 'utf8').replace(/^\uFEFF/, '');
  const rows = parseCsv(text);
  const headerIndex = rows.findIndex(
    (row) => row[1] === 'id' && row[2] === 'categoria',
  );
  if (headerIndex < 0) {
    throw new Error('Cabeçalho do catálogo de rendimento não encontrado');
  }

  const header = rows[headerIndex].slice(1);
  const data = rows
    .slice(headerIndex + 1)
    .filter((row) => row.some((value) => value.trim() !== ''));

  return data.map((row) => {
    const values = row.slice(1);
    const record = {} as Record<string, string>;
    header.forEach((column, index) => {
      record[column] = (values[index] ?? '').trim();
    });
    return record as CatalogRow;
  });
};

const decimal = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed || trimmed === '-') return null;
  const normalized = trimmed.includes(',')
    ? trimmed.replace(/\./g, '').replace(',', '.')
    : trimmed;
  return Number.isFinite(Number(normalized)) ? normalized : null;
};

const decimalOr = (value: string, fallback = '0'): string =>
  decimal(value) ?? fallback;

const intOrNull = (value: string): number | null => {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  return Number.parseInt(trimmed, 10);
};

const unique = (values: string[]): string[] =>
  Array.from(new Set(values.filter((value) => value !== '')));

export async function seedYieldCatalog(prisma: PrismaClient) {
  const rows = loadCatalogRows();

  await prisma.yieldCatalogFactor.deleteMany();
  await prisma.yieldFoodCategory.deleteMany();
  await prisma.yieldFood.deleteMany();
  await prisma.yieldCategory.deleteMany();
  await prisma.yieldMethod.deleteMany();
  await prisma.yieldFactorType.deleteMany();
  await prisma.yieldSource.deleteMany();
  await prisma.yieldPresentation.deleteMany();
  await prisma.yieldBasis.deleteMany();
  await prisma.yieldCatalogStatus.deleteMany();

  const categoryNames = unique(rows.map((row) => row.categoria));
  const foodNames = unique(rows.map((row) => row.alimento_pt_busca));
  const methodNames = unique(rows.map((row) => row.metodo_pt));
  const factorTypeNames = unique(rows.map((row) => row.tipo_fator));
  const presentationNames = unique(rows.map((row) => row.apresentacao_origem));
  const statusNames = unique(rows.map((row) => row.status));
  const denominatorNames = unique(rows.map((row) => row.base_denominador));
  const numeratorNames = unique(rows.map((row) => row.base_numerador));

  const sourceUrls = new Map<string, string>();
  for (const row of rows) {
    if (!sourceUrls.get(row.fonte) && row.url) {
      sourceUrls.set(row.fonte, row.url);
    }
  }
  const sourceNames = unique(rows.map((row) => row.fonte));

  await prisma.yieldCategory.createMany({
    data: categoryNames.map((name) => ({ name })),
  });
  await prisma.yieldFood.createMany({
    data: foodNames.map((name) => ({ name })),
  });
  await prisma.yieldMethod.createMany({
    data: methodNames.map((name) => ({ name })),
  });
  await prisma.yieldFactorType.createMany({
    data: factorTypeNames.map((name) => ({ name })),
  });
  await prisma.yieldPresentation.createMany({
    data: presentationNames.map((name) => ({ name })),
  });
  await prisma.yieldCatalogStatus.createMany({
    data: statusNames.map((name) => ({ name })),
  });
  await prisma.yieldSource.createMany({
    data: sourceNames.map((name) => ({
      name,
      url: sourceUrls.get(name) ?? null,
    })),
  });
  await prisma.yieldBasis.createMany({
    data: [
      ...denominatorNames.map((name) => ({
        kind: YieldBasisKind.DENOMINATOR,
        name,
      })),
      ...numeratorNames.map((name) => ({
        kind: YieldBasisKind.NUMERATOR,
        name,
      })),
    ],
  });

  const [
    categories,
    foods,
    methods,
    factorTypes,
    presentations,
    statuses,
    sources,
    bases,
  ] = await Promise.all([
    prisma.yieldCategory.findMany(),
    prisma.yieldFood.findMany(),
    prisma.yieldMethod.findMany(),
    prisma.yieldFactorType.findMany(),
    prisma.yieldPresentation.findMany(),
    prisma.yieldCatalogStatus.findMany(),
    prisma.yieldSource.findMany(),
    prisma.yieldBasis.findMany(),
  ]);

  const byName = <T extends { id: string; name: string }>(items: T[]) =>
    new Map(items.map((item) => [item.name, item.id]));
  const categoryIds = byName(categories);
  const foodIds = byName(foods);
  const methodIds = byName(methods);
  const factorTypeIds = byName(factorTypes);
  const presentationIds = byName(presentations);
  const statusIds = byName(statuses);
  const sourceIds = byName(sources);
  const denominatorIds = new Map(
    bases
      .filter((basis) => basis.kind === YieldBasisKind.DENOMINATOR)
      .map((basis) => [basis.name, basis.id]),
  );
  const numeratorIds = new Map(
    bases
      .filter((basis) => basis.kind === YieldBasisKind.NUMERATOR)
      .map((basis) => [basis.name, basis.id]),
  );

  const foodCategoryPairs = new Map<string, { foodId: string; categoryId: string }>();
  for (const row of rows) {
    const foodId = foodIds.get(row.alimento_pt_busca);
    const categoryId = categoryIds.get(row.categoria);
    if (!foodId || !categoryId) {
      throw new Error(`Referência inválida na linha ${row.id}`);
    }
    foodCategoryPairs.set(`${foodId}:${categoryId}`, { foodId, categoryId });
  }
  await prisma.yieldFoodCategory.createMany({
    data: Array.from(foodCategoryPairs.values()),
  });

  const requiredId = (
    map: Map<string, string>,
    key: string,
    column: string,
    rowId: string,
  ): string => {
    const id = map.get(key);
    if (!id) {
      throw new Error(`Linha ${rowId}: valor desconhecido em ${column}: ${key}`);
    }
    return id;
  };

  const factorRows = rows.map((row) => ({
    id: row.id,
    categoryId: requiredId(categoryIds, row.categoria, 'categoria', row.id),
    foodId: requiredId(foodIds, row.alimento_pt_busca, 'alimento_pt_busca', row.id),
    descricaoOriginal: row.descricao_original,
    methodId: requiredId(methodIds, row.metodo_pt, 'metodo_pt', row.id),
    metodoOriginal: row.metodo_original,
    presentationId: requiredId(
      presentationIds,
      row.apresentacao_origem,
      'apresentacao_origem',
      row.id,
    ),
    factorTypeId: requiredId(factorTypeIds, row.tipo_fator, 'tipo_fator', row.id),
    fator: decimalOr(row.fator),
    rendimentoPercentual: decimalOr(row.rendimento_percentual),
    fatorComResiduos: decimal(row.fator_com_residuos),
    sampleSize: intOrNull(row.n),
    incerteza: row.incerteza || null,
    minFactor: decimal(row.min_fator),
    maxFactor: decimal(row.max_fator),
    tempCentroEstudoC: row.temp_centro_estudo_c || null,
    denominatorId: requiredId(
      denominatorIds,
      row.base_denominador,
      'base_denominador',
      row.id,
    ),
    numeratorId: requiredId(
      numeratorIds,
      row.base_numerador,
      'base_numerador',
      row.id,
    ),
    sourceId: requiredId(sourceIds, row.fonte, 'fonte', row.id),
    localizador: row.localizador || null,
    statusId: requiredId(statusIds, row.status, 'status', row.id),
    observacao: row.observacao || null,
    isManual: false,
  }));

  await prisma.yieldCatalogFactor.createMany({ data: factorRows });

  return {
    factors: factorRows.length,
    categories: categoryNames.length,
    foods: foodNames.length,
    methods: methodNames.length,
    factorTypes: factorTypeNames.length,
    sources: sourceNames.length,
    presentations: presentationNames.length,
    bases: denominatorNames.length + numeratorNames.length,
    statuses: statusNames.length,
  };
}
