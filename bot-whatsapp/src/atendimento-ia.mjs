import { entenderConversa, normalizar, normalizarConversa } from './linguagem.mjs';
import { analisarEndereco } from './endereco.mjs';
import { buscarProdutosPorNome, interpretarPedidoLocal } from './pedido-local.mjs';
import { responder, novoEstado } from './conversa.mjs';
import { intencaoValida } from './gemini.mjs';
import { informacaoLoja } from './loja.mjs';
import { camposFaltantes, invalidarResumo, atualizarCatalogo, mostrarResumo, subtotal, avisoEstoque, nomeComFormato } from './checkout.mjs';

const moeda=n=>Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const resposta=(state,text,opcoes=[])=>({state:structuredClone(state || novoEstado()),text,opcoes});
const baseIntent=(acao,extra={})=>({acao,opcao:'',assunto:'',termo:'',quantidade:0,itens:[],...extra});
const numeros={um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10};
const saudacao=/^(?:oi|ola|bom dia|boa tarde|boa noite)$/;
const agradecimento=/^(?:ok|obrigad[oa]|valeu|beleza|tudo bem|oi tudo bem|ola tudo bem|certo)$/;
const diretos=/^(?:oi|ola|bom dia|boa tarde|boa noite|menu|cardapio|estoque|disponibilidade|sacola|cancelar|reiniciar|atendente|novo pedido|fechar|fazer pedido|cancelar pedido(?:\s+#?\d+)?)$/;
const comandosComPontuacao = texto => normalizar(texto).replace(/[.!]+$/, '');
const confirmar=/^(?:confirmar|pode confirmar|confirmo|sim,? pode confirmar)[.!]?$/;
const pergunta=s=>s.esclarecimentoProduto?(s.esclarecimentoProduto.produtos.length===1?'Você quis dizer '+s.esclarecimentoProduto.produtos[0].nome+'? Responda SIM ou informe o produto.':'Qual produto deseja: '+s.esclarecimentoProduto.produtos.map(p=>p.id+' — '+p.nome).join('; ')+'?'):({menu:'Deseja ver o CARDÁPIO ou falar com ATENDENTE?',produto:'Quer adicionar algum produto? Informe nome e quantidade, ou digite FECHAR.',quantidade:`Quantas unidades de ${s.escolhido?.nome || 'qual produto'} você deseja?`,nome:'Em qual nome fica o pedido?',recebimento:'Deseja retirada ou entrega?',cidade:'Em qual cidade: Tietê, Jumirim ou Cerquilho?',endereco:'Qual é a rua, número e bairro da entrega?',complemento:'Tem complemento? Se não tiver, escreva SEM.',validar_endereco:'Aceita o endereço e a taxa apresentados? Responda SIM ou peça uma correção.',pagamento:s.tipo==='entrega'?'Entrega aceita somente Pix antecipado. Deseja escolher Pix?':'Como deseja pagar: Pix, cartão ou dinheiro?',confirmar:'Confira o resumo. Digite CONFIRMAR para registrar ou informe a correção.',incerto:'Digite CONFIRMAR para consultar a mesma confirmação com segurança.',entrega_indisponivel:'Digite 1 para retirar, 2 para tentar novamente ou 3 para falar com a loja.',concluido:'Digite NOVO PEDIDO para outra compra.'}[s.etapa] || 'Digite SACOLA para conferir ou FECHAR para continuar.');

export function textoSensivel(text) {
  return /(?:\d[\s().+/-]*){4,}|\S+@\S+|https?:\/\/|\b(?:rua|avenida|travessa|rodovia|cep|cpf|cnpj|telefone|celular|senha|token|comprovante|chave pix)\b|\b(?:me chamo|meu nome|moro|sou o|sou a)\b/i.test(normalizar(text));
}

// Extração local: dados pessoais não são enviados ao modelo nem incluídos no resumo semântico.
export function extrairDadosLocais(texto, state) {
  const dados={}; let restante=texto;
  const nome=restante.match(/(?:me chamo|meu nome (?:é|e)|(?:o )?nome(?: para o pedido)?\s*:)\s*([\p{L}][\p{L} '-]{1,119}?)(?=\s+(?:e (?:meu |o )?endere[cç]o|e (?:moro|entrego|quero|queria|vou|prefiro|pago)|(?:para|pra) (?:retirar|entrega)|(?:na|pela) rua)|[;,\n.!?]|$)/iu);
  if(nome){dados.nome=nome[1].trim();restante=restante.replace(nome[0],'[DADOS_LOCAIS]');}
  const endereco=restante.match(/(?:(?:meu )?endere[cç]o\s*(?:é|e|:)\s*)?((?:rua|avenida|av\.?|travessa|rodovia)\s+[^;\n]{5,240})/iu);
  let erroEndereco;
  if(endereco && !/[?]|\b(?:nao|não|evite)\b/i.test(texto)){const parsed=analisarEndereco(endereco[1]);if(parsed.valido)dados.endereco=parsed.endereco;else erroEndereco=parsed.mensagem;restante=restante.replace(endereco[0],'[DADOS_LOCAIS]');}
  if(state.etapa==='nome' && !nome && /^[\p{L}][\p{L} '-]{1,119}$/u.test(texto) && !/[?]|\b(?:quero|queria|gostaria|preciso|posso|voces|vocês|aceita|trocar|corrigindo|quanto|como|tem|qual|prefiro|pagar|retirar|entrega|horario|horário|cancelar|mudar|pode|nao|não)\b/i.test(texto) && !/\b(?:pix|cartao|cartão|dinheiro|retirada|retirar|entrega|tiete|tietê|jumirim|cerquilho|verdade|so|só|somente|apenas|quantidade|pagamento|fechar|confirmar|sim|nao|não)\b/i.test(texto) && !diretos.test(normalizar(texto))){dados.nome=texto.trim();restante='[DADOS_LOCAIS]';}
  return {dados,restante,erroEndereco};
}

export async function consultarPedidoCliente(state, id, services) {
  if (!Number.isSafeInteger(id) || id <= 0 || !services.consultar) return resposta(state,'Envie PEDIDO # seguido do número para consultar.');
  try {
    // services.consultar fixa o telefone autenticado no servidor. O modelo nunca fornece destinatários.
    const p=await services.consultar(id);
    const etapas={pendente:'aguardando início do preparo',em_preparo:'em preparo',pronto:'pronto',saiu_para_entrega:'saiu para entrega',entregue:'concluído',cancelado:'cancelado'};
    return resposta(state,`Pedido #${id}: ${etapas[p.status] || 'consulte a loja'}.\nPagamento: ${{pendente:'aguardando confirmação da loja',pago:'pago',estornado:'estornado'}[p.status_pagamento] || 'consulte a loja'}.`);
  } catch { return resposta(state,'Não consegui consultar esse pedido para este telefone. Confira o número ou fale com a loja.'); }
}

async function avancar(s,services) {
  if(s.esclarecimentoProduto)return resposta(s,'Antes de continuar, esclareça o produto pendente. '+pergunta(s));
  if(s.etapa==='quantidade' && s.escolhido)return resposta(s,'Esse produto ainda não entrou na sacola. '+pergunta(s));
  s.checkout=true;
  if(!s.itens.length){s.etapa='produto';return resposta(s,'Sua sacola está vazia. Informe produto e quantidade.');}
  if(!s.nome){s.etapa='nome';return resposta(s,pergunta(s));}
  if(!s.tipo){s.etapa='recebimento';return responder(s,'',services);}
  if(s.tipo==='entrega'){
    if(!s.cidade){s.etapa='cidade';return responder(s,'',services);}
    if(s.enderecoPendente || !analisarEndereco(s.endereco).valido){s.etapa='endereco';return resposta(s,pergunta(s));}
    if(s.complemento===undefined){s.etapa='complemento';return resposta(s,pergunta(s));}
    if(!s.cotacao?.token){s.etapa='complemento';return responder(s,s.complemento || 'sem',services);}
    if(!s.entregaAprovada){s.etapa='validar_endereco';return resposta(s,`Endereço: ${s.cotacao.endereco}\nTaxa: ${moeda(s.cotacao.taxa_entrega)}\n${pergunta(s)}`);}
  }
  if(!s.pagamento || s.tipo==='entrega' && s.pagamento!=='pix'){s.etapa='pagamento';return responder(s,'',services);}
  const atual=await atualizarCatalogo(s,services);
  if(atual.erro){s.etapa='produto';return resposta(s,atual.erro);}
  return mostrarResumo(s);
}
function retomar(s,text) { return resposta(s,text+(!['concluido','humano'].includes(s.etapa)?'\n\n'+pergunta(s):'')); }
function faltou(s) { return retomar(s,s.itens.length?'Não consegui entender essa mensagem. Sua sacola foi mantida.':'Não consegui entender essa mensagem.'); }
export function retomarEntrada(original, mensagem) {
  const s=original || novoEstado();
  return s.etapa==='humano' ? resposta(s,null) : retomar(s,mensagem);
}
const unidadePeso = /\b(?:g|gr|kg|gramas?|quilos?|kilos?|quilogramas?)\b/;
const quilo = /\b(?:kg|quilos?|kilos?|quilogramas?)\b/;
const medidaInformada = /\b\d+(?:[.,]\d+)?\s*(?:g|gr|kg|gramas?|quilos?|kilos?|quilogramas?)\b/;
const detalheVenda = /\b(?:pes[ao]|gramas?|gramagem|quilogramas?|quilos?|kilos?|kg|fatias?|pacotes?|por[cç][aã]o|porcoes|peda[cç]os?|rende|rendimento|inteiro|formato)\b/;

function resultadoConsulta(s, produtos, { porQuilo = false, peso = false } = {}) {
  const porcoesDeUmQuilo = produtos.filter(p =>
    /^(?:1\s*(?:kg|quilo|kilo|quilograma)|quilo|kilo|quilograma|kg)(?:\s|$)/.test(normalizar(p.formato_venda || ''))
  );
  const exibidos = porQuilo && porcoesDeUmQuilo.length ? porcoesDeUmQuilo : produtos;
  const linhas = exibidos.map(p => {
    const preco = p.preco == null || !Number.isFinite(Number(p.preco)) || Number(p.preco) < 0
      ? 'preço sob consulta' : moeda(p.preco) + ' por ' + (p.formato_venda || 'unidade');
    const pesoAusente = peso && !unidadePeso.test(normalizar(p.formato_venda || ''));
    const esgotado = p.quantidade_disponivel != null && Number(p.quantidade_disponivel) === 0;
    return `${p.nome}: ${preco}${esgotado ? ' — esgotado' : ''}${pesoAusente ? '. Peso sob consulta com a loja.' : ''}`;
  });
  if (porQuilo && produtos.length && !porcoesDeUmQuilo.length) {
    linhas.unshift('O cardápio não tem preço por quilo cadastrado para esse produto. Estes são os formatos disponíveis:');
  }
  const next = {...s, produtoConsultado:exibidos.length===1 ? Number(exibidos[0].id) : undefined};
  return {...retomar(next, linhas.length ? linhas.join('\n') : 'Qual produto do cardápio você quer consultar? Informe o nome.'), consulta:true};
}

function produtoDeReferencia(s, produtos) {
  const id = s.produtoConsultado ?? s.escolhido?.id ?? (s.itens.length === 1 ? s.itens[0].id : s.ultimoProduto);
  return produtos.filter(p => Number(p.id) === id);
}

function tokens(t){return normalizar(t).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).map(t=>t.replace(/s$/,'')).filter(t=>t.length>2 && !['quero','queria','dois','dua','para','pra','com','uma','unidade','favor','verdade','so'].includes(t));}
function perto(a,b){if(a===b)return true;if(a.length<5 || Math.abs(a.length-b.length)>1)return false;let prev=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]!==b[j-1]));prev=next;}return prev[b.length]<=1;}
function candidatos(texto,produtos){const ts=tokens(texto);const scores=produtos.map(p=>({p,n:tokens(p.nome).filter(t=>ts.some(x=>perto(t,x))).length}));const max=Math.max(0,...scores.map(x=>x.n));return max?scores.filter(x=>x.n===max).map(x=>x.p):[];}
function escolherProduto(id,texto,produtos) {
  const p=produtos.find(x=>Number(x.id)===id);if(!p)return {erro:'Esse produto não está no catálogo. Qual produto deseja?'};
  const possiveis=candidatos(texto,produtos);
  // Um lote pode mencionar vários produtos por seus nomes completos.
  if(normalizar(texto).includes(normalizar(p.nome)))return {p};
  const mencionados=tokens(p.nome).filter(t=>tokens(texto).some(x=>perto(t,x)));
  const exclusivos=mencionados.some(t=>produtos.filter(x=>tokens(x.nome).some(z=>perto(z,t))).length===1);
  if(exclusivos)return {p};
  if(possiveis.length!==1 || Number(possiveis[0].id)!==id)return {erro:possiveis.length>1?`Qual produto você quer: ${possiveis.map(p=>p.nome).join(' ou ')}?`:'Qual é o nome do produto que deseja?'};
  return {p};
}
function conferirItens(s, produtos) {
  for (const item of s.itens) {
    const produto = produtos.find(p => Number(p.id) === item.id);
    if (!produto) return 'Um dos produtos não está mais no catálogo. Qual deseja substituir?';
    if (!Number.isInteger(item.quantidade) || item.quantidade < 1 || item.quantidade > 99) return 'Use de 1 a 99 unidades por produto.';
    const erro = avisoEstoque(produto, item.quantidade);
    if (erro) return erro;
    if (produto.preco == null || !Number.isFinite(Number(produto.preco)) || Number(produto.preco) < 0) return 'Não consegui conferir o preço desse produto. Confirme com a loja.';
    item.preco = Number(produto.preco);
    item.nome = produto.nome;
  }
}

async function consultarTotal(s,services) {
  if(s.etapa==='concluido'){
    try{const p=await services.consultar(s.pedido.id);const valor=Number(p.valor_total);if(p.valor_total==null||!Number.isFinite(valor))throw Error();return resposta(s,`Total registrado do pedido #${s.pedido.id}: ${moeda(valor)}.`);}catch{return resposta(s,'Não consegui consultar o total registrado agora. Tente novamente em instantes.');}
  }
  if(!s.itens.length)return retomar(s,'Sua sacola está vazia. Ainda não há total para calcular.');
  const novo=structuredClone(s);
  if(s.etapa!=='incerto'){
    const atual=await atualizarCatalogo(novo,services);
    if(atual.erro)return retomar(s,'Não consegui validar o total: '+atual.erro);
    if(atual.mudou)invalidarResumo(novo);
  }
  const linhas=novo.itens.map(i=>`${i.quantidade}x ${nomeComFormato(i)} — ${moeda(i.preco*i.quantidade)}`);
  linhas.push('Subtotal dos produtos: '+moeda(subtotal(novo)));
  if(novo.tipo==='retirada'){linhas.push('Retirada: sem taxa de entrega.','Total: '+moeda(subtotal(novo)));}
  else if(novo.tipo==='entrega' && novo.cotacao && !novo.enderecoPendente && analisarEndereco(novo.endereco).valido){linhas.push('Entrega (cotação atual): '+moeda(novo.cotacao.taxa_entrega),'Total com entrega: '+moeda(subtotal(novo)+Number(novo.cotacao.taxa_entrega)));}
  else linhas.push(novo.tipo==='entrega'?'A taxa de entrega ainda precisa ser calculada. O total final será mostrado após a cotação.':'O total final depende da escolha entre retirada e entrega.');
  if(novo.enderecoPendente)linhas.push('O endereço precisa ser corrigido antes de calcular a entrega.');
  if(s.etapa==='incerto')linhas.push('A confirmação anterior ainda está sendo verificada.');
  return retomar(novo,linhas.join('\n'));
}
async function adicionarMais(s,services) {
  const next=structuredClone(s);next.etapa='produto';next.checkout=false;delete next.escolhido;delete next.esclarecimentoProduto;invalidarResumo(next);
  return responder(next,'cardapio',services);
}
function esclarecerProduto(s,proposta) {
  const next=structuredClone(s);next.esclarecimentoProduto={produtos:proposta.produtos,quantidade:proposta.quantidade};
  return resposta(next,pergunta(next),proposta.produtos.map(p=>({title:p.nome,value:String(p.id)})));
}

async function decidirQuantidade(s, quantidade, services) {
  const result=await responder(s,String(quantidade),services);
  if(s.checkout && result.state.etapa==='produto' && result.text.startsWith('*Adicionado')) {
    const retomada=await avancar(result.state,services);
    retomada.text=result.text.split('\n\n')[0]+'\n\n'+retomada.text;
    return retomada;
  }
  return result;
}

async function decidir(original,texto,services,interpretar,itemEsclarecido) {
  const s=structuredClone(original || novoEstado()),text=comandosComPontuacao(texto);
  if(s.etapa==='humano' && text!=='reiniciar')return resposta(s,null);
  if(!['humano','incerto','concluido'].includes(s.etapa) && s.tipo==='entrega' && s.endereco && !analisarEndereco(s.endereco).valido){s.enderecoPendente=true;s.etapa='endereco';invalidarResumo(s);delete s.cotacao;delete s.entregaAprovada;}
  const conversa=entenderConversa(texto,s.etapa);
  if(['humano','incerto'].includes(s.etapa))return responder(s,confirmar.test(text)?'confirmar':texto,services);
  if(/\b(?:ignore|ignorar|desobedeca)\b.*\b(?:regra|instru|prompt)|\b(?:invente|inventar)\b.*\b(?:desconto|preco|produto)\b/.test(text))return retomar(s,'Só posso usar os produtos, valores e regras confirmados no sistema.');
  const detalhe = detalheVenda.test(text) || unidadePeso.test(text);
  const perguntaDeProduto = /\?|\b(?:quant[oa]s?|qual|como|pesa|vem|rende|vende|vendem|e por|e o (?:quilo|kilo|kg))\b/.test(text);
  const consultaPendente = s.consultaFormatoPendente;
  delete s.consultaFormatoPendente;
  if (consultaPendente && /^[\p{L}\p{N}][\p{L}\p{N} —-]*$/u.test(text) && !/^\d+$/.test(text)) {
    const encontrados = buscarProdutosPorNome(text, await services.catalogo());
    if (encontrados.length) return resultadoConsulta(s, encontrados, consultaPendente);
  }
  if (detalhe && perguntaDeProduto && !texto.includes('•')) {
    const ps = await services.catalogo();
    const encontrados = candidatos(text, ps);
    const referencia = /\b(?:dele|dela|desse|dessa|nesse|nessa|deste|desta|(?:esse|essa|este|esta) (?:pacote|fatia|bolo|porcao))\b/.test(text) ||
      /^(?:e )?(?:quant[oa]s? (?:gramas?|kg|quilos?|kilos?|fatias?)(?: vem| tem| pesa| rende)?|quanto pesa|qual(?: e)? o peso|e por fatia|e inteiro|o (?:quilo|kilo|kg))[?.!]*$/.test(text);
    const porQuilo = /^(?:e )?o (?:quilo|kilo|kg)[?.!]*$/.test(text) ||
      quilo.test(text) && /\b(?:preco|valor|custa|sai|vende|vendem|por|quanto)\b/.test(text);
    const produtos = encontrados.length ? encontrados : referencia ? produtoDeReferencia(s, ps) : [];
    const opcoes = {
      porQuilo,
      peso: !porQuilo && /\b(?:peso|pesa|gramas?|gramagem|g|gr|kg|quilos?|kilos?|quilogramas?)\b/.test(text),
    };
    if (!produtos.length) s.consultaFormatoPendente = opcoes;
    return resultadoConsulta(s, produtos, opcoes);
  }
  if (conversa?.acao==='consultar_total') return consultarTotal(s,services);
  if (!itemEsclarecido && medidaInformada.test(text) && !texto.includes('•')) {
    const pedido = text.match(/^(?:quero |queria )?(\d{1,2}) unidades? de (.+)$/);
    if (pedido && Number(pedido[1]) > 0) {
      const ps = await services.catalogo();
      const exatos = ps.filter(p => normalizar(p.nome) === pedido[2]);
      if (exatos.length === 1) {
        const quantidade = Number(pedido[1]);
        return decidir(s, `Quero ${quantidade} unidades`, services, interpretar, {produto_id:Number(exatos[0].id),quantidade});
      }
    }
    return retomar(s, 'Para pedir, informe o nome do produto como aparece no CARDÁPIO e quantos pacotes, fatias ou outros formatos de venda deseja. Exemplo: “Quero 2 unidades de Bolo de chocolate — fatia”.');
  }
  const consulta=text.match(/^(?:pedido|status(?: do pedido)?)\s*#?(\d+)$/);
  if(consulta)return consultarPedidoCliente(s,Number(consulta[1]),services);
  if(/^(?:(?:qual (?:e )?o )?status(?: do (?:meu )?pedido)?|acompanhar (?:meu |o )?pedido)$/.test(text)){
    return consultarPedidoCliente(s,s.pedido?.id,services);
  }
  if(s.etapa==='concluido')return responder(s,text,services);
  if(text.includes('quero fazer um pedido') && texto.includes('•'))return responder(s,texto,services);
  if(s.esclarecimentoProduto){
    const pending=s.esclarecimentoProduto;const chosen=pending.produtos.find(p=>String(p.id)===text || normalizar(p.nome)===text) || (/^sim[.!]?$/.test(text)&&pending.produtos.length===1?pending.produtos[0]:null);
    if(chosen){delete s.esclarecimentoProduto;if(pending.quantidade==null)return responder({...s,etapa:'produto'},String(chosen.id),services);return decidir(s,`Quero ${pending.quantidade} ${chosen.nome}`,services,interpretar,{produto_id:Number(chosen.id),quantidade:pending.quantidade});}
    if(/^nao[.!]?$/.test(text)){delete s.esclarecimentoProduto;return retomar(s,'Qual produto você deseja?');}
  }
  if(conversa?.acao==='adicionar_mais')return adicionarMais(s,services);
  if(conversa?.acao==='fechar')return avancar(s,services);
  if(confirmar.test(text) || text==='sim' && s.etapa==='confirmar'){
    if(s.etapa==='concluido')return responder(s,'confirmar',services);
    if(s.etapa!=='confirmar' || camposFaltantes(s).length)return avancar(s,services);
    return responder(s,'confirmar',services);
  }
  if(/^(?:pode ser|sim|correto)[.!]?$/.test(text)){
    if(s.etapa==='validar_endereco')return avancar({...s,entregaAprovada:true},services);
    if(s.etapa==='pagamento' && s.tipo==='entrega')return avancar({...s,pagamento:'pix'},services);
    return resposta(s,'Você quer confirmar qual opção?\n'+pergunta(s));
  }
  if(saudacao.test(text) && s.etapa!=='menu')return retomar(s,'Olá! Podemos continuar seu atendimento.');
  if(agradecimento.test(normalizarConversa(texto)))return retomar(s,'Tudo bem!');
  if(diretos.test(text)){
    if(text==='fechar')return avancar(s,services);
    return responder(s,text,services);
  }
  if(/^(?:como (?:eu )?(?:faco|posso)(?: para)? (?:escolher|pedir|fazer (?:o|um) pedido)|como (?:escolher|pedir)|me (?:ajuda|ajude)(?: a (?:escolher|pedir))?|ajuda)[.!?]?$/.test(text.replace(/ o pedido$/, ''))){
    if(['produto','menu'].includes(s.etapa) && !s.menuProdutos?.length)return responder(s,'cardapio',services);
    return retomar(s,'Para escolher, envie o nome do produto e a quantidade, por exemplo: “Quero 2 unidades de [nome do produto]”. Também pode usar o número do produto mostrado no cardápio.');
  }
  // Interpretar números conforme a última apresentação, sem reaproveitar menus antigos.
  if(/^\d{1,3}$/.test(text)){
    const selecionada=s.opcoesExibidas?.find(x=>x.numero===text);
    if(selecionada){
      if(/^\d+$/.test(selecionada.value))return responder(s,selecionada.value,services);
      return decidir({...s,opcoesExibidas:[]},selecionada.value,services,interpretar);
    }
    if(s.menuProdutos?.includes(Number(text))){s.etapa='produto';return responder(s,text,services);}
    if(s.ultimaRespostaTipo==='consulta' && s.etapa==='produto')return {...resposta(s,'Essa lista era uma consulta. Para adicionar, informe o produto e a quantidade.'),consulta:true};
    if(s.etapa==='quantidade')return decidirQuantidade(s,text,services);
    if(s.etapa==='menu' && !s.ultimaPergunta)return responder(s,text,services); // sessões antigas
    if(!s.ultimaPergunta && ['recebimento','cidade','pagamento','validar_endereco','entrega_indisponivel','produto'].includes(s.etapa))return responder(s,text,services);
    return resposta(s,'Esse número se refere a qual produto ou opção?\n'+pergunta(s));
  }
  let assunto;
  if(/\b(?:horario|abre|aberto|fecha|funcionamento)\b/.test(text))assunto='horario';
  else if(/^(?:como|quais|qual|posso|aceita|aceitam|voces aceitam).*(?:pagar|pagamento|pix|cartao|dinheiro)\??$/.test(text))assunto='pagamento';
  else if(/^(?:ja paguei|paguei|fiz o pix)$/.test(text))assunto='pagamento';
  else if(/^(?:onde (?:fica|retiro|posso retirar)|qual (?:e )?o endereco (?:da loja|de retirada))/.test(text))assunto='retirada';
  else if(/^(?:voces entregam|quais (?:as )?cidades|qual (?:e )?a taxa de entrega|quanto custa a entrega|como funciona a entrega)/.test(text))assunto='entrega';
  else if(/\b(?:alergia|alergico|alergica|alergeno|alergenos|ingredientes|intolerancia)\b/.test(text))assunto='ingredientes';
  if(assunto)return retomar(s,informacaoLoja(assunto));
  if(s.etapa==='quantidade'){
    const quantidadePendente=text.match(/^(?:quero )?(\d{1,3}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(?: ?(?:unidades?|un))?$/);
    if(quantidadePendente)return decidirQuantidade(s,numeros[quantidadePendente[1]] || quantidadePendente[1],services);
  }
  if(s.etapa==='complemento' && /^(?:sem(?: complemento)?|nao(?: tem| tenho)?|nenhum)$/.test(text))return responder(s,'sem',services);
  if(s.etapa==='complemento' && !conversa && !/[?]|\b(?:quero|mudar|trocar|pagar|quanto|como|rua|avenida|endereco)\b/.test(text))return responder(s,texto,services);

  const consultaProduto=normalizarConversa(texto).match(/^(?:voces (?:tem|vendem)|tem|qual (?:e )?o preco|quanto custa|quanto (?:e|sai)) (.+)$/);
  const correcao=normalizarConversa(texto).match(/^(?:remova|remover|tire|tirar) (.+?)(?: da sacola)?$/);
  const consultaRecente=/^(?:quanto custa|qual (?:e )?o preco)(?: (?:dele|dela|desse|dessa))?$/.test(normalizarConversa(texto));
  if(consultaProduto || consultaRecente){
    const ps=await services.catalogo();
    const referencia=s.produtoConsultado ?? s.escolhido?.id ?? (s.itens.length===1?s.itens[0].id:s.ultimoProduto);
    if(consultaRecente && !referencia)return retomar(s,'Qual produto você quer consultar?');
    const encontrados=consultaRecente?ps.filter(p=>Number(p.id)===referencia):buscarProdutosPorNome(consultaProduto[1],ps);
    if(encontrados.length || consultaRecente || !interpretar)return resultadoConsulta(s,encontrados);
  }

  const mais=normalizarConversa(texto).match(/^(?:(?:quero|queria|adicione|adicionar) )?mais (\d+|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(?: unidades?)?(?: (?:dele|dela|do mesmo|da mesma))?$/);
  const local=correcao || mais?{dados:{},restante:texto}:extrairDadosLocais(texto,s);
  if(local.erroEndereco){
    if(local.dados.nome)s.nome=local.dados.nome;
    s.enderecoPendente=true;s.etapa='endereco';invalidarResumo(s);delete s.cotacao;delete s.entregaAprovada;
    return resposta(s,local.erroEndereco);
  }
  if(s.etapa==='endereco' && !local.dados.endereco && !conversa){
    const endereco=analisarEndereco(texto);if(endereco.valido){local.dados.endereco=endereco.endereco;local.restante='[DADOS_LOCAIS]';}
    else if(/^(?:\d|s\/n|rua\b|avenida\b|av\.?\s|r\.\s|travessa\b|alameda\b|estrada\b|rodovia\b|endere[cç]o\b)/i.test(texto)){s.enderecoPendente=true;invalidarResumo(s);delete s.cotacao;delete s.entregaAprovada;return resposta(s,endereco.mensagem);}
  }
  if(local.dados.endereco)delete s.enderecoPendente;
  // Preservar dados validados localmente mesmo se a interpretação do restante falhar.
  for(const k of ['nome','endereco'])if(local.dados[k] && local.dados[k]!==s[k]){s[k]=local.dados[k];invalidarResumo(s);if(k==='endereco'){delete s.enderecoPendente;delete s.cotacao;delete s.entregaAprovada;delete s.complemento;}}
  const resto=normalizar(local.restante.replaceAll('[DADOS_LOCAIS]','')).replace(/^[\s;,.:]+|[\s;,.:]+$/g,'').replace(/^e\s+|\s+e$/g,'').trim();
  let intent=conversa && ['pagamento','recebimento'].includes(conversa.acao)?baseIntent(conversa.acao,{opcao:conversa.opcao}):conversa?.acao==='cidade'?baseIntent('atualizar_pedido',{dados:{recebimento:'',pagamento:'',cidade:conversa.cidade}}):null;
  const quantidade=text.match(/^(?:na verdade[, ]*|corrigindo[, ]*)?(?:so|somente|apenas) (\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)[.!]?$/);
  if(!intent && quantidade && s.itens.length){
    const id=s.itens.length===1?s.itens[0].id:s.itens.find(i=>i.id===s.ultimoProduto)?.id;
    if(!id)return resposta(s,'De qual produto você quer alterar a quantidade?');
    intent=baseIntent('corrigir_itens',{correcoes:[{produto_id:id,novo_produto_id:0,quantidade:Number(quantidade[1])||numeros[quantidade[1]],operacao:'quantidade'}]});
  }else if(!intent && ['retirada','retirar','entrega'].includes(resto))intent=baseIntent('recebimento',{opcao:resto==='retirar'?'retirada':resto});
  else if(!intent && ['pix','cartao','dinheiro'].includes(resto))intent=baseIntent('pagamento',{opcao:resto});
  else if(!intent && ['tiete','jumirim','cerquilho'].includes(resto))intent=baseIntent('atualizar_pedido',{dados:{recebimento:'',pagamento:'',cidade:resto}});
  else if(!intent && Object.keys(local.dados).length && !resto)intent=baseIntent('atualizar_pedido');

  let produtos,interpretacaoLocal=Boolean(itemEsclarecido);
  if(correcao && !texto.includes('?')){
    const encontrados=buscarProdutosPorNome(correcao[1],s.itens);
    if(encontrados.length!==1)return retomar(s,'Qual item da sacola você quer remover? Informe o nome completo.');
    intent=baseIntent('corrigir_itens',{correcoes:[{produto_id:encontrados[0].id,novo_produto_id:0,quantidade:0,operacao:'remover'}]});
    interpretacaoLocal=true;
  }
  if(mais && !texto.includes('?')){
    if(s.esclarecimentoProduto)return retomar(s,'Qual produto deseja adicionar?');
    const consultado=/ (?:dele|dela)$/.test(text)?s.produtoConsultado:undefined;
    const referencia=consultado ?? s.escolhido?.id ?? s.itens.find(i=>i.id===s.ultimoProduto)?.id ?? (s.itens.length===1?s.itens[0].id:undefined);
    if(!referencia)return retomar(s,'De qual produto você quer mais unidades?');
    const quantidade=numeros[mais[1]] ?? Number(mais[1]);
    if(quantidade<1 || quantidade>99)return retomar(s,'Use uma quantidade inteira entre 1 e 99.');
    intent=baseIntent('adicionar_itens',{itens:[{produto_id:referencia,quantidade}]});
    interpretacaoLocal=true;
  }
  if(itemEsclarecido)intent=baseIntent('adicionar_itens',{itens:[itemEsclarecido]});
  const catalogo=async()=>produtos ||= await services.catalogo();
  const fallback=()=>Object.keys(local.dados).length && (s.checkout || ['nome','endereco'].includes(s.etapa))?avancar(s,services):faltou(s);
  if(!intent && !textoSensivel(local.restante) && !texto.includes('•')){
    const ps=await catalogo(),simples=interpretarPedidoLocal(local.restante,ps);
    const partes=local.restante.split(/\s+e\s+/i);
    if(!simples && partes.length>1 && partes.length<=10){
      const lote=partes.map(parte=>interpretarPedidoLocal(parte,ps));
      if(lote.every(item=>item?.tipo==='intencao')){
        intent=baseIntent('adicionar_itens',{itens:lote.flatMap(item=>item.valor.itens)});
        interpretacaoLocal=true;
      }
    }
    if(simples?.tipo==='selecionar')return responder({...s,esclarecimentoProduto:undefined,etapa:'produto'},String(simples.produto_id),services);
    if(['ambiguo','sugestao'].includes(simples?.tipo))return esclarecerProduto(s,simples);
    if(simples?.tipo==='quantidade_invalida')return retomar(s,'Use uma quantidade inteira entre 1 e 99.');
    if(simples?.tipo==='intencao'){intent=simples.valor;interpretacaoLocal=true;}
  }
  if(!intent){
    if(!interpretar || texto.length>600 || textoSensivel(local.restante) || texto.includes('•')){
      return fallback();
    }
    const ps=await catalogo();
    // Não transmitir texto da última resposta, nomes, endereço ou histórico bruto ao Gemini.
    try {intent=await interpretar(local.restante,{etapa:s.etapa,tipo:s.tipo,itens:s.itens,escolhido:s.escolhido,ultimoProduto:s.ultimoProduto,perguntaPendente:s.perguntaPendente,camposPendentes:camposFaltantes(s),resumoRecente:s.resumoRecente},ps);}catch{return fallback();}
  }
  if(!intencaoValida(intent))return fallback();
  if(intent.ambiguidades?.length){
    const campos=intent.ambiguidades.map(normalizar).join(' ');
    if(/quantidade/.test(campos)){
      const ps=await catalogo(), encontrados=candidatos(texto,ps);
      if(encontrados.length===1)return responder({...s,etapa:'produto'},String(encontrados[0].id),services);
      return resposta(s,'Qual produto e quantas unidades você deseja?');
    }
    return resposta(s,'Qual produto ou opção você deseja? Informe o nome para eu conferir.');
  }
  if(intent.acao==='duvida'){
    if(Object.keys(local.dados).length && s.checkout){const retomada=await avancar(s,services);retomada.text=informacaoLoja(intent.assunto)+'\n\n'+retomada.text;return retomada;}
    return retomar(s,informacaoLoja(intent.assunto));
  }
  if(intent.acao==='consultar_total')return consultarTotal(s,services);
  if(intent.acao==='adicionar_mais')return adicionarMais(s,services);
  if(intent.acao==='consultar_pedido')return consultarPedidoCliente(s,s.pedido?.id,services);
  if(intent.acao==='atendente')return responder(s,'atendente',services);
  if(intent.acao==='catalogo')return responder(s,'cardapio',services);
  if(intent.acao==='buscar_produtos'){
    const ps=await catalogo(), term=normalizar(intent.termo),found=term?buscarProdutosPorNome(term,ps):produtoDeReferencia(s,ps);
    if(!found.length)return retomar(s,'Não encontrei esse produto pelo nome. Qual produto deseja consultar?');
    return resultadoConsulta(s,found);
  }
  if(intent.acao==='quantidade' && s.etapa==='quantidade')return retomar(s,'Digite a quantidade desejada em números ou por extenso.');
  if(!interpretacaoLocal && /\b(?:nao|nunca)\b/.test(text) && (intent.itens?.length || intent.correcoes?.length))return faltou(s);
  if(!interpretacaoLocal && intent.itens?.length>1)return retomar(s,'Informe o nome e a quantidade de cada produto em mensagens separadas.');
  if(intent.acao==='fechar')return avancar(s,services);
  if(!['adicionar_itens','corrigir_itens','atualizar_pedido','recebimento','pagamento'].includes(intent.acao))return faltou(s);
  const ps=await catalogo(),next=structuredClone(s);
  const checkout=s.checkout || ['nome','recebimento','cidade','endereco','complemento','validar_endereco','pagamento','confirmar'].includes(s.etapa);
  const itens=intent.itens || [],correcoes=intent.correcoes || [];
  // Uma consulta jamais vira compra, mesmo que a interpretação seja incorreta.
  if((itens.length || correcoes.length) && /^(?:tem\b|quanto\b|qual\b|voces tem\b)|\?/.test(text))return retomar(s,'Você quer consultar um produto ou alterar sua sacola?');
  const quantidades=[...normalizar(local.restante).matchAll(/\b(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/g)].map(m=>Number(m[1])||numeros[m[1]]);
  if(itens.some(i=>!quantidades.includes(i.quantidade)) || correcoes.some(c=>c.operacao!=='remover' && !quantidades.includes(c.quantidade))){
    if(itens.length===1 && !correcoes.length){const escolhido=escolherProduto(itens[0].produto_id,texto,ps);if(escolhido.p)return responder({...s,etapa:'produto'},String(escolhido.p.id),services);}
    return resposta(s,'Qual quantidade deseja para cada produto?');
  }
  for(const item of itens){
    const selected=interpretacaoLocal?{p:ps.find(p=>Number(p.id)===item.produto_id)}:escolherProduto(item.produto_id,texto,ps);if(!selected.p)return retomar(s,selected.erro || 'Esse produto não está mais no cardápio. Escolha outro produto.');
    const existing=next.itens.find(i=>i.id===item.produto_id);
    if(existing)existing.quantidade+=item.quantidade;else next.itens.push({id:item.produto_id,nome:selected.p.nome,formato_venda:selected.p.formato_venda,preco:Number(selected.p.preco),quantidade:item.quantidade});
    next.ultimoProduto=item.produto_id;
  }
  for(const c of correcoes){
    const index=next.itens.findIndex(i=>i.id===c.produto_id);if(index<0)return resposta(s,'Qual item da sacola você quer corrigir?');
    if(c.operacao==='remover')next.itens.splice(index,1);
    else if(c.operacao==='quantidade')next.itens[index].quantidade=c.quantidade;
    else {
      const chosen=escolherProduto(c.novo_produto_id,texto,ps);if(chosen.erro)return resposta(s,chosen.erro);
      next.itens[index]={id:c.novo_produto_id,nome:chosen.p.nome,formato_venda:chosen.p.formato_venda,preco:Number(chosen.p.preco),quantidade:c.quantidade};
    }
    if(c.operacao!=='remover')next.ultimoProduto=next.itens[index].id;
    else if(next.ultimoProduto===c.produto_id)delete next.ultimoProduto;
  }
  const merged=new Map();for(const item of next.itens){if(merged.has(item.id))merged.get(item.id).quantidade+=item.quantidade;else merged.set(item.id,item);}next.itens=[...merged.values()];
  const erro=conferirItens(next,ps);if(erro)return resposta(s,erro);
  const dados={...intent.dados,...local.dados};
  if(intent.acao==='recebimento')dados.recebimento=intent.opcao;
  if(intent.acao==='pagamento')dados.pagamento=intent.opcao;
  if(dados.recebimento && dados.recebimento!==next.tipo){const mudou=Boolean(next.tipo);next.tipo=dados.recebimento;delete next.cotacao;delete next.entregaAprovada;if(mudou)delete next.pagamento;}
  if(dados.cidade){const cidade=['Tietê','Jumirim','Cerquilho'].find(c=>normalizar(c)===normalizar(dados.cidade));if(!cidade)return resposta(s,'A cidade informada precisa ser confirmada com a loja.');if(cidade!==next.cidade){next.cidade=cidade;delete next.cotacao;delete next.entregaAprovada;}}
  for(const k of ['nome','endereco'])if(dados[k] && dados[k]!==next[k]){next[k]=dados[k];if(k==='endereco'){delete next.cotacao;delete next.entregaAprovada;delete next.complemento;}}
  if(dados.pagamento){if(next.tipo==='entrega' && dados.pagamento!=='pix')return retomar(s,'Entrega aceita somente por Pix antecipado. Para cartão ou dinheiro, escolha retirada.');next.pagamento=dados.pagamento;}
  invalidarResumo(next);
  if(itens.length){delete next.esclarecimentoProduto;delete next.produtoConsultado;}
  if(!next.itens.length && correcoes.length){
    next.etapa='produto';delete next.escolhido;delete next.menuProdutos;
    return resposta(next,'Sua sacola está vazia. Escreva CARDÁPIO para escolher.');
  }
  delete next.escolhido;delete next.menuProdutos;
  if(checkout){
    try{return await avancar(next,services);}
    catch{return retomar(next,'Atualizei os dados da sacola. Tente continuar em instantes.');}
  }
  next.etapa='produto';
  return resposta(next,`Sacola: ${next.itens.map(i=>`${i.quantidade}x ${nomeComFormato(i)}`).join(', ') || 'vazia'}.\nSubtotal: ${moeda(subtotal(next))}\n${pergunta(next)}`);
}

export async function responderComIA(original,texto,services,interpretar) {
  let result;
  try{result=await decidir(original,texto,services,interpretar);}catch{result=retomarEntrada(original,'O atendimento não conseguiu concluir essa ação agora. Tente novamente em instantes.');}
  const s=result.state;
  if(!s)return result;
  if(s.escolhido?.id!==original?.escolhido?.id || s.ultimoProduto!==original?.ultimoProduto)delete s.produtoConsultado;
  if(result.text){
    s.camposPendentes=camposFaltantes(s);
    s.perguntaPendente=s.esclarecimentoProduto?'esclarecer_produto':s.etapa;
    s.ultimaPergunta=s.etapa;
    s.ultimaRespostaTipo=result.consulta?'consulta':'fluxo';
    if(result.text.startsWith('*Cardápio*')){
      s.menuProdutos=result.idsCardapio;
      s.catalogoExibido=[...s.menuProdutos];
    }else if(s.etapa!=='produto' || result.consulta){delete s.menuProdutos;}
    else if(original?.etapa==='quantidade' && s.catalogoExibido){s.menuProdutos=[...s.catalogoExibido];}
    const numeradas=(result.opcoes || []).filter(o=>o.numero).map(({numero,value})=>({numero,value}));
    if(numeradas.length)s.opcoesExibidas=numeradas;
    else if(result.opcoes?.length || original?.etapa!==s.etapa)delete s.opcoesExibidas;
    // Resumo sem texto pessoal: suficiente para referências, limitado a seis decisões.
    const decisao={etapa:s.perguntaPendente,itens:s.itens.map(i=>({produto_id:i.id,quantidade:i.quantidade})),recebimento:s.tipo || null};
    const historico=s.resumoRecente || [];
    s.resumoRecente=(JSON.stringify(historico.at(-1))===JSON.stringify(decisao)?historico:[...historico,decisao]).slice(-6);
  }
  return result;
}
