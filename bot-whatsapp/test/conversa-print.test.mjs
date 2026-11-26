import test from 'node:test';
import assert from 'node:assert/strict';
import { responderComIA } from '../src/atendimento-ia.mjs';
import { interpretarGemini } from '../src/gemini.mjs';

const produtos=[
  {id:10,nome:'Amendoim torrado com mel',preco:8,quantidade_disponivel:20},
  {id:4,nome:'Trufa tradicional',preco:6.5,quantidade_disponivel:39},
  {id:5,nome:'Trufa de maracujá',preco:7,quantidade_disponivel:7},
  {id:6,nome:'Trufa de doce de leite',preco:7.5,quantidade_disponivel:33},
];
const services={catalogo:async()=>structuredClone(produtos)};

test('frases do print são atendidas sem depender de Gemini',async()=>{
  let calls=0;
  const model=async()=>{calls++;throw new Error('IA indisponível');};
  for(const [text,id,quantidade] of [
    ['Quero um amendoim torrado com mel',10,1],
    ['Quero 10 trufas tradicionais',4,10],
    ['Trufas tradicionais 5',4,5],
  ]){
    const r=await responderComIA(null,text,services,model);
    assert.equal(r.state.itens.length,1,text);
    assert.equal(r.state.itens[0].id,id,text);
    assert.equal(r.state.itens[0].quantidade,quantidade,text);
    assert.equal(r.state.itens[0].preco,produtos.find(p=>p.id===id).preco);
    assert.doesNotMatch(r.text,/Não consegui entender/);
  }
  assert.equal(calls,0);
});

test('falha de IA e ajuda não apagam a seleção pelo número do cardápio',async()=>{
  let result=await responderComIA(null,'cardapio',services,null);
  assert.deepEqual(result.state.menuProdutos,[10,4,5,6]);
  result=await responderComIA(result.state,'Uma mensagem que não deu para interpretar',services,async()=>null);
  assert.deepEqual(result.state.menuProdutos,[10,4,5,6]);
  let calls=0;
  result=await responderComIA(result.state,'como faco para escolher o pedido',services,async()=>{calls++;});
  assert.match(result.text,/nome do produto e a quantidade/);
  assert.deepEqual(result.state.menuProdutos,[10,4,5,6]);
  result=await responderComIA(result.state,'4',services,null);
  assert.equal(result.state.etapa,'quantidade');assert.equal(result.state.escolhido.id,4);
  result=await responderComIA(result.state,'5',services,null);
  assert.equal(result.state.itens[0].id,4);assert.equal(result.state.itens[0].quantidade,5);
  // O fluxo pede o próximo número: o catálogo ainda precisa ser utilizável.
  result=await responderComIA(result.state,'6',services,null);
  assert.equal(result.state.escolhido.id,6);assert.equal(result.state.etapa,'quantidade');assert.equal(calls,0);
});

test('ajuda recupera sessão antiga que perdeu as opções e mostra cardápio utilizável',async()=>{
  const state={etapa:'produto',itens:[],ultimaPergunta:'Não consegui entender',ultimaRespostaTipo:'fluxo'};
  let r=await responderComIA(state,'como faco para escolher o pedido',services,null);
  assert.match(r.text,/Cardápio/);assert.ok(r.state.menuProdutos.includes(4));
  r=await responderComIA(r.state,'4',services,null);assert.equal(r.state.escolhido.id,4);
});

test('consulta, negação, produto ambíguo ou indisponível não vira inclusão local',async()=>{
  for(const text of ['Tem trufa tradicional?', 'Não quero um amendoim torrado com mel','Quero duas trufas','Quero 40 trufas tradicionais','Quero -2 trufas tradicionais','Quero 2,5 trufas tradicionais']){
    const r=await responderComIA(null,text,services,null);
    assert.equal(r.state.itens.length,0,text);
  }
  const noStock={catalogo:async()=>produtos.map(p=>({...p,quantidade_disponivel:0}))};
  const r=await responderComIA(null,'Quero um amendoim torrado com mel',noStock,null);
  assert.equal(r.state.itens.length,0);assert.match(r.text,/Amendoim torrado com mel.*esgotado/);
});

test('consulta de produto não ativa números antigos que não aparecem na resposta',async()=>{
  let r=await responderComIA(null,'cardapio',services,null);
  r=await responderComIA(r.state,'Tem de maracujá?',services,async()=>({acao:'buscar_produtos',opcao:'',assunto:'',termo:'maracujá',quantidade:0,itens:[]}));
  assert.equal(r.state.menuProdutos,undefined);
  r=await responderComIA(r.state,'4',services,null);assert.equal(r.state.itens.length,0);assert.equal(r.state.escolhido,undefined);
  r=await responderComIA(r.state,'4',services,null);assert.equal(r.state.escolhido,undefined);
});

test('produto reconhecido sem quantidade pergunta quantidade sem inventar unidade',async()=>{
  const r=await responderComIA(null,'Quero trufas tradicionais',services,null);
  assert.equal(r.state.etapa,'quantidade');assert.equal(r.state.escolhido.id,4);assert.equal(r.state.itens.length,0);
});

test('Gemini registra apenas motivo técnico e respeita timeout configurado',async()=>{
  const logs=[];
  const env={GEMINI_ENABLED:'true',GEMINI_API_KEY:'falsa',GEMINI_TIMEOUT_MS:'1200'};
  const r=await interpretarGemini('Mensagem de teste',null,produtos,{env,fetcher:async(_url,options)=>{
    assert.ok(options.signal instanceof AbortSignal);
    throw new DOMException('Não expor corpo ou credencial','TimeoutError');
  },diagnosticar:s=>logs.push(s)});
  assert.equal(r,null);assert.deepEqual(logs,[{tipo:'timeout'}]);
});

test('avisa o nome do produto esgotado pelo número do cardápio e pela sacola da vitrine', async () => {
  const catalogo = async () => [{...produtos[1], quantidade_disponivel: '0'}, produtos[2]];
  const menu = await responderComIA(null, 'cardapio', {catalogo});
  assert.match(menu.text, /4 — Trufa tradicional/);
  assert.ok(!menu.opcoes.some(opcao => opcao.value === '4'));

  const peloNumero = await responderComIA(menu.state, '4', {catalogo});
  assert.match(peloNumero.text, /Trufa tradicional.*esgotado/);
  assert.deepEqual(peloNumero.state.itens, []);
  const outro = await responderComIA(peloNumero.state, '5', {catalogo});
  assert.equal(outro.state.etapa, 'quantidade');

  const vitrine = await responderComIA(null, 'Quero fazer um pedido\n• 2x Trufa tradicional — R$ 13,00', {catalogo});
  assert.match(vitrine.text, /Trufa tradicional.*esgotado/);
  assert.deepEqual(vitrine.state.itens, []);
});
