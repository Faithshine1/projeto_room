import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';

@Component({
  selector: 'app-perfil',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css'
})
export class PerfilComponent {

  @Input() nome = '';
  @Input() email = '';
  @Input() perfil = '';

  @Output() sair = new EventEmitter<void>();

  painelAberto = false;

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
    this.painelAberto = !this.painelAberto;
  }

  fecharPainel(): void {
    this.painelAberto = false;
  }

  sairDaConta(): void {
    this.painelAberto = false;
    this.sair.emit();
  }
}