import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Connection } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AgendamentosService } from '../src/agendamentos/agendamentos.service.js';
import { GmailSmtpService, type EmailReserva, type ResultadoSmtp } from '../src/agendamentos/gmail-smtp.service.js';
import { LimiteNotificacoesService } from '../src/agendamentos/limite-notificacoes.service.js';
import { DIA_MS, HORA_MS } from '../src/agendamentos/notificacao.js';
import { NotificacoesService } from '../src/agendamentos/notificacoes.service.js';
import { UsersService } from '../src/auth/users/users.service.js';

describe('Notificações de reservas em banco isolado', () => {
  let app: INestApplication<App>;
  let banco: Connection;
  let notificacoes: NotificacoesService;
  let limites: LimiteNotificacoesService;
  let agendamentos: AgendamentosService;
  let habilitado = true;
  const senha = 'SenhaSintetica2026!';
  const professorDemo = 'djulie.fortenele@edurooms.com';
  const gestorDemo = 'julian.sales@gestor.br';
  const professorAvisos = 'professor@example.test';
  const gestorAvisos = 'gestor@example.test';
  const cronSecret = 'somente-teste-local-cron-notificacoes';
  const enviar = vi.fn<(email: EmailReserva) => Promise<ResultadoSmtp>>();
  const padrao = { sala: 'Sala teste', data: '2030-01-07', hora: '08:30', horaFim: '11:30' };

  beforeAll(async () => {
    // Exige loopback e nome descartável antes de carregar a configuração da aplicação.
    if (!/^mongodb:\/\/127\.0\.0\.1:\d+\/eduroom_e2e_[a-z\d]+$/i.test(process.env.MONGODB_URI ?? '')) {
      throw new Error('Use um banco eduroom_e2e_<identificador> isolado em localhost.');
    }
    vi.stubEnv('NOTIFICACOES_GESTOR_EMAIL', gestorAvisos);
    vi.stubEnv('DEMO_ACCESS_ENABLED', 'true');
    vi.stubEnv('CRON_SECRET', cronSecret);
    const { AppModule } = await import('../src/app.module.js');
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      // O teste nunca instancia um transporte que possa falar com o Gmail.
      .overrideProvider(GmailSmtpService).useValue({ habilitado: () => habilitado, enviar })
      .compile();
    app = modulo.createNestApplication();
    await app.init();
    banco = modulo.get(getConnectionToken());
    notificacoes = modulo.get(NotificacoesService);
    limites = modulo.get(LimiteNotificacoesService);
    agendamentos = modulo.get(AgendamentosService);
    const usuarios = modulo.get(UsersService);
    const docente = await usuarios.criar({ nome: 'Docente fictício', email: professorDemo, password: senha }, 'PROFESSOR');
    await usuarios.criar({ nome: 'Gestor fictício', email: gestorDemo, password: senha }, 'GESTOR');
    await banco.collection('usuarios').updateOne(
      { email: docente.email }, { $set: { emailNotificacoes: professorAvisos } },
    );
  });

  beforeEach(async () => {
    habilitado = true;
    enviar.mockReset().mockResolvedValue('aceito');
    await Promise.all([
      banco.collection('notificacoes_limites').deleteMany({}),
      banco.collection('agendamentos').deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it.each(['normal', 'demonstracao'])('envia uma vez por etapa no acesso %s', async acesso => {
    const api = request(app.getHttpServer());
    const login = async (perfil: 'professor' | 'gestor') => {
      const resposta = acesso === 'normal'
        ? await api.post('/auth/login').send({ email: perfil === 'professor' ? professorDemo : gestorDemo, password: senha })
        : await api.post('/auth/demonstracao/' + perfil.toUpperCase());
      expect(resposta.status).toBe(201);
      return resposta.body.token as string;
    };
    const professor = await login('professor');
    const gestor = await login('gestor');
    const criacao = await api.post('/agendamentos').set('Authorization', 'Bearer ' + professor).send(padrao).expect(201);
    const id = criacao.body.dados.id as string;
    expect(criacao.body.dados.notificacoes).toBeUndefined();
    await api.patch(`/agendamentos/${id}/aprovar`).set('Authorization', 'Bearer ' + gestor).expect(200);
    await api.patch(`/agendamentos/${id}/aprovar`).set('Authorization', 'Bearer ' + gestor).expect(409);
    const estados = await Promise.all([notificacoes.processarPendentes(), notificacoes.processarPendentes()]);
    expect(estados).toEqual([{ processadas: 0 }, { processadas: 0 }]);
    expect(enviar.mock.calls.map(([email]) => email.para)).toEqual([gestorAvisos, professorAvisos]);
    expect(enviar.mock.calls[1][0].texto).toContain('Horário: 08:30 às 11:30');
    expect(enviar.mock.calls[1][0].texto).toContain('Solicitante: Docente fictício');
    expect(enviar.mock.calls[1][0].texto).toContain('Situação: Aprovada');
    expect(enviar.mock.calls[1][0].texto).toContain('https://projeto-room-n7ep.vercel.app/');
  });

  it('aplica atomicamente 20 por destinatário e 100 no total em janelas móveis', async () => {
    const agora = new Date();
    const primeiraHora = await Promise.all(Array.from({ length: 30 }, (_, i) =>
      limites.reservarEnvio(i % 2 ? 'docente-teste@gmail.com' : 'd.ocente-teste+turno@googlemail.com', agora)
    ));
    expect(primeiraHora.filter(Boolean)).toHaveLength(20);
    const demais = await Promise.all(Array.from({ length: 105 }, (_, i) => limites.reservarEnvio(`p${i}@example.test`, agora)));
    expect(demais.filter(Boolean)).toHaveLength(80);
    expect(await limites.reservarEnvio('docente-teste@gmail.com', new Date(+agora + HORA_MS))).toBe(false);
    expect(await limites.reservarEnvio('docente-teste@gmail.com', new Date(+agora + DIA_MS))).toBe(true);
  });

  it('respeita a quota na fila sem bloquear a criação e recupera após liberar a janela', async () => {
    const doc = await banco.collection('usuarios').findOne({ email: professorDemo });
    const docente = { id: String(doc!._id), nome: 'Docente fictício', perfil: 'PROFESSOR' } as const;
    await Promise.all(Array.from({ length: 20 }, () => limites.reservarEnvio(gestorAvisos)));
    const criada = await agendamentos.criar(padrao, docente);
    expect(criada.dados.status).toBe('PENDENTE');
    expect(enviar).not.toHaveBeenCalled();

    await banco.collection('notificacoes_limites').updateOne({}, { $set: { 'envios.$[].em': new Date(Date.now() - HORA_MS - 1_000) } });
    await banco.collection('agendamentos').updateOne({}, { $set: { 'notificacoes.solicitacao.disponivelEm': new Date(0) } });
    await Promise.all([notificacoes.processarPendentes(), notificacoes.processarPendentes()]);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it('recupera falhas explícitas mesmo após aprovação, sem repetir resultado incerto', async () => {
    const doc = await banco.collection('usuarios').findOne({ email: professorDemo });
    const docente = { id: String(doc!._id), nome: 'Docente fictício', perfil: 'PROFESSOR' } as const;
    enviar.mockResolvedValueOnce('repetir').mockResolvedValueOnce('incerto');
    const criada = await agendamentos.criar(padrao, docente);
    await agendamentos.aprovar(criada.dados.id);
    await banco.collection('agendamentos').updateOne({}, { $set: { 'notificacoes.solicitacao.disponivelEm': new Date(0) } });

    await request(app.getHttpServer()).get('/notificacoes/processar').expect(401);
    await request(app.getHttpServer()).get('/notificacoes/processar')
      .set('Authorization', 'Bearer ' + cronSecret).expect(200);
    await notificacoes.processarPendentes();
    expect(enviar.mock.calls.map(([email]) => email.para)).toEqual([gestorAvisos, professorAvisos, gestorAvisos]);
    expect(enviar.mock.calls[2][0].texto).toContain('Situação: Aprovada');
    const reserva = await banco.collection('agendamentos').findOne({});
    expect(reserva?.notificacoes.aprovacao.estado).toBe('incerto');
  });

  it('encerra eventos vencidos e estados de envio interrompido sem tentar novamente', async () => {
    await banco.collection('agendamentos').insertMany([
      { ...padrao, status: 'PENDENTE', notificacoes: { solicitacao: {
        estado: 'pendente', disponivelEm: new Date(0), expiraEm: new Date(1),
      } } },
      { ...padrao, status: 'APROVADO', notificacoes: { aprovacao: {
        estado: 'enviando', disponivelEm: new Date(0), expiraEm: new Date(Date.now() + HORA_MS),
      } } },
    ]);
    await notificacoes.processarPendentes();
    expect(enviar).not.toHaveBeenCalled();
    expect((await banco.collection('agendamentos').findOne({ status: 'PENDENTE' }))?.notificacoes.solicitacao.estado).toBe('expirado');
    expect((await banco.collection('agendamentos').findOne({ status: 'APROVADO' }))?.notificacoes.aprovacao.estado).toBe('incerto');
  });

  it('não acumula notificações quando o envio está desabilitado', async () => {
    habilitado = false;
    const docente = { id: 'professor-teste', nome: 'Docente fictício', perfil: 'PROFESSOR' } as const;
    const criada = await agendamentos.criar(padrao, docente);
    await agendamentos.aprovar(criada.dados.id);
    const reserva = await banco.collection('agendamentos').findOne({});
    expect(reserva?.status).toBe('APROVADO');
    expect(reserva?.notificacoes).toBeUndefined();
    expect(enviar).not.toHaveBeenCalled();
  });
});
