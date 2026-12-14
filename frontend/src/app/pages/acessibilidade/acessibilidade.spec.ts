import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AcessibilidadeComponent } from './acessibilidade';

const chave = 'edurooms-acessibilidade';
const seletorScript = 'script[src="https://vlibras.gov.br/app/vlibras-plugin.js"]';

function criarWidget(conteudo: HTMLElement) {
  const botao = document.createElement('button');
  const raiz = document.createElement('div');
  raiz.id = 'vlibras-app-root';
  const painel = document.createElement('div');
  painel.id = 'vlibras-app';
  painel.dataset['visivel'] = 'false';
  // O jsdom não calcula a posição do painel. Simula a entrada e a saída da área visível.
  vi.spyOn(painel, 'getBoundingClientRect').mockImplementation(() =>
    painel.dataset['visivel'] === 'true' ? new DOMRect(20, 20, 200, 250) : new DOMRect(-250, 20, 200, 250)
  );
  const fechar = document.createElement('button');
  fechar.setAttribute('aria-label', 'Fechar');
  painel.append(fechar);
  raiz.attachShadow({ mode: 'open' }).append(painel);
  conteudo.append(botao, raiz);
  window.VLibrasWidget = { initBtn: botao };
  fechar.addEventListener('click', () => { painel.dataset['visivel'] = 'false'; });
  return { botao, painel, fechar, raiz };
}

describe('Central de Acessibilidade', () => {
  let dados: Map<string, string>;
  let conteudo: HTMLElement;
  let rodape: HTMLAnchorElement;

  beforeEach(() => {
    dados = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (id: string) => dados.get(id) ?? null,
      setItem: (id: string, valor: string) => dados.set(id, valor),
      removeItem: (id: string) => dados.delete(id),
    });
    conteudo = document.createElement('div');
    conteudo.id = 'edurooms-conteudo';
    document.body.append(conteudo);
    rodape = document.createElement('a');
    rodape.href = '#painel-acessibilidade';
    rodape.setAttribute('data-abrir-acessibilidade', '');
    conteudo.append(rodape);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    conteudo.remove();
    document.querySelector(seletorScript)?.remove();
    delete window.VLibrasWidget;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('aplica, repõe e restaura as três preferências do navegador', () => {
    let fixture = TestBed.createComponent(AcessibilidadeComponent);
    fixture.detectChanges();
    fixture.componentInstance.aumentarFonte();
    fixture.componentInstance.alternarContraste();
    fixture.componentInstance.alternarAnimacoes();
    expect(JSON.parse(dados.get(chave)!)).toEqual({
      tamanhoFonte: 110, altoContraste: true, reduzirAnimacoes: true,
    });
    fixture.destroy();

    fixture = TestBed.createComponent(AcessibilidadeComponent);
    fixture.detectChanges();
    expect(conteudo.style.zoom).toBe('110%');
    expect(document.documentElement.classList.contains('edurooms-alto-contraste')).toBe(true);
    expect(document.documentElement.classList.contains('edurooms-reduzir-animacoes')).toBe(true);
    fixture.componentInstance.alternarAnimacoes();
    expect(document.documentElement.classList.contains('edurooms-reduzir-animacoes')).toBe(false);
    fixture.componentInstance.restaurarPadrao();
    expect(dados.has(chave)).toBe(false);
    expect(conteudo.style.zoom).toBe('');
    expect(document.documentElement.classList.contains('edurooms-alto-contraste')).toBe(false);
  });

  it('abre pelo rodapé, identifica os controles e devolve o foco com Escape', async () => {
    const fixture = TestBed.createComponent(AcessibilidadeComponent);
    fixture.detectChanges();
    rodape.focus();
    rodape.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const painel: HTMLElement = fixture.nativeElement;
    expect(document.activeElement).toBe(painel.querySelector('.botao-fechar'));
    expect(painel.querySelector('[aria-labelledby="rotulo-contraste"]')?.getAttribute('aria-pressed')).toBe('false');
    expect(painel.querySelector('[aria-labelledby="rotulo-movimento"]')?.getAttribute('aria-pressed')).toBe('false');
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(painel.querySelector('#painel-acessibilidade')).toBeNull();
    expect(document.activeElement).toBe(rodape);
  });

  it('remove o script que falhou e usa apenas um script e o botão público na nova tentativa', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(AcessibilidadeComponent);
    const central = fixture.componentInstance;
    central.abrirVlibras();
    document.querySelector(seletorScript)?.dispatchEvent(new Event('error'));
    expect(document.querySelector(seletorScript)).toBeNull();
    central.abrirVlibras();
    central.abrirVlibras();
    expect(document.querySelectorAll(seletorScript)).toHaveLength(1);

    const { botao, painel, fechar } = criarWidget(conteudo);
    const abrir = vi.fn();
    botao.addEventListener('click', () => {
      abrir();
      painel.dataset['visivel'] = 'true';
    });
    document.querySelector(seletorScript)?.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(100);
    expect(abrir).toHaveBeenCalledTimes(1);
    fechar.click();
    central.abrirVlibras();
    expect(abrir).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll(seletorScript)).toHaveLength(1);
  });

  it('encerra a espera quando o script não responde e permite tentar novamente', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(AcessibilidadeComponent);
    fixture.componentInstance.abrirVlibras();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(document.querySelector(seletorScript)).toBeNull();
    fixture.componentInstance.abrirVlibras();
    expect(document.querySelectorAll(seletorScript)).toHaveLength(1);
  });

  it('só fecha a Central depois que o widget fica visível e preserva o foco do tradutor', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(AcessibilidadeComponent);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLButtonElement>('.botao-acessibilidade')!.click();
    fixture.detectChanges();

    const { botao, painel, fechar, raiz } = criarWidget(conteudo);
    botao.addEventListener('click', () => {
      window.setTimeout(() => {
        painel.dataset['visivel'] = 'true';
        fechar.focus();
      }, 200);
    });
    host.querySelector<HTMLButtonElement>('.botao-vlibras')!.click();
    fixture.detectChanges();
    expect(host.querySelector('#painel-acessibilidade')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    expect(host.querySelector('#painel-acessibilidade')).toBeNull();
    expect(raiz.shadowRoot?.activeElement).toBe(fechar);

    fechar.click();
    host.querySelector<HTMLButtonElement>('.botao-acessibilidade')!.click();
    fixture.detectChanges();
    expect(host.querySelector('#painel-acessibilidade')).not.toBeNull();
  });

  it('mantém a Central aberta se o botão do widget não abrir o painel', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(AcessibilidadeComponent);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLButtonElement>('.botao-acessibilidade')!.click();
    fixture.detectChanges();
    criarWidget(conteudo);
    host.querySelector<HTMLButtonElement>('.botao-vlibras')!.click();
    await vi.advanceTimersByTimeAsync(10_050);
    fixture.detectChanges();
    expect(host.querySelector('#painel-acessibilidade')).not.toBeNull();
    expect(host.querySelector<HTMLButtonElement>('.botao-vlibras')?.disabled).toBe(false);
    expect(host.querySelector('.mensagem-vlibras')?.textContent).toContain('Tente novamente');
  });

  it('aguarda a saída do tradutor ao reabrir a Central pelo atalho', async () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(AcessibilidadeComponent);
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const { painel, fechar } = criarWidget(conteudo);
    const clique = vi.spyOn(fechar, 'click').mockImplementation(() => {
      window.setTimeout(() => { painel.dataset['visivel'] = 'false'; }, 200);
    });
    painel.dataset['visivel'] = 'true';
    host.querySelector<HTMLButtonElement>('.botao-acessibilidade')!.click();
    fixture.detectChanges();
    expect(clique).toHaveBeenCalledOnce();
    expect(host.querySelector('#painel-acessibilidade')).toBeNull();
    await vi.advanceTimersByTimeAsync(250);
    fixture.detectChanges();
    expect(host.querySelector('#painel-acessibilidade')).not.toBeNull();
  });
});
