import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { AuthModule } from '../auth/auth.module.js';
import { AgendamentosController } from './agendamentos.controller.js';
import { AgendamentosService } from './agendamentos.service.js';
import { GmailSmtpService } from './gmail-smtp.service.js';
import { LimiteNotificacoesService } from './limite-notificacoes.service.js';
import { NotificacoesController } from './notificacoes.controller.js';
import { NotificacoesService } from './notificacoes.service.js';
import {
  Agendamento,
  AgendamentoSchema,
} from './schemas/agendamento.schema.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Agendamento.name, schema: AgendamentoSchema },
    ]),
  ],
  controllers: [AgendamentosController, NotificacoesController],
  providers: [AgendamentosService, GmailSmtpService, LimiteNotificacoesService, NotificacoesService],
  exports: [AgendamentosService],
})
export class AgendamentosModule {}
