import { analisarEndereco } from './endereco.mjs';
import { loja } from './loja.mjs';
const moeda = n => Number(n).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
export const nomeComFormato = produto => produto.formato_venda
  ? `${produto.nome} (${produto.formato_venda})` : produto.nome;
export const rotuloPagamento = valor => ({pix:'Pix', cartao:'Cartão', dinheiro:'Dinheiro'}[valor] || valor);

export function disponibilidade(produto) {
  if (produto.quantidade_disponivel == null) return null;
  const quantidade = Number(produto.quantidade_disponivel);
  return Number.isFinite(quantidade) ? Math.max(0, Math.floor(quantidade)) : null;
}

export function avisoEstoque(produto, quantidade) {
  const limite = disponibilidade(produto);
  if (limite === 0) {
    return `*${produto.nome}* está esgotado no momento. Escolha outro produto ou digite *CARDÁPIO*.`;
  }
  if (limite !== null && quantidade > limite) {
    const disponivel = limite === 1 ? '1 unidade disponível' : `${limite} unidades disponíveis`;
    return `Há apenas ${disponivel} de *${produto.nome}*. Informe uma quantidade menor ou escolha outro produto.`;
  }
  return null;
}

export const subtotal = s => Math.round(s.itens.reduce((n,i)=>n+Math.round(Number(i.preco)*100)*i.quantidade,0))/100;
export function camposFaltantes(s) {
  const faltam = [];
  if (!s.itens?.length) faltam.push('itens');
  if (!s.nome) faltam.push('nome');
  if (!['retirada','entrega'].includes(s.tipo)) faltam.push('recebimento');
  if (s.tipo === 'entrega') {
    if (!s.cidade) faltam.push('cidade');
    if (s.enderecoPendente || !analisarEndereco(s.endereco).valido) faltam.push('endereco');
    if (s.complemento === undefined) faltam.push('complemento');
    if (!s.cotacao?.token || !s.entregaAprovada) faltam.push('cotacao');
  }
  if (!['pix','cartao','dinheiro'].includes(s.pagamento) || s.tipo==='entrega' && s.pagamento!=='pix') faltam.push('pagamento');
  return faltam;
}
export function assinaturaResumo(s) {
  return JSON.stringify({itens:s.itens.map(i=>[i.id,i.quantidade,Math.round(i.preco*100), i.formato_venda || null]),nome:s.nome,tipo:s.tipo,pagamento:s.pagamento,cotacao:s.cotacao?.token,endereco:s.endereco,complemento:s.complemento});
}
export function invalidarResumo(s) { delete s.confirmacaoPendente; delete s._metaUi; }
export async function atualizarCatalogo(s, services) {
  const produtos = await services.catalogo();
  let mudou = false;
  for (const i of s.itens) {
    const p = produtos.find(p=>Number(p.id)===i.id);
    if (!p || p.preco==null || !Number.isFinite(Number(p.preco)) || Number(p.preco)<0) return {erro:`${i.nome} não está disponível. Remova ou substitua esse item.`, mudou};
    const erro = avisoEstoque(p, i.quantidade);
    if (erro) return {erro, mudou};
    mudou ||= Math.round(i.preco*100)!==Math.round(Number(p.preco)*100);
    mudou ||= (i.formato_venda || null) !== (p.formato_venda || null);
    i.preco=Number(p.preco);i.nome=p.nome;i.formato_venda=p.formato_venda;
  }
  return {mudou};
}
export function mostrarResumo(s) {
  const taxa=s.tipo==='entrega'?Number(s.cotacao.taxa_entrega):0;
  s.etapa='confirmar'; s.confirmacaoPendente=assinaturaResumo(s);
  const entrega = s.tipo === 'entrega';
  const produtos = subtotal(s);
  const endereco = entrega ? s.cotacao.endereco : loja.retirada || 'Local a confirmar com a loja';
  const linhas = [
    '*Confira seu pedido*',
    '',
    '*Itens*',
    ...s.itens.map(i => `• ${i.quantidade}x ${nomeComFormato(i)} — ${moeda(i.preco * i.quantidade)}`),
    ...(entrega ? [`Subtotal dos itens: ${moeda(produtos)}`, `Taxa de entrega: ${moeda(taxa)}`] : []),
    `*Total: ${moeda(produtos + taxa)}*`,
    '',
    entrega ? '*Entrega no endereço*' : '*Retirada no local*',
    endereco,
    '',
    `*Nome do pedido:* ${s.nome}`,
    `*Pagamento:* ${rotuloPagamento(s.pagamento)}${entrega ? ' antecipado' : ''}`,
    ...(loja.pagamentoDemonstrativo ? ['Pagamento de teste, sem cobrança automática.'] : []),
    '',
    'Digite *CONFIRMAR* para registrar o pedido ou diga o que deseja corrigir.',
  ];
  return {state:s, text:linhas.join('\n'), opcoes:[{title:'Confirmar pedido',value:'confirmar'},{title:'Ver sacola',value:'sacola'}]};
}
