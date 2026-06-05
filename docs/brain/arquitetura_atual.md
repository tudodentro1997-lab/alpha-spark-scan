<<<<<<< HEAD
# Arquitetura Atual

Resumo vivo da arquitetura do Alpha Spark Scan.

## Frentes Principais

- Frontend React/Vite.
- Backend Node/Express.
- MongoDB/Mongoose para persistencia.
- Exchange adapters para dados e execucao.
- Nexus para analise, decisao, execucao e monitoramento.
- Modulos de analise grafica, radar, manual, fundamentalista e ICO.

## Areas Relacionadas

- [[regras_nexus]]
- [[nexus_execucao]]
- [[varredura_automatica]]
- [[analise_manual]]
- [[api_exchanges]]
- [[banco_de_dados]]
- [[infraestrutura]]
- [[seguranca]]

## Regra Arquitetural

Evitar motor paralelo. Quando uma nova logica for necessaria, preferir integrar ao motor existente ou registrar decisao em [[decisoes_importantes]].
=======
# Arquitetura Atual — Alpha Spark Scan

## Objetivo deste arquivo

Registrar a arquitetura conhecida do projeto para evitar que IAs criem soluções duplicadas, motores paralelos ou mudanças incompatíveis.

## Camadas principais

### Frontend

Responsável por:

- interface do usuário;
- telas de análise;
- dashboard;
- login/cadastro;
- exibição de gráficos;
- planos e limites;
- visualização de sinais do Nexus;
- leitura de resultados da varredura automática.

### Backend

Responsável por:

- buscar candles e dados de mercado;
- calcular indicadores;
- executar varreduras;
- processar análise manual;
- integrar exchanges;
- consultar APIs externas;
- controlar limites de usuário;
- persistir resultados no banco;
- proteger rotas e dados.

### Banco de dados

Responsável por armazenar:

- usuários;
- planos;
- créditos;
- análises feitas;
- histórico de sinais;
- logs do Nexus;
- resultados de backtest;
- dados de auditoria;
- preferências do usuário.

### Autenticação

Deve cobrir:

- login com Google;
- login com email/senha;
- criação de conta;
- recuperação de senha;
- confirmação de email, se implementado;
- proteção de rotas privadas.

### Integrações externas

Possíveis integrações conhecidas:

- Binance;
- Bybit;
- CoinGecko;
- Alternative.me Fear & Greed;
- TradingView como referência visual/link;
- APIs de funding/open interest, quando disponíveis;
- fontes de ICO e tokenomics.

## Áreas críticas

### 1. Motor de análise

O projeto não deve ter vários motores concorrentes gerando respostas diferentes sem documentação.

Regra: se existir mais de um motor, registrar:

- nome;
- função;
- onde é usado;
- diferença entre eles;
- qual é a fonte de verdade.

### 2. Backtest

O backtest precisa usar a mesma lógica do motor real ou deixar explícito que é apenas simulação experimental.

### 3. Execução real

Execução automática ou assistida exige:

- gestão de API keys com criptografia;
- isolamento por usuário;
- logs detalhados;
- trava de risco;
- limite diário;
- modo simulado antes do real;
- aviso claro de risco.

### 4. Planos e créditos

Toda mudança em planos, limites ou créditos precisa ser registrada em `decisoes_importantes.md`.

## Padrão recomendado

A arquitetura deve favorecer:

- clareza;
- rastreabilidade;
- logs;
- testes;
- separação de responsabilidades;
- reaproveitamento do mesmo motor entre análise, varredura e backtest;
- menor risco de divergência entre produção e simulação.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
