import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css'
})
export class PerfilComponent {

  @Input() gatilhoPersonalizado = false;
  @Output() sair = new EventEmitter<void>();

  painelAberto = false;
  editando = false;
  nomeEditado = '';
  readonly carregando = signal(false);
  readonly salvando = signal(false);
  readonly erro = signal('');
  private readonly auth = inject(AuthService);

  get nome(): string {
    return this.auth.usuario?.nome ?? '';
  }

  get email(): string {
    return this.auth.usuario?.email ?? '';
  }

  get perfil(): string {
    const perfil = this.auth.usuario?.perfil;
    return perfil === 'GESTOR' ? 'Gestor' : perfil === 'PROFESSOR' ? 'Professor' : '';
  }

  get iniciais(): string {
    if (!this.nome.trim()) return 'US';

    return this.nome
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(parte => parte.charAt(0))
      .join('')
      .toUpperCase();
  }

  alternarPainel(): void {
    if (this.painelAberto) {
      this.fecharPainel();
      return;
    }
    this.painelAberto = true;
    if (!this.carregando() && !this.salvando()) void this.carregarPerfil();
  }

  private async carregarPerfil(): Promise<void> {
    this.carregando.set(true);
    this.erro.set('');
    try {
      await this.auth.atualizarMeuPerfil();
    } catch (erro) {
      this.erro.set(this.auth.mensagemDeErro(erro));
    } finally {
      this.carregando.set(false);
    }
  }

  editarNome(): void {
    this.nomeEditado = this.nome;
    this.erro.set('');
    this.editando = true;
  }

  cancelarEdicao(): void {
    this.editando = false;
    this.erro.set('');
  }

  async salvarNome(): Promise<void> {
    if (this.salvando()) return;
    const nome = this.nomeEditado.trim();
    const tamanho = Array.from(nome).length;
    if (tamanho < 2 || tamanho > 100) {
      this.erro.set('O nome deve ter entre 2 e 100 caracteres.');
      return;
    }
    this.salvando.set(true);
    this.erro.set('');
    try {
      // O cabeçalho só recebe o novo nome depois da confirmação da API.
      await this.auth.alterarMeuNome(nome);
      this.cancelarEdicao();
    } catch (erro) {
      this.erro.set(this.auth.mensagemDeErro(erro));
    } finally {
      this.salvando.set(false);
    }
  }

  fecharPainel(): void {
    this.painelAberto = false;
    this.cancelarEdicao();
  }

  sairDaConta(): void {
    this.painelAberto = false;
    this.sair.emit();
  }
}
