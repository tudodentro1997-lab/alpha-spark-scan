# Andros IA - Relatorios

Relatorios privados devem transformar dados acumulados em leitura compreensivel.

## Relatorio diario

Deve responder:

- o que foi observado hoje;
- quais ativos ensinaram mais;
- quais padroes confirmaram;
- quais padroes falharam;
- quais indicadores anteciparam;
- quais indicadores atrasaram;
- quais classes tiveram maior ruido;
- quais hipoteses ainda precisam de dados.

## Relatorio por ativo

Exemplo BTC:

- movimentos observados;
- estado antes das altas;
- estado antes das quedas;
- estado antes dos pullbacks;
- indicadores mais frequentes;
- falhas recorrentes;
- amostra e confianca.

## Relatorio por classe

Exemplo memecoin:

- estados antes de pump;
- estados antes de queda violenta;
- falsos rompimentos;
- volume climax;
- indicadores que atrasam.

## Formato correto

Separar sempre:

1. Observacao.
2. Evidencia.
3. Interpretacao.
4. Padrao provavel.
5. Nivel de confianca.
6. O que ainda precisa confirmar.
7. Possivel melhoria futura.

## Uso proibido

- declarar edge sem amostra;
- sugerir operacao real;
- alterar motor principal automaticamente;
- esconder falhas.

Links:

- [[andros_ia_fluxo_de_aprendizado]]
- [[andros_ia_visao_geral]]
- [[andros_ia_inteligente]]

## Auditoria de suficiencia em 2026-07-11

A medicao reproduzivel concluiu que o historico atual serve apenas para formar hipoteses.

- SQLite: 36.126 observacoes em aproximadamente 34 horas, sem outcomes/timelines persistidos.
- Mongo antigo: 3.353 timelines, mas o maior segmento ativo + timeframe + evento + direcao tem 9 casos.
- Nenhum segmento atingiu 200 casos para teste ou 500 para recalibracao.
- O journal mantem somente os ultimos 1.000 registros e estava com 998 outcomes pendentes.

Relatorio completo: [[auditoria_suficiencia_andros_2026_07_11]].
