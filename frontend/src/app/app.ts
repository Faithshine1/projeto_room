
import { Component, inject, signal } from '@angular/core';
import {
  NavigationEnd,
  Router,
  RouterOutlet
} from '@angular/router';
import { filter } from 'rxjs';

import { AuthService } from './services/auth.service';
import { AcessibilidadeComponent } from './pages/acessibilidade/acessibilidade';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AcessibilidadeComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly exibirAcessibilidade = signal(false);

  constructor() {
    this.router.events
      .pipe(
        filter(
          (evento): evento is NavigationEnd =>
            evento instanceof NavigationEnd
        )
      )
      .subscribe(() => {
        this.exibirAcessibilidade.set(this.authService.logado);
      });
  }
}
