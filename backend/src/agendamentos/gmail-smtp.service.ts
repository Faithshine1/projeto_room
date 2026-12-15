import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';

export interface EmailReserva {
  para: string;
  assunto: string;
  texto: string;
  chave: string;
}

export type ResultadoSmtp = 'aceito' | 'repetir' | 'recusado' | 'incerto';
const REMETENTE = 'suporte.edurooms@gmail.com';

@Injectable()
export class GmailSmtpService {
  constructor(private readonly config: ConfigService) {}

  habilitado(): boolean {
    return this.config.get<string>('NOTIFICACOES_ATIVAS') === 'true' &&
      Boolean(this.config.get<string>('GMAIL_SMTP_APP_PASSWORD')?.trim());
  }

  async enviar(email: EmailReserva): Promise<ResultadoSmtp> {
    if (!this.habilitado()) return 'repetir';
    const transporte = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: REMETENTE, pass: this.config.get<string>('GMAIL_SMTP_APP_PASSWORD')!.replace(/\s+/g, '') },
      connectionTimeout: 3_000,
      greetingTimeout: 3_000,
      socketTimeout: 4_000,
    });

    try {
      const resultado = await transporte.sendMail({
        from: { name: "EduRoom's", address: REMETENTE },
        replyTo: REMETENTE,
        to: email.para,
        subject: email.assunto,
        text: email.texto,
        messageId: `<${email.chave}@projeto-room-n7ep.vercel.app>`,
      });
      return resultado.accepted.length ? 'aceito' : 'recusado';
    } catch (erro: unknown) {
      const falha = erro as { responseCode?: number; command?: string } | undefined;
      if (falha?.responseCode && falha.responseCode >= 400 && falha.responseCode < 600) {
        return falha.responseCode < 500 || falha.command?.startsWith('AUTH') ? 'repetir' : 'recusado';
      }
      // Uma desconexão sem resposta SMTP pode ocorrer depois de o Gmail aceitar o e-mail.
      return 'incerto';
    } finally {
      transporte.close();
    }
  }
}
