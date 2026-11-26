# Doce & Carinho

Sistema de gestão e vendas para uma confeitaria. A vitrine publica o cardápio, o painel gerencia produtos, insumos e pedidos, e o WhatsApp responde a consultas e recebe pedidos.

| Componente | Diretório | Responsabilidade |
|---|---|---|
| Vitrine | `vitrine-cliente/` | Cardápio, busca, sacola e envio ao WhatsApp |
| Painel | `painel-admin/` | Produtos, fichas técnicas, estoque, pedidos e auditoria |
| API | `backend/` | Autenticação, catálogo, pedidos, entregas e uploads |
| Atendimento | `bot-whatsapp/` | Conversa, sacola no Redis e integração com WhatsApp |

A vitrine e o painel usam React, TypeScript e Vite. A API usa Express e MySQL 8.4. O atendimento pode usar WAHA com n8n ou a API oficial da Meta. O Gemini é opcional. Consultas comuns ao catálogo usam os dados da API diretamente.

## Cardápio e atendimento

No painel, abra **Produtos → Editar → Formato de venda**. Informe o que o cliente recebe pelo preço cadastrado. Exemplos de formato incluem `pacote de 60 g`, `fatia de aproximadamente 100 g` e `1 kg`.

- Cadastre um produto por formato comercializado, com preço e ficha técnica próprios. Uma unidade na sacola corresponde ao formato desse cadastro.
- A vitrine mostra o formato junto do preço e na sacola. O WhatsApp consulta o catálogo para responder sobre peso, porção e preço, inclusive durante um pedido.
- Quando a gramagem não estiver cadastrada, o atendimento orienta o cliente a consultar a loja. O preço por quilo é informado quando há um formato de 1 kg cadastrado.
- Antes de registrar o pedido, a API recalcula os preços e verifica o estoque. Se o preço ou o formato mudar durante a confirmação no WhatsApp, o bot apresenta o resumo atualizado para o cliente revisar.

## Executar localmente

Requisitos: Node.js 22 ou superior, npm e Docker com Compose. Copie os arquivos de configuração antes da primeira execução e preencha os valores do seu ambiente.

```bash
cp .env.example .env
cp backend/.env.example backend/.env
cp painel-admin/.env.example painel-admin/.env
cp vitrine-cliente/.env.example vitrine-cliente/.env
cp bot-whatsapp/.env.example bot-whatsapp/.env.local
```

Mantenha as chaves e senhas nos arquivos locais ignorados pelo Git. Variáveis `VITE_*` ficam disponíveis no navegador.

```bash
npm ci
npm ci --prefix backend
npm ci --prefix painel-admin
npm ci --prefix vitrine-cliente
npm ci --prefix bot-whatsapp
docker compose up -d mysql
```

Em um banco novo, aplique [schema.sql](backend/seed/schema.sql) e, se quiser experimentar com dados fictícios, [seed.sql](backend/seed/seed.sql). Em uma base existente, use as alterações aplicáveis de [migracoes.sql](backend/seed/migracoes.sql), que inclui a coluna `produtos.formato_venda`. As imagens enviadas pelo painel ficam na tabela `midias`.

Execute em terminais separados a partir da raiz:

```bash
npm --prefix backend run dev
npm --prefix vitrine-cliente run dev -- --host 0.0.0.0 --port 5173 --strictPort
npm --prefix painel-admin run dev -- --host 0.0.0.0 --port 5175 --strictPort
```

| Serviço | Endereço local |
|---|---|
| API | http://localhost:3000/api/health |
| Vitrine | http://localhost:5173 |
| Painel | http://localhost:5175 |
| Bot | http://localhost:3002/health |

Para iniciar o atendimento com WAHA no ambiente local:

```bash
cd bot-whatsapp
docker compose --env-file .env.local -f compose.local.yaml up -d --build
```

Use [o guia do bot](bot-whatsapp/README.md) para configurar o workflow do n8n e a sessão do WAHA. Para a API oficial, siga [a configuração da Meta](bot-whatsapp/META-CLOUD-API.md). O ambiente de demonstração limita o atendimento ao telefone configurado e pode usar taxas fixas de entrega por cidade. Consulte [as regras de entrega](backend/ENTREGAS.md) para configurar cotações por rota.

## Testes e builds

```bash
npm --prefix backend test
npm --prefix backend run test:integration
npm --prefix bot-whatsapp test
npm --prefix backend run build
npm --prefix painel-admin run build
npm --prefix vitrine-cliente run build
```

A integração do backend requer acesso ao MySQL local e usa um banco temporário separado.

## Documentação

- [Guia do Codespaces](INSTRUCOES.md)
- [Fluxo de pedidos](docs/FLUXO-PEDIDOS.md)
- [Arquitetura](docs/ANALISE-ARQUITETURA.md)
- [Painel administrativo](painel-admin/README.md)
- [Vitrine](vitrine-cliente/README.md)
- [Coordenação do atendimento e Gemini](bot-whatsapp/COORDENACAO-IA.md)
