import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GmailSmtpService } from './gmail-smtp.service.js';

const mensagem = {
  para: 'docente@example.test',
  assunto: 'Reserva de teste',
  texto: 'Solicitação fictícia',
  chave: 'reserva-teste',
};

function simularSmtp() {
  const enviar = vi.fn();
  const fechar = vi.fn();
  // O mock é instalado antes de chamar o serviço. Nenhuma conexão SMTP é aberta.
  const criar = vi.spyOn(nodemailer, 'createTransport').mockImplementation(() =>
    ({ sendMail: enviar, close: fechar } as unknown as ReturnType<typeof nodemailer.createTransport>),
  );
  return { enviar, fechar, criar };
}

describe('Gmail SMTP', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('permanece desativado mesmo com senha configurada sem autorização de envio', async () => {
    const { criar } = simularSmtp();
    vi.stubEnv('NOTIFICACOES_ATIVAS', undefined);
    vi.stubEnv('GMAIL_SMTP_APP_PASSWORD', 'senha-sintetica');
    const gmail = new GmailSmtpService(new ConfigService());
    expect(gmail.habilitado()).toBe(false);
    await expect(gmail.enviar(mensagem)).resolves.toBe('repetir');
    expect(criar).not.toHaveBeenCalled();
  });

  it('usa STARTTLS obrigatório, remetente de suporte e Reply-To', async () => {
    const { criar, enviar, fechar } = simularSmtp();
    enviar.mockResolvedValue({ accepted: [mensagem.para] });
    vi.stubEnv('NOTIFICACOES_ATIVAS', 'true');
    vi.stubEnv('GMAIL_SMTP_APP_PASSWORD', 'senha-sintetica');
    const gmail = new GmailSmtpService(new ConfigService());
    await expect(gmail.enviar(mensagem)).resolves.toBe('aceito');
    expect(criar).toHaveBeenCalledWith(expect.objectContaining({
      host: 'smtp.gmail.com', port: 587, requireTLS: true,
    }));
    expect(enviar).toHaveBeenCalledWith(expect.objectContaining({
      from: { name: "EduRoom's", address: 'suporte.edurooms@gmail.com' },
      replyTo: 'suporte.edurooms@gmail.com',
      to: mensagem.para,
    }));
    expect(fechar).toHaveBeenCalledOnce();
  });

  it('distingue recusa SMTP temporária de interrupção sem confirmação', async () => {
    const { enviar } = simularSmtp();
    enviar.mockRejectedValueOnce({ responseCode: 451 }).mockRejectedValueOnce({ code: 'ECONNRESET' });
    vi.stubEnv('NOTIFICACOES_ATIVAS', 'true');
    vi.stubEnv('GMAIL_SMTP_APP_PASSWORD', 'senha-sintetica');
    const gmail = new GmailSmtpService(new ConfigService());
    await expect(gmail.enviar(mensagem)).resolves.toBe('repetir');
    await expect(gmail.enviar(mensagem)).resolves.toBe('incerto');
  });
});
