export const normalizar = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

// Distância com transposição adjacente. Usada para sugerir, nunca confirmar/cancelar.
export function distancia(a,b) {
  const d=Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
  for(let i=0;i<=a.length;i++)d[i][0]=i;
  for(let j=0;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}

export function normalizarConversa(texto) {
  const aliases={qro:'quero',qero:'quero',kero:'quero',qria:'queria',qnto:'quanto',qt:'quanto',tb:'tambem',tbm:'tambem',vc:'voce',vcs:'voces',pra:'para',pro:'para o',ve:'ver',add:'adicionar'};
  const vocabulario=['total','sacola','cardapio','adicionar','produtos','pagamento','cartao','dinheiro','retirada','receber','somente','fechar','quero','mostrar'];
  return normalizar(texto).replace(/[.!?,:;]+/g,' ').split(/\s+/).map(t=>{
    if(aliases[t])return aliases[t];
    if(t.length<4 || vocabulario.includes(t))return t;
    const possiveis=vocabulario.filter(v=>distancia(t,v)<=1);
    return possiveis.length===1?possiveis[0]:t;
  }).join(' ').trim();
}

export function entenderConversa(texto,etapa) {
  const t=normalizarConversa(texto);
  if(/^(?:(?:eu )?(?:quero|queria|gostaria de) )?(?:(?:o|meu|o meu) )?(?:total|valor|valor total|valor do pedido|resumo)(?: (?:do pedido|da sacola))?$/.test(t))return {acao:'consultar_total'};
  if(/^(?:(?:eu )?(?:quero|queria|gostaria de) (?:ver|saber)|(?:pode )?(?:me )?(?:mostra|mostre|mostrar|diz|diga|dizer|passa|passe|passar)) (?:o |meu |o meu )?(?:total|valor|valor total|resumo|valor do pedido)(?: (?:da minha sacola|da sacola|do meu pedido|do pedido|por favor))?$/.test(t)
    || /^(?:total|valor total|resumo|qual (?:e )?(?:o |meu )?(?:total|valor total)(?: (?:do pedido|da sacola))?|quanto (?:deu|ficou|fica(?: tudo)?|vou pagar|custa (?:tudo|o pedido))(?: (?:meu pedido|o pedido|tudo))?)$/.test(t))return {acao:'consultar_total'};
  if(/^(?:(?:e|por enquanto) )?(?:so|somente|apenas) isso$|^nao quero mais nada$|^(?:pode )?fechar(?: (?:o pedido|a sacola))?$/.test(t))return {acao:'fechar'};
  if(/^(?:(?:eu )?(?:quero|queria|gostaria de) )?(?:(?:adicionar|incluir|pedir) )?mais (?:produtos|itens|doces)$|^(?:quero |queria )?(?:voltar|retornar) (?:ao|para o) cardapio$/.test(t))return {acao:'adicionar_mais'};
  const pagamento=t.match(/^(?:(?:(?:eu )?(?:quero|queria|vou|prefiro) pagar|pagar|pode ser) )?(?:(?:no|na|em|por|com) )?(pix|cartao|dinheiro)$/);
  if(pagamento)return {acao:'pagamento',opcao:pagamento[1]};
  if(/^(?:(?:eu )?(?:quero|queria|prefiro|vou) )?(?:receber em casa|entrega|entregar em casa)$/.test(t))return {acao:'recebimento',opcao:'entrega'};
  if(/^(?:(?:eu )?(?:quero|queria|prefiro|vou) )?(?:retirar(?: na loja)?|retirada|buscar(?: na loja)?)$/.test(t))return {acao:'recebimento',opcao:'retirada'};
  if(etapa==='cidade'){
    const cidades=['Tietê','Jumirim','Cerquilho'].filter(c=>distancia(t,normalizar(c))<=1);
    if(cidades.length===1)return {acao:'cidade',cidade:cidades[0]};
  }
  return null;
}
