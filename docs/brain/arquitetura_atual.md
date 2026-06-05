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
