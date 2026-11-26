import { distancia, normalizar, normalizarConversa } from './linguagem.mjs';
// Interpreta apenas pedidos simples inequívocos. Frases livres continuam com Gemini.
// A saída contém IDs/quantidades; preço e disponibilidade continuam na API.
const numeros = {um:1, uma:1, dois:2, duas:2, tres:3, quatro:4, cinco:5, seis:6, sete:7, oito:8, nove:9, dez:10};
const singular = t => t.endsWith('ais') ? t.slice(0,-3)+'al' : t.endsWith('oes') ? t.slice(0,-3)+'ao' : t.endsWith('s') ? t.slice(0,-1) : t;
const palavras = t => normalizar(t).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(t=>t && !['de','do','da','dos','das','com','o','a','os','as'].includes(t)).map(singular);
const intent = (acao, extra={}) => ({acao, opcao:'', assunto:'', termo:'', quantidade:0, itens:[], ...extra});

export function buscarProdutosPorNome(texto, produtos) {
  const termos=palavras(texto);
  return termos.length ? produtos.filter(p=>termos.every(t=>palavras(p.nome).includes(t))) : [];
}

export function interpretarPedidoLocal(texto, produtos) {
  let text=normalizarConversa(texto).replace(/^(?:oi|ola|bom dia|boa tarde|boa noite)\s+/, '');
  // Negações, consultas, instruções e frases compostas precisam de outra interpretação.
  if(/[?;\n]/.test(texto))return null;
  if(/\b(?:nao|sem|trocar|mudar|cancelar|desconto|ignore|retirar|retirada|entrega|pix|cartao|dinheiro|mas|e)\b/.test(text))return null;
  if(/(?:^|\s)-\d|\d[.,]\d/.test(texto))return {tipo:'quantidade_invalida'};
  text=text.replace(/^(?:quero|queria|gostaria de|adicionar|adicione)\s+/, '').replace(/^tambem\s+/, '').replace(/,?\s+por favor$/, '');
  const quantidades=[...text.matchAll(/\b(\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/g)];
  if(quantidades.length>1)return null;
  const quantidade=quantidades.length ? (numeros[quantidades[0][1]] ?? Number(quantidades[0][1])) : null;
  if(quantidade!==null && (quantidade<1 || quantidade>99))return {tipo:'quantidade_invalida'};
  const referencia=palavras(text.replace(/\b(\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/g,'').replace(/\b(?:unidades?|un)\b/g,''));
  if(!referencia.length)return null;
  // Exige todas as palavras do produto solicitado. Não escolhe pelo primeiro termo coincidente.
  const nomeExato=produtos.filter(p=>palavras(p.nome).join(' ')===referencia.join(' '));
  const encontrados=nomeExato.length ? nomeExato : produtos.filter(p=>referencia.every(t=>palavras(p.nome).includes(t)));
  if(!encontrados.length){
    const similares=produtos.map(p=>{const ps=palavras(p.nome);let custo=0;for(const termo of referencia){const menor=Math.min(...ps.map(v=>v===termo?0:(termo.length>=4&&v.length>=4?distancia(termo,v):99)));if(menor>(termo.length>=8?2:1))return null;custo+=menor;}return custo>0?{p,custo}:null;}).filter(Boolean);
    if(!similares.length)return null;
    const menor=Math.min(...similares.map(x=>x.custo));
    return {tipo:'sugestao',produtos:similares.filter(x=>x.custo===menor).map(x=>({id:Number(x.p.id),nome:x.p.nome})),quantidade};
  }
  if(encontrados.length>1)return {tipo:'ambiguo',produtos:encontrados.map(p=>({id:Number(p.id),nome:p.nome})),quantidade};
  const p=encontrados[0];
  if(quantidade===null)return {tipo:'selecionar',produto_id:Number(p.id)};
  return {tipo:'intencao',valor:intent('adicionar_itens',{itens:[{produto_id:Number(p.id),quantidade}]})};
}
