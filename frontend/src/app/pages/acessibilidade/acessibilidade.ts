import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  inject,
  signal
} from '@angular/core';

declare global {
  interface Window {
    VLibras?: {
      Widget: new (endereco: string) => unknown;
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

  private readonly enderecoApp = 'https://vlibras.gov.br/app';
  private readonly enderecoScript = `${this.enderecoApp}/vlibras-plugin.js`;

  private vlibrasIniciado = false;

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

  alternarPainel(): void {
    this.painelAberto.update(aberto => !aberto);
  }

  @HostListener('document:keydown.escape')
  fecharComEscape(): void {
    if (this.painelAberto()) {
      this.painelAberto.set(false);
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

      this.altoContraste.set(Boolean(salvo.altoContraste));
      this.reduzirAnimacoes.set(Boolean(salvo.reduzirAnimacoes));
    } catch {
      // Dado salvo inválido: usa o padrão.
    }
  }

  // =========================
  // VLIBRAS
  // =========================

  abrirVlibras(): void {
    if (!this.navegador || this.vlibrasCarregando()) return;

    this.mensagemVlibras.set('');

    // Já iniciado antes: só abre de novo.
    if (this.vlibrasIniciado) {
      this.acionarVlibras();
      return;
    }

    this.vlibrasCarregando.set(true);

    // O script já foi carregado em outra ocasião.
    if (window.VLibras) {
      this.iniciarVlibras();
      return;
    }

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${this.enderecoScript}"]`
    );

    if (!script) {
      script = document.createElement('script');
      script.src = this.enderecoScript;
      script.async = true;
      document.body.appendChild(script);
    }

    script.addEventListener(
      'load',
      () => this.iniciarVlibras(),
      { once: true }
    );

    script.addEventListener(
      'error',
      () => {
        this.vlibrasCarregando.set(false);
        this.mensagemVlibras.set(
          'Não foi possível carregar o VLibras. Verifique sua conexão.'
        );
      },
      { once: true }
    );
  }

  private iniciarVlibras(): void {
    try {
      // O HTML com o atributo "vw" já está no template do componente.
      new window.VLibras!.Widget(this.enderecoApp);

      this.vlibrasIniciado = true;
      this.aguardarBotao();
    } catch (erro) {
      console.error('Erro ao iniciar o VLibras:', erro);

      this.vlibrasCarregando.set(false);
      this.mensagemVlibras.set(
        'Não foi possível iniciar o VLibras. Tente novamente.'
      );
    }
  }

  // O widget monta o botão dele de forma assíncrona.
  private aguardarBotao(tentativa = 0): void {
    const botao = document.querySelector<HTMLElement>('[vw-access-button]');

    if (botao?.querySelector('img')) {
      this.acionarVlibras();
      return;
    }

    if (tentativa >= 40) {
      this.acionarVlibras();
      return;
    }

    window.setTimeout(() => this.aguardarBotao(tentativa + 1), 250);
  }

  private acionarVlibras(): void {
    const botao = document.querySelector<HTMLElement>('[vw-access-button]');

    this.vlibrasCarregando.set(false);

    if (!botao) {
      this.mensagemVlibras.set(
        'O VLibras não respondeu. Recarregue a página e tente de novo.'
      );
      return;
    }

    botao.click();

    this.mensagemVlibras.set(
      'VLibras acionado. Use esta opção novamente para reabrir o tradutor.'
    );
  }

  ngOnDestroy(): void {
    // Remove os efeitos da tela, mas mantém as preferências salvas.
    this.limparEfeitos();
  }
}