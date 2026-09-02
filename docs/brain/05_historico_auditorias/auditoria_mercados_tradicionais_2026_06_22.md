# Auditoria de Forex, acoes e commodities - 2026-06-22

## Veredito

A primeira implementacao nao estava pronta para uso confiavel. Ela misturava contratos de cripto com mercados tradicionais, duplicava requisicoes ao Yahoo Finance, rotulava candles diarios como 4h e podia encaminhar sinais tradicionais para componentes desenhados para Binance.

Depois das correcoes desta auditoria, Forex, acoes e commodities estao adequados para **analise e observacao de sinais**. A execucao automatica permanece deliberadamente desabilitada ate existir broker, reconciliacao de ordens e protecao de posicao proprios para esses mercados.

## Problemas corrigidos

- `4h` no Yahoo era convertido para `1d`. Agora busca `1h` e agrega OHLCV em blocos de quatro horas, respeitando intervalos de sessao.
- `XAUUSD` era interpretado como Forex (`XAUUSD=X`) antes do mapeamento de commodities. Agora normaliza para `GC=F`.
- `since` era ignorado pelo adaptador, comprometendo avaliacao temporal. Agora define `period1` corretamente.
- A interface adicionava `USDT` a AAPL, GOLD e pares Forex. O sufixo agora e exclusivo de cripto.
- Scanner e controller consultavam Yahoo repetidamente como se Binance e Bybit fossem provedores distintos para ativos tradicionais. Agora usam apenas `yahoo`.
- Volume e volatilidade eram filtrados com limites de cripto. Agora existem politicas por mercado e Forex/commodities nao dependem de volume centralizado inexistente ou pouco confiavel.
- O mercado era reduzido a `spot/futures` no feed. Agora `forex`, `stock` e `commodity` sao preservados e isolados.
- Sinais tradicionais podiam entrar no radar de execucao. Agora sao `analysis_only`, nunca executaveis, e estagios de entrada sao rebaixados para `SETUP`.
- O grafico abria WebSocket da Binance para ativos tradicionais. Agora usa candles do backend/Yahoo e atualizacao por polling, sem liquidacoes Binance.
- Sentimento e fundamentos de cripto eram executados para ativos tradicionais. Essas fontes foram desativadas nesses segmentos.
- Aliases `stocks/commodities` agora sao canonicalizados para `stock/commodity`.

## Protecoes operacionais

- `executeNexus` permanece falso nos ciclos tradicionais.
- Resultados tradicionais nao sao enviados ao `radarService`.
- `isExecutable` e forcado para falso apos a analise.
- Acoes de execucao manual na UI aparecem apenas para `spot` e `futures`.
- Yahoo aplica fila com concorrencia limitada e repeticao curta para erros transitorios.

## Validacao

- Build de producao Vite: aprovado.
- Suite frontend: 8 testes aprovados.
- Suite backend: 300 testes aprovados.
- Testes adicionados para normalizacao de commodities, agregacao 4h, `since`, isolamento de feeds e volume tradicional indisponivel.
- `git diff --check`: aprovado; apenas avisos de conversao LF/CRLF do ambiente Windows.

## Riscos residuais

1. O scheduler distingue dias uteis, mas ainda nao usa calendario oficial de feriados nem sessoes especificas por bolsa. Pode produzir analises repetidas sobre ultimo candle fora do horario.
2. Yahoo Finance e apropriado para pesquisa e monitoramento, nao garante feed tick a tick nem SLA de execucao.
3. A agregacao 4h e derivada de candles horarios do provedor; nao equivale necessariamente ao candle nativo de todo broker.
4. Nao ha executor, modelo de contrato, tamanho de lote, moeda de conta, taxas, margem ou reconciliacao para broker tradicional.
5. Antes de dinheiro real, cada segmento precisa de walk-forward proprio. Parametros calibrados em cripto nao demonstram vantagem estatistica em Forex, acoes ou commodities.

## Proxima barreira de qualidade

Implementar calendario de mercado por ativo e validar o motor separadamente por segmento, com custos, spread, slippage e horarios reais. So depois disso deve ser escolhido e integrado um broker para paper trading; execucao real nao deve ser habilitada por simples troca de flag.
