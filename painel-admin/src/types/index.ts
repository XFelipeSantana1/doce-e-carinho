// Formatos do painel. Espelham a API (rotas autenticadas do backend).

/** Usuário logado (payload do JWT + GET /api/auth/me). */
export interface Usuario {
  id: number;
  nome: string;
  email: string;
  cargo: "admin" | "gestor";
  /** Caminho da foto no servidor ("/uploads/…"), ou null se não houver. */
  imagem_url?: string | null;
}

/** Sessão guardada no navegador: token + quem é o dono dele. */
export interface Sessao {
  token: string;
  usuario: Usuario;
}

/** Pedido como o GET /api/pedidos entrega (com dados do cliente juntos). */
export interface Pedido {
  cancelamento_solicitado_em?: string | null;
  aviso_pronto_estado?: string | null;
  aviso_status_estado?: string | null;
  aviso_pagamento_estado?: string | null;
  tipo_recebimento?: string;
  entrega_cidade?: string | null;
  entrega_endereco?: string | null;
  entrega_complemento?: string | null;
  taxa_entrega?: number;
  entrega_distancia_metros?: number | null;
  entrega_simulada?: boolean;
  /** Código de confirmação que o cliente recebe no WhatsApp (pronto/saiu). */
  codigo_entrega?: string | null;
  id: number;
  cliente_id: number;
  cliente_nome: string | null;
  whatsapp: string;
  status: string;
  forma_pagamento: string | null;
  status_pagamento: string;
  valor_total: number;
  origem: string;
  /**
   * Instante ISO válido, normalizado por lib/dataApi.ts sem duplicar o fuso.
   */
  criado_em: string;
}

/** Insumo como o GET /api/insumos entrega (completo, com custo). */
export interface Insumo {
  id: number;
  nome: string;
  unidade_medida: string;
  quantidade_atual: number;
  quantidade_minima: number;
  custo_unitario: number;
}

/** Linha do GET /api/produtos/admin/mais-vendidos (total pode vir string:
 *  SUM de inteiro volta DECIMAL pelo driver). */
export interface ProdutoVendido {
  id: number;
  nome: string;
  total_vendido: number;
}

/** Item de um pedido (GET /api/pedidos/:id traz junto). */
export interface ItemPedido {
  id: number;
  produto_id: number;
  produto_nome: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

/** Pedido com itens (detalhe do drawer). */
export interface DetalhePedido extends Pedido {
  itens: ItemPedido[];
}

/** Produto do painel (GET /admin/todos traz tudo, inclusive inativos). */
export interface ProdutoAdmin {
  formato_venda?: string | null;
  id: number;
  nome: string;
  descricao: string | null;
  preco: number;
  categoria_id: number | null;
  categoria: string | null;
  imagem_url: string | null;
  ativo: boolean;
}

/** Linha da ficha técnica (receita): insumo + quanto vai no produto. */
export interface ItemFicha {
  insumo_id: number;
  quantidade_necessaria: number;
}

/** Categoria para o select do formulário. */
export interface Categoria {
  id: number;
  nome: string;
}

/** Status possíveis de um pedido (enum do banco). */
export const STATUS_PEDIDO = [
  "pendente",
  "em_preparo",
  "pronto",
  "saiu_para_entrega",
  "entregue",
  "cancelado",
] as const;

/** Status de pagamento (enum do banco). */
export const STATUS_PAGAMENTO = ["pendente", "pago", "estornado"] as const;

/** Rótulo de cada ação na lista. Só as quatro que o painel realmente grava. */
export const ROTULO_ACAO = {
  criar: "criou",
  atualizar: "editou",
  excluir: "excluiu",
  mover: "movimentou",
} as const;

/** Uma linha da trilha de auditoria. */
export interface Registro {
  id: number;
  usuario_nome: string;
  acao: keyof typeof ROTULO_ACAO;
  registro_id: number | null;
  descricao: string;
  /** Só os campos que mudaram, não o registro inteiro — o log mostra o diff. */
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  /** ISO com Z explícito (ver api/registros.ts): o MySQL manda hora local. */
  criado_em: string;
}
