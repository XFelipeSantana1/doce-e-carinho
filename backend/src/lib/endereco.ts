// Validação sintática. Não comprova que o endereço exista e não corrige seus números.
export function analisarEndereco(valor: unknown, exigirBairro=true): {valido:false;mensagem:string} | {valido:true;endereco:string;numero:string} {
  const erro=(mensagem:string): {valido:false;mensagem:string}=>({valido:false,mensagem});
  if(typeof valor!=='string'||valor.length>250||/[<>{};]/.test(valor)||Array.from(valor).some(c=>c.charCodeAt(0)<32))return erro('Informe rua, número e bairro, separados por vírgulas.');
  const texto=valor.trim().replace(/[.!]$/,'');
  let partes=texto.split(',').map(p=>p.trim());
  if(partes.length===1){
    const m=texto.match(/^(.+?)\s+(?:n[ºo.]?\s*)?(\d[^\s,]*|s\/n)\s+([\p{L}].+)$/iu);
    if(!m)return erro('Informe rua, número e bairro. Exemplo: Rua das Flores, 123, Centro.');
    partes=m.slice(1);
  }
  const [rua,numeroOriginal,bairro]=partes;
  if(!rua||!/^(?:rua|r\.|avenida|av\.?|travessa|tv\.?|alameda|estrada|rodovia|pra[cç]a|largo|viela|via|beco)\s+[\p{L}\d][\p{L}\d .’'º°-]*$/iu.test(rua))return erro('Informe o nome da rua ou avenida antes do número.');
  // Ruas com números no nome precisam de vírgulas para não trocar rua e número da casa.
  if(!texto.includes(',')&&/\d/.test(rua))return erro('Separe a rua, o número da casa e o bairro com vírgulas.');
  const numero=(numeroOriginal||'').replace(/^(?:n[uú]mero|n[ºo.]?)\s*/iu,'').trim().replace(/^sem n[uú]mero$/iu,'S/N');
  if(!/^(?:\d{1,6}(?:[ -]?[a-z])?|s\/n)$/i.test(numero)||(/^\d/.test(numero)&&Number(numero.match(/^\d+/)![0])===0))return erro('O número da casa é inválido. Use, por exemplo, 123 ou 123A; se não houver número, informe S/N. Letras misturadas entre dígitos, como 234d3, não são aceitas.');
  if(exigirBairro&&(!bairro||!/[\p{L}]{2}/u.test(bairro)||!/^[\p{L}\d][\p{L}\d .’'º°/-]*$/u.test(bairro)))return erro('Falta o bairro. Informe rua, número e bairro, separados por vírgulas.');
  if(partes.some(p=>!p))return erro('Há uma parte vazia no endereço. Informe rua, número e bairro.');
  return {valido:true,endereco:[rua,numero,...partes.slice(2)].join(', '),numero};
}
