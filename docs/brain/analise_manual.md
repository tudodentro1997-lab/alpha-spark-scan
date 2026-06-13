# Analise Manual

Nota do modulo de analise manual.

## Objetivo

Permitir que o usuario escolha uma moeda e receba leitura grafica/manual detalhada.

## Regras

- Pode ser diferente da varredura automatica porque o usuario escolhe o ativo.
- Nao deve ser tratada como bug apenas por aprovar algo que a automatica nao varreu.
- Deve usar dados fechados e evitar candle futuro.
- Se gerar sinal executavel, precisa deixar claro entrada, stop, alvos e invalidacao.
- O modal de carregamento nao recebe telemetria de progresso por modulo; toda animacao deve ser rotulada como ilustrativa.
- Nao mostrar confianca, tempo por etapa ou operacoes por segundo fabricados.
- A resposta deve expor `scannerEquivalence` para explicar divergencias legitimas entre manual e automatico.

## Auditoria 2026-06-12

- Confirmado que a analise manual usa o mesmo `analyzeAsset` oficial em 5m, 15m, 1h, 4h e 1d.
- Removidas metricas visuais fabricadas do modal; o estado de dados agora e real, o restante esta rotulado como fluxo ilustrativo e o modal encerra assim que a resposta real chega.
- Veredito: aprovada com ajustes como ferramenta de leitura; ainda sem validacao estatistica propria suficiente.

Links:
- [[varredura_automatica]]
- [[regras_nexus]]
- [[backtest]]
- [[auditoria_sinais_2026_06_12]]
