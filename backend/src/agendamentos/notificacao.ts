export const tiposDeNotificacao = ['solicitacao', 'aprovacao'] as const;
export type TipoNotificacao = typeof tiposDeNotificacao[number];
export const HORA_MS = 60 * 60 * 1000;
export const DIA_MS = 24 * HORA_MS;

export interface EventoNotificacao {
  estado: 'pendente' | 'reservado' | 'enviando' | 'aceito' | 'incerto' | 'expirado' | 'recusado';
  disponivelEm: Date;
  expiraEm: Date;
  posse?: string;
}

export function novoEventoNotificacao(): EventoNotificacao {
  const agora = Date.now();
  return {
    estado: 'pendente',
    disponivelEm: new Date(agora),
    // Abrange duas execuções diárias sem mandar avisos antigos indefinidamente.
    expiraEm: new Date(agora + 2 * DIA_MS),
  };
}
