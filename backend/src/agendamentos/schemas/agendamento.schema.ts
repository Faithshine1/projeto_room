import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes } from 'mongoose';
import { tiposDeNotificacao, type EventoNotificacao, type TipoNotificacao } from '../notificacao.js';

export type AgendamentoDocument = HydratedDocument<Agendamento>;

export type StatusAgendamento = 'PENDENTE' | 'APROVADO' | 'REJEITADO';

@Schema({ timestamps: true, collection: 'agendamentos' })
export class Agendamento {
  @Prop({ required: true, trim: true })
  sala: string;

  @Prop({ default: 'Agendado' })
  materia: string;

  // Dia da semana por extenso (Segunda, Terça...)
  @Prop({ required: true })
  dia: string;

  // Formato AAAA-MM-DD
  @Prop({ required: true })
  data: string;

  // Formato HH:MM
  @Prop({ required: true })
  hora: string;
  // Horário final da reserva (HH:MM)
  // Opcional para manter compatibilidade com reservas antigas
  @Prop()
  horaFim?: string;

  @Prop()
  diaInteiro?: boolean;

  @Prop({ type: [Number], default: undefined })
  minutosOcupados?: number[];
  // Toda reserva nasce PENDENTE e só o admin muda isso
  @Prop({
    required: true,
    enum: ['PENDENTE', 'APROVADO', 'REJEITADO'],
    default: 'PENDENTE',
  })
  status: string;

  @Prop({ default: 'Professor' })
  professor: string;

  // Id do usuário que fez a reserva (vem do token, nunca do cliente)
  @Prop()
  professorId?: string;

  // No máximo um evento por etapa da reserva, invisível nas respostas da API.
  @Prop({ type: SchemaTypes.Mixed, select: false })
  notificacoes?: Partial<Record<TipoNotificacao, EventoNotificacao>>;

  @Prop({ default: () => new Date().toISOString() })
  criadaEm: string;
}

export const AgendamentoSchema = SchemaFactory.createForClass(Agendamento);

// Garante exclusividade por minuto mesmo quando duas instâncias recebem solicitações simultâneas.
AgendamentoSchema.index(
  { sala: 1, data: 1, minutosOcupados: 1 },
  { unique: true, partialFilterExpression: { minutosOcupados: { $exists: true } } },
);

for (const tipo of tiposDeNotificacao) {
  const campo = `notificacoes.${tipo}`;
  AgendamentoSchema.index({
    [`${campo}.estado`]: 1,
    [`${campo}.disponivelEm`]: 1,
  }, {
    partialFilterExpression: { [`${campo}.estado`]: { $exists: true } },
  });
}
