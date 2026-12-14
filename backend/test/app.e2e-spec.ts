import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    // Exige um banco descartável em localhost antes de inicializar o AppModule.
    const uri = process.env.MONGODB_URI ?? '';
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/eduroom_e2e_[a-z\d]+$/i.test(uri)) {
      throw new Error('Configure MONGODB_URI para um banco local isolado eduroom_e2e_<identificador>.');
    }
    const { AppModule } = await import('../src/app.module.js');
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  it('GET /status informa que o servidor está ativo', () => {
    return request(app.getHttpServer())
      .get('/status')
      .expect(200)
      .expect('Status: Servidor Ativo!');
  });

  afterEach(async () => {
    await app?.close();
  });
});
