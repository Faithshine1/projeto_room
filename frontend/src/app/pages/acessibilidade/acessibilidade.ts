
import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  OnDestroy,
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

@Component({
  selector: 'app-acessibilidade',
  standalone: true,
  templateUrl: './acessibilidade.html',
  styleUrl: './acessibilidade.css'
})
export class AcessibilidadeComponent implements OnDestroy {
  private readonly plataforma = inject(PLATFORM_ID);

  private readonly enderecoVlibras =
    'https://vlibras.gov.br/app/vlibras-plugin.js';

  protected readonly painelAberto = signal(false);
  protected readonly tamanhoFonte = signal(100);
  protected readonly altoContraste = signal(false);
  protected readonly reduzirAnimacoes = signal(false);
  protected readonly vlibrasCarregando = signal(false);
  protected readonly mensagemVlibras = signal('');

  private get navegador(): boolean {
    return isPlatformBrowser(this.plataforma);
  }

  alternarPainel(): void {
    this.painelAberto.update(aberto => !aberto);
  }

  aumentarFonte(): void {
    this.tamanhoFonte.update(valor => Math.min(valor + 10, 130));
    this.atualizarFonte();
  }

  diminuirFonte(): void {
    this.tamanhoFonte.update(valor => Math.max(valor - 10, 80));
    this.atualizarFonte();
  }

  private atualizarFonte(): void {
    if (!this.navegador) return;

    const conteudo = document.getElementById('edurooms-conteudo');

    if (!conteudo) return;

    conteudo.style.setProperty(
      'zoom',
      `${this.tamanhoFonte()}%`
    );
  }

  alternarContraste(): void {
    this.altoContraste.update(valor => !valor);

    if (!this.navegador) return;

    document.documentElement.classList.toggle(
      'edurooms-alto-contraste',
      this.altoContraste()
    );
  }

  alternarAnimacoes(): void {
    this.reduzirAnimacoes.update(valor => !valor);

    if (!this.navegador) return;

    document.documentElement.classList.toggle(
      'edurooms-reduzir-animacoes',
      this.reduzirAnimacoes()
    );
  }

  restaurarPadrao(): void {
    this.tamanhoFonte.set(100);
    this.altoContraste.set(false);
    this.reduzirAnimacoes.set(false);

    if (!this.navegador) return;

    const conteudo = document.getElementById('edurooms-conteudo');

    conteudo?.style.removeProperty('zoom');

    document.documentElement.classList.remove(
      'edurooms-alto-contraste',
      'edurooms-reduzir-animacoes'
    );
  }

  abrirVlibras(): void {
    if (!this.navegador || this.vlibrasCarregando()) return;

    this.mensagemVlibras.set('');

    const botaoExistente = window.VLibrasWidget?.initBtn;

    if (botaoExistente) {
      this.acionarVlibras(botaoExistente);
      return;
    }

    this.vlibrasCarregando.set(true);

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${this.enderecoVlibras}"]`
    );

    if (!script) {
      script = document.createElement('script');
      script.src = this.enderecoVlibras;
      script.async = true;

      script.addEventListener(
        'load',
        () => this.tentarAcionarVlibras(),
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

      document.body.appendChild(script);
      return;
    }

    // O script já existe: aguarda o botão oficial ficar disponível.
    this.tentarAcionarVlibras();
  }

  private tentarAcionarVlibras(tentativa = 0): void {
    const botao = window.VLibrasWidget?.initBtn;

    if (botao) {
      this.acionarVlibras(botao);
      return;
    }

    if (tentativa >= 40) {
      this.vlibrasCarregando.set(false);
      this.mensagemVlibras.set(
        'O VLibras demorou para responder. Tente novamente.'
      );
      return;
    }

    window.setTimeout(
      () => this.tentarAcionarVlibras(tentativa + 1),
      250
    );
  }

  private acionarVlibras(botao: HTMLElement): void {
    // Esconde o botão próprio do widget para manter um único botão visível.
    botao.style.display = 'none';

    // Aciona o botão oficial do VLibras.
    botao.click();

    this.vlibrasCarregando.set(false);
    this.mensagemVlibras.set(
      'VLibras acionado. Use esta opção novamente para abrir o tradutor.'
    );
  }

  ngOnDestroy(): void {
    if (this.navegador) {
      this.restaurarPadrao();
    }
  }
}
