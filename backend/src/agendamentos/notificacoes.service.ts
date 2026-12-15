import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { isEmail } from 'class-validator';
import { Model } from 'mongoose';
import { UsersService } from '../auth/users/users.service.js';
import { GmailSmtpService, type EmailReserva } from './gmail-smtp.service.js';
import { LimiteNotificacoesService } from './limite-notificacoes.service.js';
import { HORA_MS, tiposDeNotificacao, type EventoNotificacao, type TipoNotificacao } from './notificacao.js';
import { Agendamento, type AgendamentoDocument } from './schemas/agendamento.schema.js';

const POSSE_MS = 60_000;
const TENTATIVA_MS = 15 * 60_000;
const MAXIMO_POR_EXECUCAO = 40;
const ORCAMENTO_CRON_MS = 45_000;
const URL_EDUROOM = 'https://projeto-room-n7ep.vercel.app/';

@Injectable()
export class NotificacoesService {
  private readonly logger = new Logger(NotificacoesService.name);

  constructor(
    @InjectModel(Agendamento.name) private readonly reservas: Model<AgendamentoDocument>,
    private readonly usuarios: UsersService,
    private readonly gmail: GmailSmtpService,
    private readonly limites: LimiteNotificacoesService,
    private readonly config: ConfigService,
  ) {}

  habilitado(): boolean {
    return this.gmail.habilitado();
  }

  async aposReserva(id: string, tipo: TipoNotificacao): Promise<void> {
    try {
      await this.processarUma(tipo, id);
    } catch {
      this.logger.warn('A reserva foi gravada. A notificação ficou para processamento posterior.');
    }
  }

  async processarPendentes(): Promise<{ processadas: number }> {
    if (!this.habilitado()) return { processadas: 0 };
    const limite = Date.now() + ORCAMENTO_CRON_MS;
    await Promise.all(tiposDeNotificacao.map(tipo => this.encerrarAntigas(tipo)));
    let processadas = 0;
    while (processadas < MAXIMO_POR_EXECUCAO && Date.now() < limite) {
      let houveTrabalho = false;
      for (const tipo of tiposDeNotificacao) {
        if (processadas >= MAXIMO_POR_EXECUCAO || Date.now() >= limite) break;
        if (await this.processarUma(tipo)) {
          houveTrabalho = true;
          processadas++;
        }
      }
      if (!houveTrabalho) break;
    }
    return { processadas };
  }

  private async encerrarAntigas(tipo: TipoNotificacao): Promise<void> {
    const caminho = `notificacoes.${tipo}`;
    const estado = `${caminho}.estado`;
    const agora = new Date();
    await Promise.all([
      this.reservas.updateMany(
        { [estado]: { $in: ['pendente', 'reservado'] }, [`${caminho}.expiraEm`]: { $lte: agora } },
        { $set: { [estado]: 'expirado' }, $unset: { [`${caminho}.posse`]: 1 } },
        { timestamps: false },
      ).exec(),
      // Uma função encerrada durante o SMTP pode já ter entregue a mensagem ao Gmail.
      this.reservas.updateMany(
        { [estado]: 'enviando', [`${caminho}.disponivelEm`]: { $lte: agora } },
        { $set: { [estado]: 'incerto' }, $unset: { [`${caminho}.posse`]: 1 } },
        { timestamps: false },
      ).exec(),
    ]);
  }

  private async processarUma(tipo: TipoNotificacao, id?: string): Promise<boolean> {
    if (!this.habilitado()) return false;
    const caminho = `notificacoes.${tipo}`;
    const estado = `${caminho}.estado`;
    const disponivel = `${caminho}.disponivelEm`;
    const expiracao = `${caminho}.expiraEm`;
    const campoPosse = `${caminho}.posse`;
    const agora = new Date();
    const posse = randomUUID();
    const reserva = await this.reservas.findOneAndUpdate(
      {
        ...(id ? { _id: id } : {}),
        [estado]: { $in: ['pendente', 'reservado'] },
        [disponivel]: { $lte: agora },
        [expiracao]: { $gt: agora },
      },
      { $set: { [estado]: 'reservado', [campoPosse]: posse, [disponivel]: new Date(+agora + POSSE_MS) } },
      { returnDocument: 'after', sort: { [disponivel]: 1 }, timestamps: false },
    ).exec();
    if (!reserva) return false;

    const registro = { _id: reserva._id, [campoPosse]: posse };
    const finalizar = (status: EventoNotificacao['estado'], espera = 0) => this.reservas.updateOne(
      registro,
      { $set: { [estado]: status, [disponivel]: new Date(Date.now() + espera) }, $unset: { [campoPosse]: 1 } },
      { timestamps: false },
    ).exec();

    if (reserva.status === 'REJEITADO') {
      await finalizar('expirado');
      return true;
    }

    const email = await this.mensagem(reserva, tipo);
    if (!email) {
      await finalizar('pendente', HORA_MS);
      return true;
    }
    if (!(await this.limites.reservarEnvio(email.para))) {
      await finalizar('pendente', HORA_MS);
      return true;
    }

    // O estado anterior ao SMTP distingue uma posse recuperável de uma entrega incerta.
    const preparado = await this.reservas.updateOne(
      { ...registro, [estado]: 'reservado', [expiracao]: { $gt: new Date() }, status: { $ne: 'REJEITADO' } },
      { $set: { [estado]: 'enviando', [disponivel]: new Date(Date.now() + POSSE_MS) } },
      { timestamps: false },
    ).exec();
    if (!preparado.matchedCount) return true;

    const resultado = await this.gmail.enviar(email);
    if (resultado === 'repetir') await finalizar('pendente', TENTATIVA_MS);
    else await finalizar(resultado);
    return true;
  }

  private async mensagem(reserva: AgendamentoDocument, tipo: TipoNotificacao): Promise<EmailReserva | null> {
    const gestor = tipo === 'solicitacao';
    const para = gestor
      ? this.config.get<string>('NOTIFICACOES_GESTOR_EMAIL')
      : reserva.professorId && await this.usuarios.buscarEmailNotificacoes(reserva.professorId);
    if (!para || !isEmail(para.trim())) return null;

    const [ano, mes, dia] = reserva.data.split('-');
    const horario = reserva.horaFim ? `${reserva.hora} às ${reserva.horaFim}` : reserva.hora;
    const situacao = reserva.status === 'APROVADO' ? 'Aprovada' : 'Pendente';
    return {
      para: para.trim(),
      assunto: gestor ? "Solicitação de reserva | EduRoom's" : "Reserva aprovada | EduRoom's",
      chave: `edurooms-${reserva._id}-${tipo}`,
      texto: [
        `Solicitante: ${reserva.professor}`,
        `Sala: ${reserva.sala}`,
        `Data: ${dia}/${mes}/${ano}`,
        `Horário: ${horario}`,
        `Situação: ${situacao}`,
        '',
        `EduRoom's: ${URL_EDUROOM}`,
      ].join('\n'),
    };
  }
}
