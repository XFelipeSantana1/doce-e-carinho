import { test } from 'node:test';
import assert from 'node:assert/strict';
import { responderComIA } from '../src/atendimento-ia.mjs';
import { mostrarResumo } from '../src/checkout.mjs';

const pacote = {id:1,nome:'Amendoim torrado com mel',preco:'11.00',formato_venda:'pacote de 60 g',quantidade_disponivel:10};
const fatia = {id:2,nome:'Bolo de chocolate — fatia',preco:'9.00',formato_venda:'fatia de aproximadamente 100 g',quantidade_disponivel:10};
const inteiro = {id:3,nome:'Bolo de chocolate — inteiro',preco:'64.00',formato_venda:'bolo inteiro de aproximadamente 800 g',quantidade_disponivel:4};
const servicos = (...produtos) => ({catalogo:async () => produtos});
const estado = {etapa:'quantidade',escolhido:{id:1,nome:pacote.nome},itens:[]};

test('responde peso de pacote durante a escolha sem consumir a quantidade', async () => {
  const services = servicos(pacote, fatia);
  const consulta = await responderComIA(estado,'Quantas gramas vêm no pacote de amendoim?',services);
  assert.match(consulta.text,/R\$\s11,00 por pacote de 60 g/);
  assert.deepEqual(consulta.state.itens,[]);
  assert.equal(consulta.state.etapa,'quantidade');
  const escolha = await responderComIA(consulta.state,'2',services);
  assert.equal(escolha.state.itens[0].quantidade,2);
});

test('apresenta os formatos do bolo e só informa preço por quilo cadastrado', async () => {
  const pergunta = 'Quanto custa o quilo do bolo de chocolate?';
  const semQuilo = await responderComIA(null,pergunta,servicos(fatia, inteiro));
  assert.match(semQuilo.text,/não tem preço por quilo cadastrado/);
  assert.match(semQuilo.text,/por fatia de aproximadamente 100 g/);
  assert.match(semQuilo.text,/por bolo inteiro de aproximadamente 800 g/);

  const quilo = {id:4,nome:'Bolo de chocolate — 1 kg',preco:'80.00',formato_venda:'1 kg'};
  const comQuilo = await responderComIA(null,pergunta,servicos(fatia, inteiro, quilo));
  assert.match(comQuilo.text,/R\$\s80,00 por 1 kg/);
  assert.doesNotMatch(comQuilo.text,/por fatia|por bolo inteiro/);

  const pedidoPorPeso = await responderComIA(null,'Quero 2 kg de bolo de chocolate',servicos(fatia, inteiro));
  assert.deepEqual(pedidoPorPeso.state.itens,[]);
});

test('produto sem gramagem cadastrada informa que o peso está sob consulta', async () => {
  const result = await responderComIA(null,'Quanto pesa o amendoim?',servicos({...pacote,formato_venda:'pacote'}));
  assert.match(result.text,/Peso sob consulta com a loja/);
});

test('importa bolo com travessão nos formatos atual e anterior da mensagem da vitrine', async () => {
  for (const linha of [
    '• 2x Bolo de chocolate — fatia — R$ 0,01 (fatia de aproximadamente 100 g)',
    '• 2x Bolo de chocolate — fatia (fatia de aproximadamente 100 g) — R$ 0,01',
  ]) {
    const result = await responderComIA(null,'Olá! Quero fazer um pedido\n'+linha,servicos(fatia, inteiro));
    assert.equal(result.state.etapa,'nome');
    assert.equal(result.state.itens[0].id,fatia.id);
    assert.match(result.text,/R\$\s18,00/);
  }
});

test('uma pergunta sem nome pode ser completada em outra mensagem', async () => {
  const services = servicos(pacote);
  const consulta = await responderComIA(null,'Quantas gramas vêm no pacote?',services);
  assert.match(consulta.text,/Informe o nome/);
  const result = await responderComIA(consulta.state,'Amendoim',services);
  assert.match(result.text,/pacote de 60 g/);
  assert.deepEqual(result.state.itens,[]);
});

test('compra por quantidade explícita funciona com peso no nome cadastrado', async () => {
  const quilo = {id:4,nome:'Bolo de chocolate — 1 kg',preco:'80.00',formato_venda:'1 kg',quantidade_disponivel:3};
  const result = await responderComIA(null,'Quero 2 unidades de Bolo de chocolate — 1 kg',servicos(quilo));
  assert.equal(result.state.itens[0].id,quilo.id);
  assert.equal(result.state.itens[0].quantidade,2);
});


test('mudança no peso pede nova confirmação mesmo com preço igual', async () => {
  const anterior = {
    etapa:'pagamento',tipo:'retirada',nome:'Cliente',pagamento:'pix',
    itens:[{id:pacote.id,nome:pacote.nome,quantidade:2,preco:11,formato_venda:pacote.formato_venda}],
  };
  mostrarResumo(anterior);
  const services = servicos({...pacote,formato_venda:'pacote de 70 g'});
  services.salvar = async () => assert.fail('Pedido confirmado com o peso antigo');
  const atual = await responderComIA(anterior,'confirmar',services);
  assert.match(atual.text,/Confira o resumo atualizado/);
  assert.match(atual.text,/pacote de 70 g/);
  assert.equal(atual.state.etapa,'confirmar');
});
