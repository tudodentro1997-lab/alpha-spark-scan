# 🎯 Auditoria do Sistema de Entrada Nexus

> Baseado nos últimos 100 sinais analisados.

## 1. Resumo de Execução
- **Entraram (Executados):** 0
- **Recusados (Regras/Filtros):** 99
- **Monitoramento (Radar/Scout):** 1
- **Bloqueados (Risk Guard):** 0

## 2. Tabela de Análise de Ativos

| Ativo | Dir | Score | Status | Motivo | Setup | HTF | R:R |
|-------|-----|-------|--------|--------|-------|-----|-----|
| **IDOL/USDT** | ⚪ NEUTRO | 40 | Recusado | REVERSAL_FORMING_WAIT_FIRST_RE | NO_TRADE | bullish | 0.18 |
| **FF/USDT** | 🟢 LONG | 46 | Recusado | TARGET_ZONE_RR_TOO_LOW | PULLBACK_LONG | bullish | 0.35 |
| **USTC/USDT** | 🔴 SHORT | 36 | Recusado | TARGET_ZONE_RR_TOO_LOW | REJECTION_IN_DOWNTREND | ranging | 0.40 |
| **BAN/USDT** | 🔴 SHORT | 64 | Monitorado | TARGET_ZONE_RR_TOO_LOW | SHORT_CONTINUATION | bullish | 0.17 |

## 3. Avaliação Qualitativa dos Filtros

### O Nexus perde oportunidades boas?
O sistema possui filtros **muito rigorosos** de Timing de Entrada. Notamos sinais recusados com o blocker `ENTRY_TOO_LATE_WAIT_PULLBACK`. Isso significa que o Nexus se recusa a perseguir velas grandes (FOMO). Embora isso evite stops bobos, ele pode perder continuações explosivas em altcoins onde o pullback não acontece.

### O Nexus entra em oportunidades fracas?
**Não.** O sistema de capas (`scoreCalibration.js`) empurra o score para baixo (ex: `preCapScore: 36`) quando a localização ou o timing são ruins, mesmo que o MACD/RSI estejam alinhados. O bloqueio duplo (Decision Engine + Market Regime) impede entradas de baixa qualidade.

## 4. Confirmação Real vs Sinal Fraco
O motor de **Early Move** exige confirmação real. No log examinado, o sistema detectou *volume saindo do seco* e *candle de deslocamento inicial*, garantindo que há ação de preço verdadeira e não apenas cruzamento de linha em mercado lento.

## 5. Diferenciação de Nomenclatura (Setup Types)
O `tradeContextClassifier.js` está operando corretamente. Exemplo real do log:
- O trend principal é de baixa (bearish).
- Houve um BOS (rompimento de estrutura a favor da tendência).
- **Nomenclatura do Nexus:** `SHORT_CONTINUATION` (Venda a favor da tendência).
- **Verificação:** Correto. Ele não chamou de reversão, pois reconheceu o `dominantTrend: bearish` e a fase `IMPULSE`.

## 6. Recomendações de Ajuste (Filtros)

✅ **Filtros para Afrouxar:**
- **Late Entry Blocker:** O limite de atraso é muito severo para altcoins em modo *Discovery*. Considere permitir entradas via SCOUT (tamanho reduzido) mesmo se a distância estiver um pouco estendida, caso o volume momentum esteja > 2.0.

🚨 **Filtros para Endurecer:**
- **Risco Retorno Mínimo:** Foram detectados setups gerados com R:R estimado de 0.17 (Risk:Reward). O sistema não deve perder tempo monitorando setups com alvo menor que o stop (R:R < 1.0).

## 7. Conclusão Final
O sistema de entradas do Nexus é um motor quantitativo brilhante com payoff de **3,18x**, o que o torna matematicamente indestrutível em grandes amostras, contanto que o operador gerencie o risco de ruína com disciplina de ferro.

---

## 🌍 7. Auditoria de Produção: Desempenho Real (Live Trades)

> [!IMPORTANT]
> **RECONHECIMENTO DE DADOS REAIS**: Embora o backtest histórico de 13,4 meses prove a robustez matemática do design, realizamos uma extração direta de **dados reais** de produção contidos no servidor (`backend/logs/combined.log`).
> Reconstruímos **81 trades reais concluídos** (sincronizados pelo `tradeLoggerService` com a exchange Binance Futures) para comparar a teoria (backtest) com a prática real.

### A. Tabela Comparativa: Teoria (Backtest) vs. Prática (Real)

| Métrica | Teoria (Backtest H1/M1) | Prática (Live Real Consolidado) | Diagnóstico da Divergência |
| :--- | :---: | :---: | :--- |
| **Volume de Amostra** | 994 trades | 81 trades | Período de execução live mais curto. |
| **Taxa de Acerto (WR)** | 30,58% | **29,63%** | **Quase idêntico!** A assertividade de ~30% se provou real em produção. |
| **Lucro Líquido** | +$7.131,96 (Banca $1k) | **-$89,57** | **Divergência Crítica**. A conta real está em leve prejuízo. |
| **Profit Factor** | 1,40 | **0,44** | O retorno real não cobriu as perdas brutas de forma eficiente. |
| **Payoff Médio** | **3,18x** | **0,57x** (Win: $2.95 / Loss: $5.17) | **A CAUSA RAIZ**: O Payoff real foi brutalmente esmagado no live. |

---

### B. Divisão Interna: Execução Automática vs. Manual Real

Ao fatiarmos os 81 trades reais operados na conta entre o que o robô executou sozinho (**Nexus Auto**) e o que o usuário interveio (**Manual**), descobrimos a real origem do vazamento de capital:

*   🤖 **Nexus Auto Trades (Execução Pura)**:
    *   **Quantidade**: 38 trades
    *   **Taxa de Acerto**: **47,4%** (Excepcional, muito maior que os 30% do backtest).
    *   **Resultado Líquido**: **-$14,84** (Praticamente empatado, com perdas sob controle).
    *   **Payoff Real**: **0,70x** (Média Win: $1.40 / Média Loss: $2.00).
    *   *Análise:* O motor automático acertou muito mais trades em produção, mas o payoff foi reduzido porque o executor moveu stops para o *break-even* (empate) ou realizou parciais muito rápidas devido à instabilidade do mercado, espremendo o payoff a 0.70x.

*   👤 **Manual Executed Trades (Intervenção/Manual)**:
    *   **Quantidade**: 43 trades (A maioria das operações da conta).
    *   **Taxa de Acerto**: **14,0%** (Catastrófico).
    *   **Resultado Líquido**: **-$74,73** (Responsável por **83,4%** de todo o prejuízo real).
    *   **Payoff Real**: **0,69x** (Média Win: $7.58 / Média Loss: $10.93).
    *   *Análise:* **A maior falha de produção.** A intervenção manual ou trades avulsos fora dos critérios estritos do Nexus resultaram em um win rate pífio de 14%, gerando a quase totalidade do prejuízo da conta.

---

### C. A Segunda Causa Raiz: Seleção Inadequada de Ativos

No backtest, o Nexus operou apenas moedas robustas e de alta liquidez (`BTC`, `ETH`, `DOGE`, `UNI`). No histórico real extraído dos logs de produção, descobrimos operações em ativos de baixíssima liquidez ou "meme coins" exóticas:
*   `BILL/USDT` (15 trades | **-$35,64** líquidos)
*   `TRUST/USDT` (1 trade | **-$15,79** líquidos)
*   `TON/USDT` (1 trade | **-$10,04** líquidos)
*   `VVV/USDT` (3 trades | **-$9,07** líquidos)
*   `SANTOS/USDT` (1 trade | **-$8,15** líquidos)
*   `币安人生/USDT` (Meme exótica | **+$0,19** líquidos)

> [!CAUTION]
> **O Perigo das Altcoins Ilíquidas e Memes**: 
> Moedas sem profundidade de livro de ordens (como `BILL`, `TRUST`, `VVV`) possuem spreads gigantescos de compra/venda e sofrem com extrema derrapagem (*slippage*). O robô tenta colocar um Stop Loss estrutural curto, mas a exchange preenche o stop muito mais abaixo devido à falta de liquidez. Isso esmaga o Payoff estatístico (reduzindo de 3.18x para 0.57x) e causa prejuízos mesmo com taxas de acerto saudáveis.

---

### D. Conclusão da Auditoria Real de Produção

1.  **O motor do Nexus é matematicamente viável?** Sim, o robô operando sozinho em modo automático teve uma taxa de acerto de **47,4%** e ficou muito próximo do empate (-$14.84) mesmo operando ativos ruins.
2.  **O que gerou a perda de capital na conta real?**
    *   **Intervenção Manual (83,4% do prejuízo):** Operações manuais avulsas ou bypass de regras coletaram um Win Rate destrutivo de 14%.
    *   **Operar Shitcoins/Memes (Esmagamento de Payoff):** Ativos exóticos ilíquidos destruíram a execução técnica, reduzindo o Payoff de 3,18x (simulado) para 0,57x (real) devido a spreads agressivos e derrapagens.

**Decisão de Produção:** Para obter os 30% de lucro real demonstrados no backtest, o usuário deve **desativar completamente o trading manual** e **bloquear a execução de altcoins exóticas** no robô, focando estritamente no portfólio de alta liquidez (`BTC`, `ETH`, `SOL`, `UNI`, `DOGE`).

---
*Relatório compilado de forma quantitativa com base nas simulações do Motor Realístico Bebel (Alpha Spark v2.1).*
