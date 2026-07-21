# Andros — Setup Library Round 04

**Data:** 21 de julho de 2026  
**Escopo:** simulação e auditoria. Nenhum arquivo de produção foi alterado.

## Objetivo

1. aumentar a evidência do Pullback Long congelado;
2. tentar fortalecer a Continuação de Baixa;
3. auditar e preparar o replay completo das oportunidades rejeitadas.

## Pullback Long

Regra congelada avaliada:

- rejeitar `SLIGHTLY_LATE_REDUCED_SIZE`;
- exigir ADX de 1h atual menor ou igual ao ADX anterior.

### Replicação entre modos

| Modo | Trades | Acerto | PF | Média | Calibração | Validação | Holdout |
|---|---:|---:|---:|---:|---:|---:|---:|
| Conservador | 9 | 88,89% | 6,00 | +0,596R | +0,232R | +0,637R | +1,262R |
| Caçador | 9 | 88,89% | 5,39 | +0,523R | +0,093R | +0,604R | +1,262R |

Sete operações foram exatamente compartilhadas pelos dois modos. Cada modo ainda possuía duas operações próprias.

### Grade estrutural

Foram avaliadas 288 combinações predefinidas em torno de:

- tipo de timing;
- limite da inclinação do ADX 1h;
- score mínimo;
- proximidade da EMA21 no 5m.

Sessenta combinações passaram primeiro pela calibração conservadora. Dessas, **18 permaneceram positivas em calibração, validação e holdout nos dois modos**, com pelo menos três ativos positivos.

A regra congelada permaneceu dentro dessa região. Portanto, não foi substituída por um novo campeão.

### Estatística

Conservador:

- bootstrap 95% da média: **+0.058R a +1.130R**;
- probabilidade bootstrap de média não positiva: **1.62%**;
- controle aleatório pareado: somente **0.32%** das amostras alcançaram média igual ou maior.

Caçador:

- bootstrap 95% da média: **-0.001R a +1.059R**;
- probabilidade bootstrap de média não positiva: **2.54%**;
- controle aleatório pareado: **1.28%** alcançaram média igual ou maior.

### Decisão

Status atualizado recomendado:

`PROVISIONAL_CANDIDATE_CROSS_MODE_CONFIRMED`

Ainda não é `STRONG_CANDIDATE`, porque são nove trades por modo sobre o mesmo histórico de mercado e a descoberta original foi post-hoc.

## Continuação de Baixa

Regra congelada avaliada:

- distância da EMA21 no 5m entre -0,75% e +0,75%;
- volume ratio 5m entre 1,0 e 2,5.

### Replicação

| Modo | Trades | Acerto | PF | Média | Holdout |
|---|---:|---:|---:|---:|---:|
| Conservador | 10 | 70% | 2,20 | +0,422R | +0,219R |
| Caçador | 10 | 70% | 2,04 | +0,365R | **-0,436R** |

### Busca de fortalecimento

Foram avaliadas 14.400 combinações próximas, incluindo:

- largura do corredor da EMA21;
- volume mínimo e máximo;
- timing;
- score;
- RSI 1h;
- inclinação do ADX 1h;
- MACD 1h.

Quinhentas e oitenta passaram pela calibração conservadora.

**Nenhuma** permaneceu positiva com amostra mínima em calibração, validação e holdout nos dois modos, além de três ativos positivos.

Os bootstraps também mantiveram zero dentro do intervalo:

- Conservador: limite inferior **-0.327R**;
- Caçador: limite inferior **-0.372R**.

### Decisão

A Continuação de Baixa não foi fortalecida.

Novo status recomendado:

`FRAGILE_EXPERIMENTAL_CANDIDATE`

A hipótese deve permanecer salva, mas não deve entrar em um teste integrado com candidatos fortes enquanto não houver uma regra estrutural nova ou dados adicionais.

## Replay de oportunidades rejeitadas

Os arquivos informam:

- 172.800 decisões por modo no replay 15m;
- 43.200 decisões por modo no replay 1h.

Porém, armazenam:

- zero linhas completas de decisão;
- zero rejeições;
- zero `opportunityAuditRows`;
- zero episódios completos;
- apenas 20 `topMissed` e 20 `latestEntries` por modo/timeframe.

O piloto disponível contém 78 registros únicos, mas é uma amostra truncada e enviesada.

Esse piloto não pode ser usado para calcular win rate de Breakout, Breakdown ou Reversões.

Foi salvo um esquema obrigatório para o próximo export e um script que encerra com erro quando os dados completos não estão presentes.

## Veredito

- Pullback Long: evidência fortalecida; manter congelado como provisório confirmado entre modos.
- Continuação de Baixa: não fortalecida; rebaixar para experimental frágil.
- Próximo passo obrigatório: produzir o replay completo de todas as decisões e rejeições antes de pesquisar Breakout, Breakdown e Reversões.
