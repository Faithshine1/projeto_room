import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../services/auth.service';
import { PerfilComponent } from './perfil';

describe('Meu perfil', () => {
  const usuario = { id: '1', nome: 'Ana Lima', email: 'ana@example.test', perfil: 'PROFESSOR' };
  const ehLogin = (url: string) => url.endsWith('/auth/login');
  const ehPerfil = (url: string) => url.endsWith('/auth/me');

  beforeEach(() => {
    const dados = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (chave: string) => dados.get(chave) ?? null,
      setItem: (chave: string, valor: string) => dados.set(chave, valor),
      removeItem: (chave: string) => dados.delete(chave),
    });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it.each(['PROFESSOR', 'GESTOR'] as const)('carrega e salva somente o nome de %s', async perfil => {
    const auth = TestBed.inject(AuthService);
    const http = TestBed.inject(HttpTestingController);
    const login = auth.login(usuario.email, 'senha local');
    http.expectOne(req => ehLogin(req.url)).flush({ token: 'sessao-de-teste', usuario: { ...usuario, perfil } });
    await login;

    const fixture = TestBed.createComponent(PerfilComponent);
    fixture.componentInstance.alternarPainel();
    const leitura = http.expectOne(req => ehPerfil(req.url) && req.method === 'GET');
    leitura.flush({ ...usuario, perfil });
    await vi.waitFor(() => expect(fixture.componentInstance.carregando()).toBe(false));
    fixture.detectChanges();
    const painel: HTMLElement = fixture.nativeElement;
    expect(painel.textContent).toContain(usuario.email);
    expect(painel.textContent).toContain(perfil === 'GESTOR' ? 'Gestor' : 'Professor');

    fixture.componentInstance.editarNome();
    fixture.componentInstance.nomeEditado = '   ';
    await fixture.componentInstance.salvarNome();
    http.expectNone(req => ehPerfil(req.url));
    expect(fixture.componentInstance.erro()).toContain('2 e 100');
    fixture.componentInstance.cancelarEdicao();
    expect(auth.usuario?.nome).toBe(usuario.nome);

    fixture.componentInstance.editarNome();
    fixture.componentInstance.nomeEditado = '  Beatriz Souza  ';
    const salvar = fixture.componentInstance.salvarNome();
    const alteracao = http.expectOne(req => ehPerfil(req.url) && req.method === 'PATCH');
    expect(alteracao.request.body).toEqual({ nome: 'Beatriz Souza' });
    expect(auth.usuario?.nome).toBe(usuario.nome);
    alteracao.flush({ ...usuario, perfil, nome: 'Beatriz Souza' });
    await salvar;
    fixture.detectChanges();

    expect(auth.usuario?.nome).toBe('Beatriz Souza');
    expect(painel.querySelector('.nome-usuario')?.textContent).toContain('Beatriz Souza');
    expect(painel.querySelector('.avatar-botao')?.textContent).toContain('BS');
    expect(painel.querySelector('.avatar-painel')?.textContent).toContain('BS');
    expect(painel.querySelector('input')).toBeNull();
  });
});
