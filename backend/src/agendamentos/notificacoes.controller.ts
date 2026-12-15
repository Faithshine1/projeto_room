import { createHash, timingSafeEqual } from 'node:crypto';
import { Controller, Get, Header, Headers, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificacoesService } from './notificacoes.service.js';

@Controller('notificacoes')
export class NotificacoesController {
  constructor(private readonly servico: NotificacoesService, private readonly config: ConfigService) {}

  @Get('processar')
  @Header('Cache-Control', 'no-store')
  processar(@Headers('authorization') autorizacao?: string) {
    const segredo = this.config.get<string>('CRON_SECRET');
    const hash = (valor: string) => createHash('sha256').update(valor).digest();
    if (!segredo || !autorizacao || !timingSafeEqual(hash(autorizacao), hash(`Bearer ${segredo}`))) {
      throw new UnauthorizedException();
    }
    return this.servico.processarPendentes();
  }
}
