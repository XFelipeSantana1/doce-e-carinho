/** Complementa a demonstração com doces clássicos e bolo em duas porções. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RowDataPacket } from "mysql2";
import pool from "../src/config/db.js";
import { guardarMidia, prepararMidias } from "../src/services/uploadService.js";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
interface LinhaId extends RowDataPacket { id: number }

async function idDaCategoria(nome: string): Promise<number> {
  await pool.execute("INSERT IGNORE INTO categorias (nome) VALUES (?)", [nome]);
  const [linhas] = await pool.execute<LinhaId[]>("SELECT id FROM categorias WHERE nome = ?", [nome]);
  return linhas[0].id;
}
async function idDoInsumo(nome: string, unidade: "g" | "ml", estoque: number, minimo: number, custo: number): Promise<number> {
  await pool.execute(
    `INSERT INTO insumos (nome, unidade_medida, quantidade_atual, quantidade_minima, custo_unitario)
     SELECT ?, ?, ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM insumos WHERE nome = ?)`,
    [nome, unidade, estoque, minimo, custo, nome],
  );
  const [linhas] = await pool.execute<LinhaId[]>("SELECT id FROM insumos WHERE nome = ? ORDER BY id LIMIT 1", [nome]);
  return linhas[0].id;
}
async function importarFoto(nome: string): Promise<string> {
  const bytes = await readFile(path.join(raiz, "midias", "catalogo-tradicional", nome));
  await guardarMidia(nome, "image/jpeg", bytes);
  return `/uploads/${nome}`;
}
async function criarProduto(
  nome: string, descricao: string, formato: string, preco: number, categoriaId: number,
  imagemUrl: string | null, ficha: Array<[number, number]>,
): Promise<void> {
  const conexao = await pool.getConnection();
  try {
    await conexao.beginTransaction();
    await conexao.execute(
      `INSERT INTO produtos (nome, descricao, formato_venda, preco, categoria_id, imagem_url)
       SELECT ?, ?, ?, ?, ?, ? FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM produtos WHERE nome = ?)`,
      [nome, descricao, formato, preco, categoriaId, imagemUrl, nome],
    );
    const [produtos] = await conexao.execute<LinhaId[]>(
      "SELECT id FROM produtos WHERE nome = ? ORDER BY id LIMIT 1", [nome],
    );
    await conexao.execute("UPDATE produtos SET formato_venda = ? WHERE id = ? AND formato_venda IS NULL", [formato, produtos[0].id]);
    await conexao.query("INSERT IGNORE INTO produto_insumo (produto_id, insumo_id, quantidade_necessaria) VALUES ?", [ficha.map(([insumoId, quantidade]) => [produtos[0].id, insumoId, quantidade])]);
    await conexao.commit();
  } catch (erro) {
    await conexao.rollback();
    throw erro;
  } finally {
    conexao.release();
  }
}

async function completarFormatosDoCatalogo(): Promise<void> {
  const formatos = [
    ["unidade", ["Cone doce tradicional", "Cone de morango", "Cone de morango gourmet", "Cone brigadeiro gourmet", "Trufa tradicional", "Trufa de maracujá", "Trufa de doce de leite"]],
    ["bandeja com 8 pedaços", ["Pão de mel tradicional", "Pão de mel com amêndoas", "Pão de mel com coco"]],
    ["pacote de 60 g", ["Doce de amêndoa com doce de leite", "Amendoim torrado com mel"]],
    ["bolo individual de aproximadamente 60 g", ["Bolo de amêndoa com doce de leite"]],
    ["pacote de 50 g", ["Paçoca de amendoim"]],
  ] as const;
  for (const [formato, nomes] of formatos) {
    await pool.query("UPDATE produtos SET formato_venda = ? WHERE formato_venda IS NULL AND nome IN (?)", [formato, nomes]);
  }
  await pool.execute(
    "UPDATE produtos SET formato_venda = ? WHERE nome = ? AND formato_venda = ?",
    ["pacote de 60 g", "Amendoim torrado com mel", "pacote"],
  );
}
async function executar(): Promise<void> {
  await prepararMidias();
  const [docesId, sobremesasId] = await Promise.all([idDaCategoria("Doces de festa"), idDaCategoria("Bolos e sobremesas")]);
  const [leite, chocolate, coco, manteiga] = await Promise.all([
    idDoInsumo("Leite condensado", "ml", 6000, 1500, 0.012), idDoInsumo("Chocolate meio amargo", "g", 1800, 500, 0.018),
    idDoInsumo("Coco ralado", "g", 1200, 300, 0.016), idDoInsumo("Manteiga", "g", 900, 250, 0.024),
  ]);
  const [farinha, acucar, ovo, oleo, cacau, fermento] = await Promise.all([
    idDoInsumo("Farinha de trigo", "g", 5000, 1000, 0.01),
    idDoInsumo("Açúcar", "g", 5000, 1000, 0.01),
    idDoInsumo("Ovo sem casca", "g", 1500, 300, 0.02),
    idDoInsumo("Óleo vegetal", "ml", 2000, 400, 0.01),
    idDoInsumo("Cacau em pó", "g", 1000, 200, 0.05),
    idDoInsumo("Fermento químico", "g", 300, 50, 0.04),
  ]);
  const [brigadeiro, beijinho] = await Promise.all([importarFoto("brigadeiro.jpg"), importarFoto("beijinho.jpg")]);
  await criarProduto("Brigadeiro tradicional", "Brigadeiro de chocolate com granulado, preparado artesanalmente.", "unidade", 3.5, docesId, brigadeiro, [[leite, 25], [chocolate, 10], [manteiga, 3]]);
  await criarProduto("Beijinho de coco", "Doce de leite condensado, coco ralado e finalização delicada.", "unidade", 3.5, sobremesasId, beijinho, [[leite, 25], [coco, 12], [manteiga, 3]]);
  const fichaBolo: Array<[number, number]> = [
    [farinha, 240], [acucar, 160], [ovo, 150], [oleo, 80], [cacau, 40],
    [fermento, 12], [leite, 120], [chocolate, 80],
  ];
  await criarProduto("Bolo de chocolate — fatia", "Bolo de cacau com cobertura de chocolate.", "fatia de aproximadamente 100 g", 9, sobremesasId, null,
    fichaBolo.map(([id, quantidade]) => [id, quantidade / 8]));
  await criarProduto("Bolo de chocolate — inteiro", "Bolo de cacau com cobertura de chocolate. Rende cerca de 8 fatias.", "bolo inteiro de aproximadamente 800 g", 64, sobremesasId, null, fichaBolo);
  await completarFormatosDoCatalogo();
  console.log("Catálogo tradicional incluído com sucesso.");
}
void executar().catch((erro: unknown) => { console.error("Não foi possível incluir o catálogo tradicional:", erro); process.exitCode = 1; }).finally(async () => { await pool.end(); });
