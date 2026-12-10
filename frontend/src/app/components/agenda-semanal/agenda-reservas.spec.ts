import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../services/auth.service';
import { MinhasReservasComponent } from '../minhas-reservas/minhas-reservas';
import { AgendaSemanalComponent } from './agenda-semanal';

const diaInteiro = {
  id: 'r1', sala: 'Laboratório de Ciências', data: '2026-12-11', professor: 'Ana',
  hora: '07:30', horaFim: '17:30', diaInteiro: true, status: 'PENDENTE',
};

describe('Agenda Semanal e Minhas Reservas', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { cabecalhos: () => ({}) } }],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('atualiza o cartão a cada dez segundos, ao voltar à aba e libera a coluna na recusa', async () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    let status = 'PENDENTE';
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => url.endsWith('/salas') ? [] : [{ ...diaInteiro, status }],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AgendaSemanalComponent);
    fixture.componentInstance.selecionarDiaMini(diaInteiro.data);
    fixture.detectChanges();
    await fixture.componentInstance.carregarAgendamentos();
    fixture.detectChanges();

    const grade: HTMLElement = fixture.nativeElement;
    const cartao = () => grade.querySelector('.agendamento');
    expect(grade.querySelectorAll('.agendamento')).toHaveLength(1);
    expect(cartao()?.closest('td')?.rowSpan).toBe(10);
    for (const texto of ['Ana', 'Laboratório de Ciências', 'Reserva de dia inteiro', '07:30 às 17:30', 'Pendente']) {
      expect(cartao()?.textContent).toContain(texto);
    }

    status = 'APROVADO';
    await vi.advanceTimersByTimeAsync(10_000);
    fixture.detectChanges();
    expect(cartao()?.textContent).toContain('Aprovado');

    status = 'REJEITADO';
    document.dispatchEvent(new Event('visibilitychange'));
    await fixture.componentInstance.carregarAgendamentos();
    fixture.detectChanges();
    expect(cartao()).toBeNull();
    expect(grade.querySelectorAll('tbody tr:last-child td.agenda-slot')).toHaveLength(5);

    fixture.destroy();
    const chamadas = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledTimes(chamadas);
  });

  it('exibe intervalos e reservas antigas em cartões distintos, com três blocos para 08:30–11:30', async () => {
    const dados = [
      { ...diaInteiro, hora: '08:30', horaFim: '11:30', diaInteiro: undefined },
      { ...diaInteiro, id: 'r2', hora: '11:30', horaFim: undefined, diaInteiro: undefined },
    ];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({
      ok: true, json: async () => url.endsWith('/salas') ? [] : dados,
    })));
    const fixture = TestBed.createComponent(AgendaSemanalComponent);
    fixture.componentInstance.selecionarDiaMini(diaInteiro.data);
    fixture.detectChanges();
    await fixture.componentInstance.carregarAgendamentos();
    fixture.detectChanges();
    const cartoes: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.agendamento'));
    expect(cartoes.map(cartao => cartao.closest('td')?.rowSpan)).toEqual([3, 1]);
    expect(cartoes[0].textContent).not.toContain('Reserva de dia inteiro');
  });

  it('ordena e atualiza as mesmas reservas na tabela e no celular', async () => {
    let status = 'APROVADO';
    const dados = [
      { ...diaInteiro, id: 'r2', data: '2026-12-10', diaInteiro: undefined },
      { ...diaInteiro, id: 'r3', hora: '08:30', horaFim: '11:30', diaInteiro: false },
      diaInteiro,
    ];
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, json: async () => dados.map(item => ({ ...item, status })),
    })));
    const fixture = TestBed.createComponent(MinhasReservasComponent);
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(fixture.componentInstance.agendamentos.map(item => item.id)).toEqual(['r1', 'r3', 'r2']);
    });
    fixture.detectChanges();

    for (const seletores of ['.reservas-table tbody tr', '.reservas-mobile-card']) {
      const itens: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll(seletores));
      expect(itens).toHaveLength(3);
      expect(itens[0].textContent).toContain('07:30 às 17:30 (Dia inteiro)');
      expect(itens[1].textContent).toContain('08:30 às 11:30');
      expect(itens[2].textContent).not.toContain('(Dia inteiro)');
      expect(itens[0].textContent).toContain('Aprovado');
      expect(itens[0].querySelectorAll('button')).toHaveLength(1);
    }

    status = 'REJEITADO';
    await fixture.componentInstance.carregarAgendamentos(true);
    fixture.componentInstance.selecionarStatus('REJEITADO');
    fixture.detectChanges();
    expect(fixture.componentInstance.totalRecusadas).toBe(3);
    expect(fixture.nativeElement.querySelector('.reservas-table tbody').textContent).toContain('Recusado');
    expect(fixture.nativeElement.querySelector('.reservas-mobile-card').textContent).toContain('Recusado');
  });

  it.each([
    ['08:30', '09:30', false],
    ['08:30', '11:30', false],
    ['07:30', '17:30', true],
  ])('envia um único POST para %s–%s', async (hora, horaFim, diaInteiro) => {
    const fetchMock = vi.fn(async (_url: string, _opcoes?: RequestInit) => ({
      ok: true, json: async () => [],
    }));
    vi.stubGlobal('fetch', fetchMock);
    const fixture = TestBed.createComponent(AgendaSemanalComponent);
    const agenda = fixture.componentInstance;
    agenda.form.hora = hora;
    agenda.horaFim = horaFim;
    agenda.diaTodo = diaInteiro;
    agenda.datasParaAgendar = [diaInteiro ? '2026-12-11' : '2026-12-10'];
    agenda.mostrarConfirmacao = true;

    await agenda.confirmarAgendamento();

    const posts = fetchMock.mock.calls.filter(([, opcoes]) => opcoes?.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(String(posts[0][1]?.body))).toMatchObject({ hora, horaFim, diaInteiro });
  });
});
