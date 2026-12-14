import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from './../src/app.module';

interface Empresa {
  id: string;
  nome: string;
  role: string;
}

interface LoginResponse {
  partialToken: string;
  empresas: Empresa[];
}

interface SelectEmpresaResponse {
  accessToken: string;
  refreshToken: string;
}

interface Ingredient {
  id: string;
  name: string;
  costPrice: unknown;
  stock: unknown;
  minStock: unknown;
}

describe('Contrato numérico de Decimal (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('expõe costPrice como number no pipeline HTTP real (login → select-empresa → GET /ingredients)', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'admin@demo.com', password: 'admin123' })
      .expect(200);

    const loginBody = loginRes.body as LoginResponse;
    expect(loginBody.partialToken).toBeTruthy();
    expect(loginBody.empresas.length).toBeGreaterThan(0);

    const portela = loginBody.empresas.find((empresa) => empresa.nome === 'Portela');
    expect(portela).toBeDefined();

    const selectRes = await request(app.getHttpServer())
      .post('/auth/select-empresa')
      .set('Authorization', `Bearer ${loginBody.partialToken}`)
      .send({ restaurantId: portela!.id })
      .expect(200);

    const selectBody = selectRes.body as SelectEmpresaResponse;
    expect(selectBody.accessToken).toBeTruthy();

    const ingredientsRes = await request(app.getHttpServer())
      .get('/ingredients')
      .set('Authorization', `Bearer ${selectBody.accessToken}`)
      .expect(200);

    const ingredients = ingredientsRes.body as Ingredient[];
    expect(Array.isArray(ingredients)).toBe(true);
    expect(ingredients.length).toBeGreaterThan(0);

    for (const ingredient of ingredients) {
      expect(typeof ingredient.costPrice).toBe('number');
    }
  });
});
