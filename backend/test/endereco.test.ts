import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import jwt from 'jsonwebtoken';
import {analisarEndereco} from '../src/lib/endereco.js';
import {cotarEntrega,validarCotacao} from '../src/services/entregaService.js';
const casos=JSON.parse(await readFile(new URL('../../bot-whatsapp/test/fixtures/enderecos.json',import.meta.url),'utf8')) as Array<{endereco:string;valido:boolean;numero?:string}>;

test('API aplica os mesmos casos de endereço usados pelo bot',()=>{
 for(const c of casos){const r=analisarEndereco(c.endereco);assert.equal(r.valido,c.valido,c.endereco);if(r.valido)assert.equal(r.numero,c.numero);}
});
test('demonstração também recusa número malformado e bairro ausente antes de calcular taxa',async()=>{
 process.env.ENTREGA_MODO='demonstracao';
 for(const endereco of ['Rua Exemplo, 234d3, Centro','Rua Exemplo, 2eoew2','Rua Exemplo, 123']){
  await assert.rejects(()=>cotarEntrega({whatsapp:'5515000000000',cidade:'Tietê',endereco}),e=>typeof e==='object'&&e!==null&&'status' in e&&e.status===400);
 }
});
test('cotação antiga com número malformado não autoriza criar pedido',()=>{
 process.env.JWT_SECRET='segredo-isolado-para-testar-endereco-123456';process.env.ENTREGA_MODO='demonstracao';
 const token=jwt.sign({finalidade:'entrega',whatsapp:'5515000000000',cidade:'Tietê',endereco:'Rua Exemplo, 234d3, Tietê/SP',complemento:'',distancia_metros:3000,taxa_entrega:9.5,simulada:true},process.env.JWT_SECRET,{algorithm:'HS256',audience:'cotacao-entrega',expiresIn:'15m'});
 assert.throws(()=>validarCotacao(token,'5515000000000'),/cotação/);
});
