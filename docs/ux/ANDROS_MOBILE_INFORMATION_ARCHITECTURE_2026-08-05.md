# Arquitetura de informação mobile do Andros

## Princípio

Cada sinal responde nesta ordem: o que fazer, por que, o que libera a entrada, dados técnicos e evidências completas.

## Comparacao antes/depois

| Antes | Depois | Motivo |
| --- | --- | --- |
| Feed apresentava contexto operacional e tecnico no mesmo nivel visual. | O card comeca por decisao, direcao, qualidade, risco e plano de acao. | Reduzir o tempo ate o usuario entender o que fazer. |
| Navegacao inferior misturava analisar, sinais, Nexus e mais. | Inicio, Sinais, Radar, Operacoes e Perfil, com item ativo persistido. | Aproximar a navegacao do modelo mental de um app financeiro mobile. |
| O detalhe dependia de expansao do componente legado. | `SIMPLE` e `PRO` compartilham o mesmo card e revelam profundidade progressivamente. | Preservar todos os dados sem assustar iniciantes ou duplicar aplicacoes. |

## Fluxo principal

```text
Início
  -> resumo do mercado e oportunidade em destaque
Sinais
  -> lista simples de decisões
  -> detalhe do sinal em SIMPLE
  -> expansão sob demanda para PRO
Radar
  -> observações antecipadas e estado do gatilho
Operações
  -> estado do modo TEST/REAL conforme permissão existente
Perfil
  -> plano, créditos, preferências e conta
```

## Camadas compartilhadas

- `SignalDecisionSummary`: ativo, decisão, direção, qualidade e risco.
- `SignalSimpleReasons`: até três motivos em linguagem simples.
- `SignalActionPlan`: entrada, stop, alvo principal, validade e condição de liberação.
- `SignalChartSimple`: mapa compacto de preço, entrada, stop e alvo.
- `SignalTechnicalDetails`: timeframes, estágio, score, blockers, motivo bruto, invalidação e contexto Spot/Futures.
- `SignalTimeline`: detectado, publicado e atualizado.
- `SignalChartPro`: ponto de entrada para o gráfico completo e camadas técnicas.
- `AndrosSignalCard`: composição compartilhada, sem duplicar aplicação para SIMPLE/PRO.

## SIMPLE versus PRO

`SIMPLE` é o padrão persistido em `localStorage` com a chave `andros_signal_presentation_mode_v1`. Mostra apenas a decisão prática e o plano. `PRO` expõe os mesmos campos técnicos existentes por expansão progressiva; não recalcula e não substitui nenhuma regra do backend.

Quando a informação pedida não existe no contrato, o adaptador de apresentação usa um fallback explicitamente rotulado, como “Próximo ciclo” para validade do feed ou “N/D” para dado ausente. Nenhum valor financeiro é inventado.

## Estados

- Loading: skeleton/placeholder de carregamento do último ciclo.
- Vazio: explica que não há entrada limpa e separa oportunidades em radar.
- Erro: mostra falha sem apagar silenciosamente o contexto anterior quando houver cache.
- Stale: mantém o aviso operacional existente e evita tratar dado antigo como entrada nova.
- Toque: áreas mínimas de 44–48px, feedback `active`, foco visível e labels acessíveis.

## Glossário de apoio

CHoCH = possível mudança de direção; BOS = confirmação de continuidade; OBI = pressão no livro de ofertas; Funding elevado = mercado muito inclinado para um lado; Open interest = quantidade de posições abertas; CVD = diferença entre pressão compradora e vendedora.
