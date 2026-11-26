import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {responderComIA} from '../src/atendimento-ia.mjs';
import {novoEstado} from '../src/conversa.mjs';
import {analisarEndereco} from '../src/endereco.mjs';
import {mostrarResumo} from '../src/checkout.mjs';
const casos=JSON.parse(await readFile(new URL('./fixtures/enderecos.json',import.meta.url),'utf8'));
const produtos=[{id:10,nome:'Amendoim torrado com mel',preco:11,quantidade_disponivel:20},{id:4,nome:'Trufa tradicional',preco:6.5,quantidade_disponivel:39},{id:5,nome:'Trufa de maracujá',preco:7,quantidade_disponivel:7}];
const cart=()=>({...novoEstado(),etapa:'produto',itens:[{...produtos[0],quantidade:1},{...produtos[1],quantidade:1}]});
function fixture(state=cart()){
 let criado=0,cotado=0,ia=0,catalog=structuredClone(produtos);
 const service={catalogo:async()=>structuredClone(catalog),salvar:async()=>{},cotar:async body=>{cotado++;return{token:'teste',endereco:body.endereco,taxa_entrega:16.4};},criar:async()=>{criado++;return{id:1,valor_total:33.9};},consultar:async()=>({valor_total:33.9})};
 return {get state(){return state;},get criado(){return criado;},get cotado(){return cotado;},get ia(){return ia;},catalog,service,say:async text=>{const r=await responderComIA(state,text,service,async()=>{ia++;return null;});state=r.state;return r;}};
}

test('todos os endereços sintéticos são validados no bot',()=>{
 for(const c of casos){const r=analisarEndereco(c.endereco);assert.equal(r.valido,c.valido,c.endereco);if(r.valido)assert.equal(r.numero,c.numero);}
});

test('consulta do total não avança etapa nem confirma, inclusive com erros de digitação',async()=>{
 for(const text of ['Quero ver o total','qual é o total do pedido?','Quanto deu?','quanto ficou','me passa o total','qro ve o totau','qual o toatl','quero total']){
  const f=fixture();const r=await f.say(text);assert.match(r.text,/17,50/,text);assert.equal(f.state.etapa,'produto',text);assert.equal(f.state.nome,undefined);assert.equal(f.criado,0);assert.equal(f.ia,0,text);assert.deepEqual(f.state.itens.map(i=>i.quantidade),[1,1]);
 }
});

test('total vazio, retirada e entrega pendente distinguem taxa ainda não calculada',async()=>{
 let f=fixture(novoEstado());assert.match((await f.say('total')).text,/vazia/);assert.equal(f.state.etapa,'menu');
 f=fixture({...cart(),tipo:'retirada'});let r=await f.say('total');assert.match(r.text,/Total: R\$\s*17,50/);
 f=fixture({...cart(),tipo:'entrega'});r=await f.say('total');assert.match(r.text,/ainda precisa ser calculada/);assert.doesNotMatch(r.text,/Total com entrega/);
});

test('total durante nome não é salvo como nome e mantém a pergunta pendente',async()=>{
 const f=fixture({...cart(),etapa:'nome',checkout:true});const r=await f.say('Quero ver o total');assert.match(r.text,/17,50/);assert.match(r.text,/Em qual nome/);assert.equal(f.state.nome,undefined);assert.equal(f.state.etapa,'nome');
});

test('roteiro do print: só isso fecha; cartão na entrega explica a regra; mais produtos reabre a sacola',async()=>{
 const f=fixture();await f.say('Somente isso');assert.equal(f.state.etapa,'nome');await f.say('Cliente Teste');await f.say('Quero receber em casa');assert.equal(f.state.tipo,'entrega');await f.say('jumirin');assert.equal(f.state.cidade,'Jumirim');
 const bad=await f.say('Rua Exemplo, 2eoew2');assert.match(bad.text,/número da casa é inválido/);assert.equal(f.state.etapa,'endereco');assert.equal(f.state.endereco,undefined);assert.equal(f.cotado,0);
 await f.say('Rua Exemplo, 123, Centro');assert.equal(f.state.etapa,'complemento');await f.say('nao');assert.equal(f.state.etapa,'validar_endereco');await f.say('sim');assert.equal(f.state.etapa,'pagamento');
 const card=await f.say('QUero pagar no cartao');assert.match(card.text,/somente por Pix/);assert.doesNotMatch(card.text,/Não consegui entender/);assert.equal(f.state.pagamento,undefined);
 await f.say('No pix');assert.equal(f.state.etapa,'confirmar');let r=await f.say('total');assert.match(r.text,/33,90/);assert.equal(f.criado,0);
 r=await f.say('eu queria adicionar mais produtos');assert.equal(f.state.etapa,'produto');assert.match(r.text,/Cardápio/);assert.equal(f.state.nome,'Cliente Teste');assert.equal(f.state.itens.length,2);assert.equal(f.state.confirmacaoPendente,undefined);
 await f.say('Quero 1 trufa de maracuja');assert.equal(f.state.itens.length,3);await f.say('somente isso');assert.equal(f.state.etapa,'confirmar');assert.equal(f.criado,0);assert.equal(f.ia,0);
});

test('endereço inválido não apaga carrinho nem dados pessoais válidos, mas invalida resumo antigo',async()=>{
 const state={...cart(),etapa:'confirmar',checkout:true,nome:'Cliente',tipo:'entrega',cidade:'Tietê',endereco:'Rua Antiga, 123, Centro',complemento:'',entregaAprovada:true,cotacao:{token:'velha',taxa_entrega:9.5},pagamento:'pix'};
 mostrarResumo(state);const f=fixture(state);await f.say('Meu endereço é Rua Nova, 234d3, Centro');assert.equal(f.state.endereco,'Rua Antiga, 123, Centro');assert.equal(f.state.enderecoPendente,true);assert.equal(f.state.nome,'Cliente');assert.equal(f.state.itens.length,2);assert.equal(f.state.cotacao,undefined);assert.equal(f.state.confirmacaoPendente,undefined);
 await f.say('Pode confirmar');assert.equal(f.criado,0);assert.equal(f.state.etapa,'endereco');
});

test('sessão antiga com endereço malformado precisa de correção antes de confirmar',async()=>{
 const s={...cart(),etapa:'confirmar',checkout:true,nome:'Cliente',tipo:'entrega',cidade:'Tietê',endereco:'Rua Exemplo, 234d3',complemento:'',entregaAprovada:true,cotacao:{token:'antiga',taxa_entrega:9.5},pagamento:'pix'};mostrarResumo(s);const f=fixture(s);await f.say('Pode confirmar');assert.equal(f.state.etapa,'endereco');assert.equal(f.criado,0);
});

test('nome e endereço juntos validam o número antes de aceitar dados',async()=>{
 const f=fixture({...cart(),etapa:'nome',checkout:true,tipo:'entrega',cidade:'Tietê'});await f.say('Meu nome é Cliente; meu endereço é Rua Exemplo, 234d3, Centro');assert.equal(f.state.nome,'Cliente');assert.equal(f.state.endereco,undefined);assert.equal(f.state.etapa,'endereco');
 await f.say('Rua Exemplo, 123A, Centro');assert.equal(f.state.endereco,'Rua Exemplo, 123A, Centro');assert.equal(f.state.etapa,'complemento');
});

test('erros no nome do produto geram sugestão, preservam quantidade e exigem escolha',async()=>{
 const f=fixture(novoEstado());let r=await f.say('Qro 2 trufas tradiconais');assert.match(r.text,/Você quis dizer Trufa tradicional/);assert.equal(f.state.itens.length,0);assert.equal(f.criado,0);
 r=await f.say('sim');assert.equal(f.state.itens[0].id,4);assert.equal(f.state.itens[0].quantidade,2);assert.equal(f.criado,0);assert.equal(f.ia,0);
 const g=fixture(novoEstado());await g.say('Quero 2 trufas');assert.equal(g.state.esclarecimentoProduto.produtos.length,2);await g.say('sim');assert.equal(g.state.itens.length,0);await g.say('5');assert.equal(g.state.itens[0].id,5);assert.equal(g.state.itens[0].quantidade,2);
});

test('consulta durante sugestão não perde referência ou quantidade pendente',async()=>{
 const f=fixture(cart());await f.say('Quero 2 trufas tradiconais');let r=await f.say('total');assert.match(r.text,/17,50/);assert.match(r.text,/Você quis dizer/);await f.say('sim');assert.equal(f.state.itens.find(i=>i.id===4).quantidade,3);assert.equal(f.criado,0);
});

test('negações e erros em confirmar/cancelar nunca executam ação financeira ou destroem sacola',async()=>{
 const f=fixture({...cart(),etapa:'confirmar',nome:'Cliente',tipo:'retirada',pagamento:'pix'});mostrarResumo(f.state);const before=structuredClone(f.state.itens);
 for(const text of ['não quero pagar no cartão','não quero fechar','confimar','cancealr']){await f.say(text);assert.equal(f.criado,0);assert.deepEqual(f.state.itens,before);assert.equal(f.state.etapa,'confirmar');}
});

test('preço atualizado na consulta invalida confirmação anterior sem registrar compra',async()=>{
 const state={...cart(),etapa:'confirmar',nome:'Cliente',tipo:'retirada',pagamento:'pix'};mostrarResumo(state);const f=fixture(state);f.catalog[0].preco=12;const r=await f.say('total');assert.match(r.text,/18,50/);assert.equal(f.state.confirmacaoPendente,undefined);assert.equal(f.criado,0);
});

test('total do pedido concluído vem da API e não usa preço atual do catálogo',async()=>{
 const f=fixture({...cart(),etapa:'concluido',pedido:{id:8,valor_total:1}});const r=await f.say('total');assert.match(r.text,/33,90/);assert.equal(f.state.etapa,'concluido');await f.say('somente isso');await f.say('quero mais produtos');assert.equal(f.state.etapa,'concluido');assert.equal(f.criado,0);
});

test('produto fora de ordem durante endereço pode ser adicionado sem aceitar endereço inválido',async()=>{
 const f=fixture({...cart(),etapa:'endereco',checkout:true,nome:'Cliente',tipo:'entrega',cidade:'Tietê'});await f.say('Quero 1 trufa de maracuja');assert.equal(f.state.itens.length,3);assert.equal(f.state.etapa,'endereco');assert.equal(f.state.endereco,undefined);
});

test('fechar com sugestão ou quantidade pendente pede esclarecimento antes de avançar',async()=>{
 const f=fixture();await f.say('Quero 2 trufas tradiconais');await f.say('somente isso');assert.equal(f.state.etapa,'produto');assert.ok(f.state.esclarecimentoProduto);assert.equal(f.criado,0);
 const g=fixture();await g.say('Quero trufa tradicional');await g.say('somente isso');assert.equal(g.state.etapa,'quantidade');assert.equal(g.state.itens[1].quantidade,1);
});

test('consulta entre menu de pagamento e resposta numérica mantém a escolha anunciada',async()=>{
 const f=fixture({...cart(),etapa:'recebimento',nome:'Cliente',checkout:true});
 await f.say('Retirada.');
 assert.equal(f.state.etapa,'pagamento');
 await f.say('Quanto deu?');
 await f.say('2');
 assert.equal(f.state.pagamento,'cartao');
 assert.equal(f.state.etapa,'confirmar');
 assert.equal(f.criado,0);
});

test('entrega por números, com interrupções, usa o Pix e exige aprovação da cotação',async()=>{
 const f=fixture({...cart(),etapa:'nome',checkout:true});
 await f.say('Cliente Teste');
 await f.say('2');
 await f.say('Quanto custa a entrega?');
 await f.say('3');
 assert.equal(f.state.cidade,'Cerquilho');
 await f.say('Rua Exemplo, 10, Centro');
 await f.say('Não tenho.');
 assert.equal(f.state.complemento,'');
 await f.say('1');
 await f.say('1');
 assert.equal(f.state.etapa,'confirmar');
 assert.equal(f.state.pagamento,'pix');
 assert.equal(f.criado,0);
});

test('entende dois itens, consulta preço e altera quantidades sem Gemini',async()=>{
 const f=fixture(novoEstado());
 await f.say('Boa tarde, quero duas trufas tradicionais e três trufas de maracujá.');
 assert.deepEqual(f.state.itens.map(i=>[i.id,i.quantidade]),[[4,2],[5,3]]);
 const preco=await f.say('Quanto custa a trufa tradicional?');
 assert.match(preco.text,/6,50/);
 await f.say('mais 1 dela');
 assert.deepEqual(f.state.itens.map(i=>[i.id,i.quantidade]),[[4,3],[5,3]]);
 await f.say('remova a trufa tradicional da sacola');
 assert.deepEqual(f.state.itens.map(i=>[i.id,i.quantidade]),[[5,3]]);
 await f.say('na verdade só duas');
 assert.equal(f.state.itens[0].quantidade,2);
 assert.equal(f.ia,0);
 assert.equal(f.criado,0);
});

test('repetir total e agradecer não substitui nome pendente nem enche o histórico',async()=>{
 const f=fixture({...cart(),etapa:'nome',checkout:true});
 await f.say('Olá!');
 await f.say('Obrigada!');
 await f.say('Ok.');
 for(let i=0;i<8;i++)await f.say('quanto ficou');
 assert.equal(f.state.nome,undefined);
 assert.equal(f.state.etapa,'nome');
 assert.equal(f.state.resumoRecente.length,1);
 await f.say('Ana Clara');
 assert.equal(f.state.nome,'Ana Clara');
 assert.doesNotMatch(f.state.ultimaPergunta,/Ana Clara/);
});

test('produto escolhido durante checkout retoma o campo pendente após quantidade por extenso',async()=>{
 const f=fixture({...cart(),etapa:'nome',checkout:true});
 await f.say('Quero trufa de maracujá');
 assert.equal(f.state.etapa,'quantidade');
 await f.say('duas unidades');
 assert.equal(f.state.etapa,'nome');
 assert.equal(f.state.itens.find(i=>i.id===5).quantidade,2);
 assert.equal(f.state.nome,undefined);
});

test('revalida preço entre a seleção e quantidade e rejeita quantidades inválidas',async()=>{
 const f=fixture(novoEstado());
 for(const texto of ['quero 0 trufa tradicional','quero 100 trufas tradicionais','quero 2,5 trufas tradicionais','quero -2 trufas tradicionais']){
   assert.match((await f.say(texto)).text,/quantidade inteira/,texto);
   assert.equal(f.state.itens.length,0);
 }
 await f.say('trufa tradicional');
 f.catalog[1].preco=7.5;
 await f.say('2 unidades');
 assert.equal(f.state.itens[0].preco,7.5);
});

test('escolher ID após produto de mesmo nome resolve a ambiguidade sem repetir a pergunta',async()=>{
 const f=fixture(novoEstado());
 f.catalog.push({...produtos[1],id:8});
 await f.say('quero 2 trufas tradicionais');
 assert.equal(f.state.esclarecimentoProduto.produtos.length,2);
 await f.say('8');
 assert.deepEqual(f.state.itens.map(i=>[i.id,i.quantidade]),[[8,2]]);
 assert.equal(f.state.esclarecimentoProduto,undefined);
});

test('mensagem da vitrine durante checkout valida o lote inteiro e descarta o resumo antigo ao importar',async()=>{
 const f=fixture({...cart(),etapa:'confirmar',checkout:true,nome:'Cliente',tipo:'retirada',pagamento:'pix'});
 mostrarResumo(f.state);
 const antes=structuredClone(f.state.itens);
 const cabecalho='Olá! Quero fazer um pedido\n';
 const linha='• 2x Trufa tradicional — R$ 0,01';
 await f.say(cabecalho+linha+'\n• item quebrado');
 assert.deepEqual(f.state.itens,antes);
 await f.say(cabecalho+linha+'\n'+linha);
 assert.deepEqual(f.state.itens.map(i=>[i.id,i.quantidade,i.preco]),[[4,4,6.5]]);
 assert.equal(f.state.etapa,'nome');
 assert.equal(f.state.confirmacaoPendente,undefined);
 assert.equal(f.criado,0);
});
