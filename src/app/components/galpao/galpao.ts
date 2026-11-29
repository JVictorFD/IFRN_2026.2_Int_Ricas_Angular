import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ButtonModule } from '@openng/optimus-ui/button';
import { Produto } from '../../models/produto';
import { ProdutoService } from '../../services/produto.service';
import {
  GalpaoInspectorComponent,
  MovimentoEsteira,
} from '../galpao-inspector/galpao-inspector';

interface VagaPrateleira {
  codigo: string;
  produto: Produto | null;
}

interface NivelPrateleira {
  nome: string;
  vagas: VagaPrateleira[];
}

interface ViagemCarrinho {
  uid: number;
  sigla: string;
  delta: string;
  direcao: 'entrada' | 'saida';
}

@Component({
  selector: 'app-galpao',
  standalone: true,
  imports: [ButtonModule, GalpaoInspectorComponent],
  templateUrl: './galpao.html',
  styleUrls: ['./galpao.css'],
})
export class GalpaoComponent implements OnInit {
  readonly produtoService = inject(ProdutoService);
  private readonly router = inject(Router);
  private viagemTimer: ReturnType<typeof setTimeout> | null = null;

  modoVista = signal<'2d' | '2.5d'>('2d');
  produtoSelecionadoId = signal<number | null>(null);
  salvando = signal(false);
  erroAcao = signal<string | null>(null);

  viagemAtiva = signal<ViagemCarrinho | null>(null);
  ultimaDirecao = signal<'entrada' | 'saida'>('saida');
  movimentos = signal<MovimentoEsteira[]>([]);

  disponiveis = computed(() =>
    this.produtoService.produtos().filter((produto) => produto.disponivel)
  );

  doca = computed(() =>
    this.produtoService.produtos().filter((produto) => !produto.disponivel)
  );

  niveisPrateleira = computed<NivelPrateleira[]>(() => {
    const ativos = this.disponiveis();
    const totalVagas = Math.max(6, Math.ceil((ativos.length + 1) / 3) * 3);
    const totalNiveis = totalVagas / 3;

    return Array.from({ length: totalNiveis }, (_, nivelIndex) => {
      const letra = String.fromCharCode(65 + nivelIndex);
      const vagas: VagaPrateleira[] = [0, 1, 2].map((col) => {
        const indiceGlobal = nivelIndex * 3 + col;
        return {
          codigo: `${letra}${col + 1}`,
          produto: ativos[indiceGlobal] ?? null,
        };
      });

      return {
        nome: `NÍVEL ${totalNiveis - nivelIndex} · SETOR ${letra}`,
        vagas,
      };
    });
  });

  produtoSelecionado = computed<Produto | null>(() => {
    const todos = this.produtoService.produtos();
    const idAtual = this.produtoSelecionadoId();

    if (idAtual !== null) {
      const encontrado = todos.find((item) => item.id === idAtual);
      if (encontrado) {
        return encontrado;
      }
    }

    return this.disponiveis()[0] ?? this.doca()[0] ?? null;
  });

  totalUnidades = computed(() =>
    this.produtoService.produtos().reduce((acc, item) => acc + item.quantidade, 0)
  );

  ngOnInit(): void {
    this.produtoService.listar().subscribe();
  }

  alternarModoVista(modo: '2d' | '2.5d'): void {
    this.modoVista.set(modo);
  }

  selecionarProduto(id: number): void {
    this.produtoSelecionadoId.set(id);
  }

  estaSelecionado(id: number): boolean {
    return this.produtoSelecionado()?.id === id;
  }

  nivelCaixas(quantidade: number): number {
    if (quantidade <= 0) return 0;
    if (quantidade <= 4) return 1;
    if (quantidade <= 10) return 2;
    if (quantidade <= 16) return 3;
    return 4;
  }

  irParaNovo(): void {
    this.router.navigate(['/produtos/novo']);
  }

  despacharProduto(produto: Produto): void {
    if (this.salvando() || produto.quantidade <= 0) {
      return;
    }

    const novaQuantidade = Math.max(0, produto.quantidade - 1);
    const novoStatus = novaQuantidade > 0 ? produto.disponivel : false;
    const acao =
      novaQuantidade === 0
        ? 'Levado à Expedição (esgotou -> Doca)'
        : 'Pallet levado à Expedição';

    this.salvarAlteracao(produto, novaQuantidade, novoStatus, 'saida', '-1 un.', acao);
  }

  reporProduto(produto: Produto): void {
    if (this.salvando()) {
      return;
    }

    const novaQuantidade = produto.quantidade + 5;
    this.salvarAlteracao(
      produto,
      novaQuantidade,
      true,
      'entrada',
      '+5 un.',
      'Pallet trazido para a Prateleira'
    );
  }

  alternarStatusProduto(produto: Produto): void {
    if (this.salvando()) {
      return;
    }

    const novoStatus = !produto.disponivel;
    const novaQuantidade = novoStatus && produto.quantidade === 0 ? 1 : produto.quantidade;
    const direcao = novoStatus ? 'entrada' : 'saida';
    const delta = novoStatus ? 'Prateleira' : 'Doca';
    const acao = novoStatus
      ? 'Transportado da Doca -> Prateleira'
      : 'Transportado da Prateleira -> Doca';

    this.salvarAlteracao(produto, novaQuantidade, novoStatus, direcao, delta, acao);
  }

  private salvarAlteracao(
    produto: Produto,
    novaQuantidade: number,
    novoStatus: boolean,
    direcao: 'entrada' | 'saida',
    delta: string,
    acao: string
  ): void {
    this.salvando.set(true);
    this.erroAcao.set(null);

    this.produtoService
      .atualizar(produto.id, {
        nome: produto.nome,
        quantidade: novaQuantidade,
        dataFabricacao: String(produto.dataFabricacao).slice(0, 10),
        disponivel: novoStatus,
      })
      .subscribe({
        next: (atualizado) => {
          this.salvando.set(false);
          this.produtoSelecionadoId.set(atualizado.id);
          this.dispararCarrinho(atualizado, direcao, delta, acao);
        },
        error: () => {
          this.salvando.set(false);
          this.erroAcao.set('Não foi possível sincronizar a movimentação com a API.');
        },
      });
  }

  private dispararCarrinho(
    produto: Produto,
    direcao: 'entrada' | 'saida',
    delta: string,
    acao: string
  ): void {
    const uid = Date.now() + Math.random();
    const sigla = produto.nome.charAt(0).toUpperCase() || '?';
    const hora = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    this.ultimaDirecao.set(direcao);
    this.viagemAtiva.set({ uid, sigla, delta, direcao });
    this.movimentos.update((lista) =>
      [{ uid, hora, produtoNome: produto.nome, acao, delta, direcao }, ...lista].slice(0, 6)
    );

    if (this.viagemTimer) {
      clearTimeout(this.viagemTimer);
    }

    this.viagemTimer = setTimeout(() => {
      this.viagemAtiva.set(null);
      this.viagemTimer = null;
    }, 1850);
  }
}
