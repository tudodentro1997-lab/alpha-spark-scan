<<<<<<< HEAD
# Memoria Principal

Esta e a memoria operacional principal do Alpha Spark Scan.

## Regras Fixas

- Admin pode manter Futures com LONG e SHORT.
- Publico deve operar somente Spot.
- Publico nao deve ter short automatico.
- Executor Spot publico real ainda precisa de executor isolado por usuario.
- Analise Hold/Fundamentalista ja foi validada pelo usuario; nao mexer sem pedido explicito.
- Modo TEST do Nexus automatico deve simular o funil real e nunca enviar ordem real.
- Mudancas em execucao, risco, stop, TP, monitor, exchange ou backtest exigem validacao objetiva.

## Fluxo Obrigatorio

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> REPORTAR`

Se houver commit:

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> COMMITAR NO GITHUB`

## Ultima Migracao

Em 2026-06-05, o arquivo legado `CEREBRO_ALPHA_SPARK.md` foi migrado para este sistema Obsidian Brain.

Notas conectadas:

- [[regras_para_ia]]
- [[arquitetura_atual]]
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]
- [[decisoes_importantes]]
- [[changelog]]
- [[roadmap]]
=======
# Memória Principal — Alpha Spark Scan

Links principais: [[mapa_mental]] · [[regras_para_ia]] · [[arquitetura_atual]] · [[regras_nexus]] · [[backtest]] · [[bugs_abertos]] · [[changelog]] · [[roadmap]]

## Visão geral

O **Alpha Spark Scan** é um aplicativo de análise de criptomoedas com foco em:

- análise gráfica manual;
- varredura automática de oportunidades;
- radar Nexus;
- análise fundamentalista de moedas;
- ICO Scanner;
- leitura por imagem/screenshot;
- backtests para validar qualidade dos sinais;
- futura execução assistida ou automática, somente após validação forte e análise legal.

## Estratégia atual do produto

- O lançamento inicial deve priorizar análise, radar e validação de sinais.
- O foco inicial deve ser mercado Spot.
- Futures não deve ser prioridade no lançamento por risco regulatório e operacional.
- Execução automática real deve ficar desativada até o Nexus provar consistência em backtest, forward test e ambiente controlado.
- O Nexus assistido pode entrar nos planos pagos antes da execução automática.
- O app precisa transmitir confiança, segurança e clareza para usuários iniciantes e intermediários.

## Stack conhecida

- Backend: Node/Express.
- Banco de dados: MongoDB Atlas.
- Autenticação: Firebase/Auth.
- Exchanges: Binance e Bybit como principais integrações.
- Gráficos: Lightweight Charts.
- Possível mobile: Capacitor/Android.
- Hospedagem estudada: VPS Linux, Render, Railway, Contabo.

## Módulos principais

### Nexus
Motor de oportunidade responsável por monitorar ativos, identificar setups e sinalizar oportunidades com base em análise técnica, volume, tendência, risco e contexto. Ver [[regras_nexus]].

### Varredura automática
Busca ativos com oportunidade no mercado usando filtros técnicos, volume, volatilidade, padrões gráficos e score.

### Análise manual
Permite escolher uma moeda específica e receber análise gráfica/fundamental com suporte, resistência, tendência, indicadores e risco.

### Backtest
Deve simular operações como se estivesse em tempo real, sem usar informação futura. Precisa medir win rate, profit factor, drawdown, risco, slippage, taxas e qualidade dos sinais. Ver [[backtest]].

### ICO Scanner
Busca projetos em pré-venda/ICO e avalia utilidade, equipe, tokenomics, vesting, auditoria, comunidade, risco e potencial.

## Regras críticas

- Usar candles fechados para confirmação.
- Não usar dados futuros em backtest.
- Não criar motores paralelos sem justificativa e registro.
- A lógica validada no backtest precisa ser a mesma usada no scan ao vivo.
- Considerar taxas, slippage, spread e liquidez.
- Separar claramente análise manual, varredura automática e Nexus.
- Não inflar score com indicadores repetidos dizendo a mesma coisa.
- Registrar toda decisão importante nesta pasta em [[decisoes_importantes]].

## Problemas recorrentes que devem ser evitados

- Backtest validar uma lógica diferente da produção.
- Motor manual e motor automático divergirem.
- Uso de candle aberto como se estivesse confirmado.
- Score alto sem volume real.
- Sinais demais sem qualidade.
- Sinais raros demais que tornam o app pouco útil.
- TP/SL matemático forçado sem contexto técnico.
- Falta de registro das mudanças feitas por IA.

## Objetivo imediato

Melhorar a confiabilidade da análise manual, varredura automática, Nexus e backtest antes do lançamento público.

## Objetivo estratégico

Transformar o Alpha Spark Scan em uma central de inteligência de cripto com análise técnica, fundamentalista, radar de oportunidades, ICO Scanner, gestão de risco e histórico de performance validado.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
