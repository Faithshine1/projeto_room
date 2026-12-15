import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';

import type { UsuarioLogado } from '../auth/guards/jwt-auth.guard.js';
import { novoEventoNotificacao } from './notificacao.js';
import { NotificacoesService } from './notificacoes.service.js';

import {
  Agendamento,
  AgendamentoDocument,
  StatusAgendamento,
} from './schemas/agendamento.schema.js';

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

@Injectable()
export class AgendamentosService {
  constructor(
    @InjectModel(Agendamento.name)
    private readonly agendamentoModel: Model<AgendamentoDocument>,
    private readonly notificacoes?: NotificacoesService,
  ) {}
  private paraMinutos(hora: string): number {
    const [h, m] = hora.split(':').map(Number);
    return h * 60 + m;
  }
  private paraDto(a: AgendamentoDocument) {
    return {
      id: a._id.toString(),
      sala: a.sala,
      materia: a.materia,
      dia: a.dia,
      data: a.data,
      hora: a.hora,
      status: a.status,
      professor: a.professor,
      professorId: a.professorId,
      criadaEm: a.criadaEm,
      horaFim: a.horaFim,
      diaInteiro: a.diaInteiro,
    };
  }

  // Aceita só ids no formato do MongoDB (24 caracteres hexadecimais)
  private validarId(id: string) {
    if (!/^[a-f\d]{24}$/i.test(id)) {
      throw new BadRequestException('ID do agendamento inválido.');
    }
  }

  async listar() {
    const lista = await this.agendamentoModel
      .find()
      .sort({ data: 1, hora: 1 })
      .exec();

    return lista.map((a) => this.paraDto(a));
  }

  // Só as reservas do usuário logado
  async listarMinhas(usuario: UsuarioLogado) {
    const lista = await this.agendamentoModel
      .find({ professorId: usuario.id })
      .sort({ data: 1, hora: 1 })
      .exec();

    return lista.map((a) => this.paraDto(a));
  }

  async criar(
    dados: {
      sala?: string;
      data?: string;
      hora?: string;
      horaFim?: string;
      diaInteiro?: boolean;
      materia?: string;
    },
    usuario: UsuarioLogado,
  ) {
    const sala = String(dados?.sala ?? '').trim();
    const data = String(dados?.data ?? '').trim();
    const hora = String(dados?.hora ?? '').trim();

    if (!sala) {
      throw new BadRequestException('Informe a sala.');
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      throw new BadRequestException('Data inválida. Use o formato AAAA-MM-DD.');
    }

    const formatoHora = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    const horaFim = dados?.horaFim == null ? undefined : String(dados.horaFim).trim();
    const diaInteiro = dados?.diaInteiro === true;

    if (!formatoHora.test(hora) ||
      (horaFim !== undefined && !formatoHora.test(horaFim) && horaFim !== '24:00')) {
      throw new BadRequestException('Hora inválida. Use o formato HH:MM.');
    }

    if ((dados?.diaInteiro !== undefined && typeof dados.diaInteiro !== 'boolean') ||
      (diaInteiro && (hora !== '07:30' || horaFim !== '17:30'))) {
      throw new BadRequestException('O dia inteiro exige o intervalo de 07:30 a 17:30.');
    }

    const inicio = this.paraMinutos(hora);
    const fim = horaFim ? this.paraMinutos(horaFim) : inicio + 60;
    if (fim <= inicio || fim > 1440) {
      throw new BadRequestException('O horário final deve ser posterior ao inicial e estar na mesma data.');
    }

    const [ano, mes, dia] = data.split('-').map(Number);
    const dataLocal = new Date(ano, mes - 1, dia);

    if (
      dataLocal.getFullYear() !== ano ||
      dataLocal.getMonth() !== mes - 1 ||
      dataLocal.getDate() !== dia
    ) {
      throw new BadRequestException('Essa data não existe.');
    }

    // Registros antigos não têm minutos indexados e, sem hora final, ocupam uma hora.
    const reservasAntigas = await this.agendamentoModel
      .find({ sala, data, status: { $ne: 'REJEITADO' }, minutosOcupados: { $exists: false } })
      .select('hora horaFim').lean().exec();

    if (reservasAntigas.some((reserva) => {
      const inicioExistente = this.paraMinutos(reserva.hora);
      const fimExistente = reserva.horaFim ? this.paraMinutos(reserva.horaFim) : inicioExistente + 60;
      return inicio < fimExistente && inicioExistente < fim;
    })) {
      throw new ConflictException(
        'Esse horário já está reservado para essa sala.',
      );
    }

    // O índice decide atomicamente qual solicitação simultânea pode ocupar o intervalo.
    await this.agendamentoModel.init();
    const minutosOcupados = Array.from({ length: fim - inicio }, (_, indice) => inicio + indice);
    const notificar = usuario.perfil === 'PROFESSOR' && this.notificacoes?.habilitado();
    const criado = await this.agendamentoModel.create({
      sala,
      data,
      hora,
      horaFim,
      diaInteiro,
      minutosOcupados,
      materia: String(dados?.materia ?? '').trim() || 'Agendado',
      dia: DIAS[dataLocal.getDay()],
      // Professor e id vêm do token, nunca do que o cliente enviar
      professor: usuario.nome,
      professorId: usuario.id,
      status: 'PENDENTE',
      ...(notificar ? { notificacoes: { solicitacao: novoEventoNotificacao() } } : {}),
    }).catch((erro: unknown) => {
      if (erro instanceof Error && 'code' in erro && erro.code === 11000) {
        throw new ConflictException('Esse horário já está reservado para essa sala.');
      }
      throw erro;
    });

    if (notificar) await this.notificacoes?.aposReserva(criado._id.toString(), 'solicitacao');

    return {
      message: 'Solicitação enviada! Aguardando aprovação do administrador.',
      dados: this.paraDto(criado),
    };
  }

  private async alterarStatus(id: string, status: StatusAgendamento) {
    this.validarId(id);

    const notificar = status === 'APROVADO' && this.notificacoes?.habilitado();
    // A recusa libera os minutos na mesma operação que muda o status.
    const alteracao = status === 'REJEITADO'
      ? { $set: { status }, $unset: { minutosOcupados: 1 } }
      : { $set: { status, ...(notificar ? { 'notificacoes.aprovacao': novoEventoNotificacao() } : {}) } };
    const agendamento = await this.agendamentoModel
      .findOneAndUpdate({ _id: id, status: 'PENDENTE' }, alteracao, { returnDocument: 'after' })
      .exec();

    if (!agendamento) {
      if (!(await this.agendamentoModel.exists({ _id: id }).exec())) {
        throw new NotFoundException('Agendamento não encontrado.');
      }
      throw new ConflictException('Esta reserva já foi analisada.');
    }

    if (notificar) await this.notificacoes?.aposReserva(id, 'aprovacao');

    return {
      message:
        status === 'APROVADO'
          ? 'Reserva aprovada!'
          : 'Reserva recusada!',
      dados: this.paraDto(agendamento),
    };
  }

  aprovar(id: string) {
    return this.alterarStatus(id, 'APROVADO');
  }

  recusar(id: string) {
    return this.alterarStatus(id, 'REJEITADO');
  }

  // Professor só remove a própria reserva; GESTOR remove qualquer uma
  async remover(id: string, usuario: UsuarioLogado) {
    this.validarId(id);

    const existente = await this.agendamentoModel.findById(id).exec();

    if (!existente) {
      throw new NotFoundException('Agendamento não encontrado.');
    }

    if (usuario.perfil !== 'GESTOR' && existente.professorId !== usuario.id) {
      throw new ForbiddenException('Você só pode remover as suas reservas.');
    }

    const removido = await this.agendamentoModel.findByIdAndDelete(id).exec();

    if (!removido) {
      throw new NotFoundException('Agendamento não encontrado.');
    }

    return {
      message: 'Agendamento removido com sucesso!',
      dados: this.paraDto(removido),
    };
  }

  // Remove todas as reservas do usuário logado
  async removerMinhas(usuario: UsuarioLogado) {
    const resultado = await this.agendamentoModel
      .deleteMany({ professorId: usuario.id })
      .exec();

    return {
      message: 'Suas reservas foram removidas!',
      total: resultado.deletedCount,
    };
  }

  async removerTodos() {
    const resultado = await this.agendamentoModel.deleteMany({}).exec();

    return {
      message: 'Todos os agendamentos foram removidos!',
      total: resultado.deletedCount,
    };
  }
}
