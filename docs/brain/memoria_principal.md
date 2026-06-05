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
