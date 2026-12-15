import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Agendamento, type AgendamentoDocument } from './schemas/agendamento.schema.js';
import { DIA_MS, HORA_MS } from './notificacao.js';

interface RegistroLimites {
  _id: string;
  envios: { id: string; destinatario: string; em: Date }[];
}

@Injectable()
export class LimiteNotificacoesService {
  constructor(@InjectModel(Agendamento.name) private readonly reservas: Model<AgendamentoDocument>) {}

  async reservarEnvio(email: string, agora = new Date()): Promise<boolean> {
    const limites = this.reservas.db.collection<RegistroLimites>('notificacoes_limites');
    const id = randomUUID();
    const [usuario, dominio] = email.trim().toLowerCase().split('@');
    // Endereços Gmail com pontos ou sufixo "+tag" entregam na mesma caixa.
    const destinatario = dominio === 'gmail.com' || dominio === 'googlemail.com'
      ? `${usuario.split('+')[0].replace(/\./g, '')}@gmail.com`
      : `${usuario}@${dominio}`;
    const filtro = { _id: 'gmail-smtp' };
    const atualizacao = [
      { $set: { envios: { $filter: {
        input: { $ifNull: ['$envios', []] },
        as: 'envio',
        cond: { $gt: ['$$envio.em', new Date(+agora - DIA_MS)] },
      } } } },
      // As duas janelas são verificadas na mesma escrita, compartilhada por todas as funções.
      { $set: { envios: { $cond: [
        { $and: [
          { $lt: [{ $size: '$envios' }, 100] },
          { $lt: [{ $size: { $filter: {
            input: '$envios',
            as: 'envio',
            cond: { $and: [
              { $eq: ['$$envio.destinatario', { $literal: destinatario }] },
              { $gt: ['$$envio.em', new Date(+agora - HORA_MS)] },
            ] },
          } } }, 20] },
        ] },
        { $concatArrays: ['$envios', [{ id, destinatario: { $literal: destinatario }, em: agora }]] },
        '$envios',
      ] } } },
    ];
    const atualizar = (upsert: boolean) => limites.findOneAndUpdate(
      filtro, atualizacao, { upsert, returnDocument: 'after' },
    );
    const resultado = await atualizar(true).catch((erro: unknown) => {
      // Duas instâncias podem disputar a criação do documento único no primeiro uso.
      if (erro instanceof Error && 'code' in erro && erro.code === 11000) return atualizar(false);
      throw erro;
    });
    return resultado?.envios.some(envio => envio.id === id) ?? false;
  }
}
