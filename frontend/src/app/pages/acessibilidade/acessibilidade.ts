import { isPlatformBrowser } from '@angular/common';
import {
  afterNextRender,
  Component,
  ElementRef,
  HostListener,
  Injector,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  inject,
  signal
} from '@angular/core';

declare global {
  interface Window {
    VLibrasWidget?: {
      initBtn?: HTMLElement;
    };
  }
}

interface Preferencias {
  tamanhoFonte: number;
  altoContraste: boolean;
  reduzirAnimacoes: boolean;
}

const CHAVE_PREFERENCIAS = 'edurooms-acessibilidade';

@Component({
  selector: 'app-acessibilidade',
  standalone: true,
  templateUrl: './acessibilidade.html',
  styleUrl: './acessibilidade.css'
})
export class AcessibilidadeComponent implements OnInit, OnDestroy {
  private readonly plataforma = inject(PLATFORM_ID);
  private readonly injector = inject(Injector);
  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly enderecoApp = 'https://vlibras.gov.br/app';
  private readonly enderecoScript = `${this.enderecoApp}/vlibras-plugin.js`;

  private acionador: HTMLElement | null = null;
  private tentativaVlibras?: AbortController;
  private timerVlibras?: number;
  private timerCentral?: number;

  protected readonly painelAberto = signal(false);
  protected readonly tamanhoFonte = signal(100);
  protected readonly altoContraste = signal(false);
  protected readonly reduzirAnimacoes = signal(false);
  protected readonly vlibrasCarregando = signal(false);
  protected readonly mensagemVlibras = signal('');

  private get navegador(): boolean {
    return isPlatformBrowser(this.plataforma);
  }

  // =========================
  // INÍCIO: recupera o que a pessoa já tinha escolhido
  // =========================

  ngOnInit(): void {
    if (!this.navegador) return;

    this.carregarPreferencias();
    this.aplicarFonte();
    this.aplicarClasses();
  }

  // =========================
  // PAINEL
  // =========================

  alternarPainel(evento: MouseEvent): void {
    if (this.painelAberto()) {
      this.fecharPainel();
    } else if (evento.currentTarget instanceof HTMLElement) {
      this.abrirPainel(evento.currentTarget);
    }
  }

  @HostListener('document:click', ['$event'])
  abrirPeloRodape(evento: MouseEvent): void {
    if (evento.defaultPrevented || evento.button !== 0 ||
      evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    const botaoVlibras = window.VLibrasWidget?.initBtn;
    if (evento.isTrusted && this.painelAberto() &&
      botaoVlibras && evento.composedPath().includes(botaoVlibras)) {
      this.abrirVlibras(true);
      return;
    }

    const acionador = evento.target instanceof Element
      ? evento.target.closest<HTMLElement>('[data-abrir-acessibilidade]')
      : null;
    if (!acionador) return;

    evento.preventDefault();
    this.abrirPainel(acionador);
  }

  private abrirPainel(acionador: HTMLElement): void {
    if (this.timerCentral !== undefined) return;
    const painelVlibras = this.painelVlibrasVisivel();
    if (!painelVlibras) {
      this.exibirPainel(acionador);
      return;
    }

    // Usa o próprio X e aguarda a saída do tradutor antes de exibir a Central.
    const fechar = painelVlibras.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]');
    if (!fechar) return;
    fechar.click();
    const limite = Date.now() + 2_000;
    const aguardarFechamento = () => {
      this.timerCentral = undefined;
      if (!this.painelVlibrasVisivel()) {
        this.exibirPainel(acionador);
      } else if (Date.now() < limite) {
        this.timerCentral = window.setTimeout(aguardarFechamento, 16);
      }
    };
    aguardarFechamento();
  }

  private exibirPainel(acionador: HTMLElement): void {
    this.acionador = acionador;
    this.painelAberto.set(true);
    // Aguarda a inserção do painel no DOM antes de mover o foco.
    afterNextRender(() => {
      this.elemento.nativeElement.querySelector<HTMLElement>('.botao-fechar')?.focus();
    }, { injector: this.injector });
  }

  fecharPainel(restaurarFoco = true): void {
    this.painelAberto.set(false);
    if (restaurarFoco) this.acionador?.focus();
    this.acionador = null;
  }

  @HostListener('document:keydown.escape')
  fecharComEscape(): void {
    if (this.painelAberto()) {
      this.fecharPainel();
    }
  }

  // =========================
  // TAMANHO DO CONTEÚDO
  // =========================

  aumentarFonte(): void {
    this.tamanhoFonte.update(valor => Math.min(valor + 10, 130));
    this.aplicarFonte();
    this.salvarPreferencias();
  }

  diminuirFonte(): void {
    this.tamanhoFonte.update(valor => Math.max(valor - 10, 80));
    this.aplicarFonte();
    this.salvarPreferencias();
  }

  private aplicarFonte(): void {
    if (!this.navegador) return;

    // Este elemento precisa existir no app.html
    const conteudo = document.getElementById('edurooms-conteudo');

    if (!conteudo) return;

    if (this.tamanhoFonte() === 100) {
      conteudo.style.removeProperty('zoom');
    } else {
      conteudo.style.setProperty('zoom', `${this.tamanhoFonte()}%`);
    }
  }

  // =========================
  // CONTRASTE E ANIMAÇÕES
  // =========================

  alternarContraste(): void {
    this.altoContraste.update(valor => !valor);
    this.aplicarClasses();
    this.salvarPreferencias();
  }

  alternarAnimacoes(): void {
    this.reduzirAnimacoes.update(valor => !valor);
    this.aplicarClasses();
    this.salvarPreferencias();
  }

  private aplicarClasses(): void {
    if (!this.navegador) return;

    const raiz = document.documentElement;

    raiz.classList.toggle(
      'edurooms-alto-contraste',
      this.altoContraste()
    );

    raiz.classList.toggle(
      'edurooms-reduzir-animacoes',
      this.reduzirAnimacoes()
    );
  }

  restaurarPadrao(): void {
    this.tamanhoFonte.set(100);
    this.altoContraste.set(false);
    this.reduzirAnimacoes.set(false);

    this.limparEfeitos();

    if (!this.navegador) return;

    try {
      localStorage.removeItem(CHAVE_PREFERENCIAS);
    } catch {
      // Navegador sem permissão de armazenamento: ignora.
    }
  }

  private limparEfeitos(): void {
    if (!this.navegador) return;

    document
      .getElementById('edurooms-conteudo')
      ?.style.removeProperty('zoom');

    document.documentElement.classList.remove(
      'edurooms-alto-contraste',
      'edurooms-reduzir-animacoes'
    );
  }

  // =========================
  // PREFERÊNCIAS SALVAS
  // =========================

  private salvarPreferencias(): void {
    if (!this.navegador) return;

    const preferencias: Preferencias = {
      tamanhoFonte: this.tamanhoFonte(),
      altoContraste: this.altoContraste(),
      reduzirAnimacoes: this.reduzirAnimacoes()
    };

    try {
      localStorage.setItem(
        CHAVE_PREFERENCIAS,
        JSON.stringify(preferencias)
      );
    } catch {
      // Navegador sem permissão de armazenamento: ignora.
    }
  }

  private carregarPreferencias(): void {
    try {
      const bruto = localStorage.getItem(CHAVE_PREFERENCIAS);

      if (!bruto) return;

      const salvo = JSON.parse(bruto) as Partial<Preferencias>;
      const fonte = Number(salvo.tamanhoFonte);

      if (fonte >= 80 && fonte <= 130) {
        this.tamanhoFonte.set(fonte);
      }

      this.altoContraste.set(salvo.altoContraste === true);
      this.reduzirAnimacoes.set(salvo.reduzirAnimacoes === true);
    } catch {
      // Dado salvo inválido: usa o padrão.
    }
  }

  // =========================
  // VLIBRAS
  // =========================

  abrirVlibras(jaAcionado = false): void {
    if (!this.navegador || this.vlibrasCarregando()) return;

    this.mensagemVlibras.set('');

    const painelVisivel = this.painelVlibrasVisivel();
    if (painelVisivel) {
      this.entregarFocoAoVlibras(painelVisivel);
      return;
    }

    this.vlibrasCarregando.set(true);

    const tentativa = new AbortController();
    this.tentativaVlibras = tentativa;
    const existente = document.querySelector<HTMLScriptElement>(
      `script[src="${this.enderecoScript}"]`
    );
    const script = existente ?? document.createElement('script');

    if (!existente) {
      script.src = this.enderecoScript;
      script.async = true;
    }

    script.addEventListener(
      'load',
      () => { script.dataset['vlibrasCarregado'] = 'true'; },
      { once: true, signal: tentativa.signal }
    );

    script.addEventListener(
      'error',
      () => {
        script.remove();
        this.finalizarVlibras('Não foi possível carregar o VLibras. Verifique sua conexão e tente novamente.');
      },
      { once: true, signal: tentativa.signal }
    );

    // O script oficial inicializa o widget. O botão público só aparece quando ele está pronto.
    if (!existente && !window.VLibrasWidget?.initBtn?.isConnected) {
      document.body.appendChild(script);
    }
    const limite = Date.now() + 10_000;
    let acionado = jaAcionado;
    const aguardar = () => {
      if (tentativa.signal.aborted) return;
      const botao = window.VLibrasWidget?.initBtn;
      if (!acionado && botao?.isConnected) {
        acionado = true;
        botao.click();
      }
      const painel = this.painelVlibrasVisivel();
      if (painel) {
        this.finalizarVlibras('');
        this.entregarFocoAoVlibras(painel);
        return;
      }
      if (Date.now() >= limite) {
        // Se o script já executou, a próxima tentativa reutiliza a instância.
        if (script.dataset['vlibrasCarregado'] !== 'true') script.remove();
        this.finalizarVlibras('O VLibras não respondeu. Tente novamente.');
        return;
      }
      this.timerVlibras = window.setTimeout(aguardar, acionado ? 16 : 100);
    };
    aguardar();
  }

  private entregarFocoAoVlibras(painel: HTMLElement): void {
    // O botão desabilitado durante o carregamento pode devolver o foco ao documento.
    const foco = document.activeElement;
    if (foco === document.body || this.elemento.nativeElement.contains(foco)) {
      painel.querySelector<HTMLButtonElement>('button[aria-label="Fechar"]')?.focus({ preventScroll: true });
    }
    this.fecharPainel(false);
  }

  private painelVlibrasVisivel(): HTMLElement | null {
    const painel = document.getElementById('vlibras-app-root')?.shadowRoot
      ?.querySelector<HTMLElement>('#vlibras-app');
    if (!painel) return null;

    // O widget mantém o painel no DOM após o X e o desloca para fora da tela.
    const { visibility, opacity } = window.getComputedStyle(painel);
    const { top, bottom, left, right, width, height } = painel.getBoundingClientRect();
    return visibility !== 'hidden' && opacity !== '0' &&
      width > 0 && height > 0 && top < window.innerHeight && bottom > 0 &&
      left < window.innerWidth && right > 0 ? painel : null;
  }

  private finalizarVlibras(mensagem: string): void {
    this.cancelarEsperaVlibras();
    this.vlibrasCarregando.set(false);
    this.mensagemVlibras.set(mensagem);
  }

  private cancelarEsperaVlibras(): void {
    this.tentativaVlibras?.abort();
    this.tentativaVlibras = undefined;
    if (this.timerVlibras !== undefined) {
      window.clearTimeout(this.timerVlibras);
      this.timerVlibras = undefined;
    }
  }

  ngOnDestroy(): void {
    this.cancelarEsperaVlibras();
    if (this.timerCentral !== undefined) window.clearTimeout(this.timerCentral);
    // Remove os efeitos da tela, mas mantém as preferências salvas.
    this.limparEfeitos();
  }
}
