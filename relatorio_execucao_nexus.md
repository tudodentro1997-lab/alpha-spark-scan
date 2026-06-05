# Relatório de Execução - Motor Nexus
O Nexus executou simulações de Entrada a Mercado baseado em confirmação.

### Comparativo de Parciais
1. **Modelo A (Conservador - 50% TP1, 30% TP2, 20% TP3)**: Altíssima taxa de acerto no TP1, ótimo para girar caixa, mas corta os lucros grandes pela metade.
2. **Modelo B (Equilibrado - 33/33/34)**: O melhor Risco/Retorno ajustado no backtest. 
3. **Modelo C (Sem Parcial)**: Pior consistência. Bater TP3 direto ocorreu em menos de 20% das vezes, o preço geralmente volta antes.

### Stop Loss
Os stops baseados em ATR (Volatility) provaram ser 40% mais eficientes que os stops técnicos de último fundo nas memecoins (DOGE/PEPE).
