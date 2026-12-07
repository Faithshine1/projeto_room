import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

interface PerguntaFrequente {
  pergunta: string;
  resposta: string;
  aberta: boolean;
}

@Component({
  selector: 'app-suporte',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './suporte.html',
  styleUrl: './suporte.css'
})
export class SuporteComponent {

  nome = '';
  email = '';
  assunto = '';
  mensagem = '';
  mensagemErro = '';

  perguntas: PerguntaFrequente[] = [
    {
      pergunta: 'Como faço para acessar o EduRoom’s?',
      resposta: 'Acesse a página de login e informe seu e-mail e senha cadastrados no sistema.',
      aberta: false
    },
    {
      pergunta: 'Como posso reservar uma sala?',
      resposta: 'Entre no sistema como professor, acesse a opção de agendamento e preencha as informações da reserva.',
      aberta: false
    },
    {
      pergunta: 'Como acompanho minhas reservas?',
      resposta: 'Acesse a opção Minhas Reservas no menu para consultar suas solicitações e seus respectivos status.',
      aberta: false
    },
    {
      pergunta: 'O que significam os status das reservas?',
      resposta: 'Pendente significa que a solicitação aguarda análise. Aprovado significa que a reserva foi aceita. Rejeitado significa que a solicitação não foi aprovada.',
      aberta: false
    }
  ];

  alternarPergunta(pergunta: PerguntaFrequente): void {
    pergunta.aberta = !pergunta.aberta;
  }

  enviarSolicitacao(): void {
    this.mensagemErro = '';

    if (
      !this.nome.trim() ||
      !this.email.trim() ||
      !this.assunto ||
      !this.mensagem.trim()
    ) {
      this.mensagemErro = 'Preencha todos os campos antes de continuar.';
      return;
    }

    const assuntoEmail = encodeURIComponent(
      `[EduRoom's] ${this.assunto}`
    );

    const corpoEmail = encodeURIComponent(
      `Nome: ${this.nome}\n` +
      `E-mail: ${this.email}\n\n` +
      `Mensagem:\n${this.mensagem}`
    );

    const linkGmail =
      `https://mail.google.com/mail/?view=cm&fs=1` +
      `&to=suporte.edurooms@gmail.com` +
      `&su=${assuntoEmail}` +
      `&body=${corpoEmail}`;

    window.open(linkGmail, '_blank', 'noopener,noreferrer');
  }
}