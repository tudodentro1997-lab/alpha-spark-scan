# Memoria Principal

Esta e a memoria operacional principal do produto publico Nexus.

## Regras Fixas

- Marca publica atual: Nexus.
- Nome tecnico legado do repositorio/pasta pode permanecer `alpha-spark-scan` ate migracao planejada.
- Nao trocar appId Android, Firebase, authDomain, chaves de storage/localStorage, secrets ou nomes de banco apenas por mudanca visual de marca.
- Admin pode manter Futures com LONG e SHORT.
- Publico deve operar somente Spot.
- Publico nao deve ter short automatico.
- Executor Spot publico real ainda precisa de executor isolado por usuario.
- Analise Hold/Fundamentalista ja foi validada pelo usuario; nao mexer sem pedido explicito.
- Modo TEST do Nexus automatico deve simular o funil real e nunca enviar ordem real.
- Mudancas em execucao, risco, stop, TP, monitor, exchange ou backtest exigem validacao objetiva.
- Mudancas comuns devem ser registradas na nota especifica do modulo; [[decisoes_importantes]] nao deve virar changelog geral.

## Fluxo Obrigatorio

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> REPORTAR`

Se houver commit:

`LER CEREBRO -> ALTERAR CODIGO -> VALIDAR -> ATUALIZAR CEREBRO -> COMMITAR NO GITHUB`

## Ultima Migracao

Em 2026-06-05, o arquivo legado `CEREBRO_ALPHA_SPARK.md` foi migrado para este sistema Obsidian Brain.

## Pontos de Atencao

- O brain tinha conflitos Git em 2026-06-05 e foi consolidado antes da auditoria Nexus.
- Ao auditar Nexus, verificar risco de motores paralelos e lookahead.
- Preservar separacao admin Futures versus publico Spot.
- Em 2026-06-08, foi criada [[handoff_troca_conta_2026_06_08]] para continuidade em caso de troca de conta ChatGPT/Codex.

## Notas Conectadas

- [[handoff_troca_conta_2026_06_08]]
- [[regras_para_ia]]
- [[arquitetura_atual]]
- [[motor_de_analise]]
- [[regras_nexus]]
- [[nexus_execucao]]
- [[backtest]]
- [[bugs_abertos]]
- [[bugs_resolvidos]]
- [[decisoes_importantes]]
- [[changelog]]
- [[roadmap]]
- [[live_pro]]
- [[alpha_news]]
