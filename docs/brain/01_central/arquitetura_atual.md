# Arquitetura Atual

Resumo vivo da arquitetura conhecida do Nexus.

## Objetivo

Registrar a arquitetura para evitar solucoes duplicadas, motores paralelos e mudancas incompatíveis entre Nexus, analise manual, varredura, backtest e produto publico.

## Identidade Publica

- A marca publica do app passa a ser **Nexus**.
- O nome tecnico legado `alpha-spark-scan` pode permanecer em pasta, repositorio, package id Android, Firebase e chaves internas ate uma migracao planejada.
- Mudanca visual de marca nao deve alterar credenciais, appId, authDomain, storage keys, secrets, banco ou URLs de deploy sem decisao estrutural propria.

## Camadas Principais

### Frontend

Responsavel por:

- interface do usuario;
- dashboard e overview;
- telas de analise grafica, fundamentalista, ICO e Live Pro;
- login/cadastro;
- planos, creditos e recursos premium;
- exibicao do radar, sinais e leituras do Nexus.

### Backend

Responsavel por:

- buscar candles e dados de mercado;
- calcular indicadores;
- executar varreduras;
- processar analise manual;
- integrar exchanges;
- consultar APIs externas;
- controlar limites de usuario;
- persistir resultados no banco;
- proteger rotas e dados.

### Banco de Dados

Responsavel por armazenar:

- usuarios;
- planos;
- creditos;
- analises feitas;
- historico de sinais;
- logs do Nexus;
- trades TEST/REAL;
- resultados de backtest;
- configuracoes;
- dados de auditoria.

### Integracoes Externas

Possiveis integracoes:

- Binance;
- Bybit;
- CoinGecko;
- Alternative.me Fear & Greed;
- APIs de funding/open interest quando disponiveis;
- fontes de ICO, tokenomics e seguranca.

## Areas Criticas

### Motor de Analise

O projeto nao deve ter varios motores concorrentes gerando respostas diferentes sem documentacao.

Se houver mais de um motor, registrar:

- nome;
- funcao;
- onde e usado;
- diferenca entre eles;
- fonte de verdade.

Fonte de verdade atual:

- `backend/src/services/analysis/index.js` e o motor oficial usado pelo backend atual para analise manual, varredura automatica, Radar e Nexus.
- `server/utils/AnalysisEngine.js` pertence a arvore legada `server/` e nao deve ser usado para auditar o Nexus atual.
- `src/lib/trading-brain.ts` e auxiliar de UI/explicacao, nao substitui o motor oficial.

Entrada de producao:

- `package.json` raiz: `npm start` executa `backend/server.js`.
- `render.yaml`: `startCommand: npm start`, portanto tambem sobe `backend/server.js`.
- `server/index.js` e `server/routes/*` ficam classificados como legado ate decisao explicita de remocao.

### Backtest

O backtest precisa usar a mesma logica do motor real ou deixar explicito que e simulacao experimental.

### Execucao Real

Execucao automatica ou assistida exige:

- gestao segura de API keys;
- isolamento por usuario;
- logs detalhados;
- Risk Guard;
- limite diario;
- modo TEST antes do REAL;
- aviso claro de risco.

## Regra Arquitetural

Evitar motor paralelo. Quando uma nova logica for necessaria, preferir integrar ao motor existente ou registrar decisao em [[decisoes_importantes]].

## Areas Relacionadas

- [[regras_nexus]]
- [[nexus_execucao]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[api_exchanges]]
- [[banco_de_dados]]
- [[infraestrutura]]
- [[seguranca]]
- [[backtest]]
