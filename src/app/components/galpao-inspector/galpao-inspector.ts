import { Component, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ButtonModule } from '@openng/optimus-ui/button';
import { TagModule } from '@openng/optimus-ui/tag';
import { Produto } from '../../models/produto';

export interface MovimentoEsteira {
  uid: number;
  hora: string;
  produtoNome: string;
  acao: string;
  delta: string;
  direcao: 'entrada' | 'saida';
}

@Component({
  selector: 'app-galpao-inspector',
  standalone: true,
  imports: [DatePipe, RouterLink, ButtonModule, TagModule],
  templateUrl: './galpao-inspector.html',
})
export class GalpaoInspectorComponent {
  // Input Signals (Pai -> Filho)
  produto = input<Produto | null>(null);
  salvando = input(false);
  movimentos = input<MovimentoEsteira[]>([]);

  // Output Signals (Filho -> Pai)
  despachar = output<Produto>();
  repor = output<Produto>();
  alternarStatus = output<Produto>();
  novoProduto = output<void>();
}
