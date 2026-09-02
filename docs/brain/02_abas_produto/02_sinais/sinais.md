# Aba Sinais & Radar (Centro de Sinais)

A aba **Sinais & Radar** é a central de detecção de oportunidades de trade do **Nexus**. Ela expõe as ferramentas de escaneamento automático e manual e exibe as moedas selecionadas com seus respectivos planos de execução estruturados.


## Branding Atual

- A marca publica da central passa a ser **Nexus**.
- A antiga etiqueta **Alpha Radar** foi renomeada visualmente para **Nexus Radar**.
- A antiga etiqueta **Spark Credits** foi renomeada visualmente para **Nexus Credits**.
- A mudanca nao altera a logica de scan, cobranca, score, stop, TP ou regras Spot/Futures.

---

## 📂 Componentes e Seções Visuais

A interface da aba Sinais é estruturada em:

1. **Card de Autoscan Global**:
   - Fornece o botão de gatilho para iniciar a varredura automática do mercado.
   - Possui o seletor de sensibilidade do motor (Modos **🛡️ SAFE** vs **🔥 AGRESSIVO**).
2. **Card de Busca Manual**:
   - Barra de pesquisa integrada com seletores de mercado (**💧 SPOT** e **⚡ FUTUROS**) para auditar ativos sob demanda.
3. **Screenshot Signal (`ChartScreenshotSignal.tsx`)**:
   - Seção para detecção e importação de gráficos e análises com extração visual de padrões institucionais.
4. **Resultados do Radar (`CryptoCard.tsx` & `SignalBadge.tsx`)**:
   - Cards dinâmicos das moedas classificadas pelo motor, exibindo a pontuação de confiança (Score), direção da confluência (LONG/SHORT) e o status do sinal.
5. **Plano de Execução Completo (`CoinDetailView.tsx`)**:
   - Ao clicar em um card do Radar, o painel expande o detalhe do ativo trazendo a estrutura ideal: **Entrada Ideal**, **Stop Loss / Invalidação** e alvos de realização parcial (**TP1, TP2, TP3**), juntamente com a justificativa técnica.

---

## ⚙️ Funções e Subfunções Associadas

A aba Sinais atua como o ponto de entrada das seguintes especializações do cérebro:

*   **Varredura Automática (`[[varredura_automatica]]`)**:
    *   Lógica por trás do botão de Autoscan, diferenciando chamadas HTTP para o público e conexões WebSocket permanentes para o administrador.
    *   O botão continua sendo uma varredura sob demanda com cobrança de créditos para usuário comum.
2. **Feed de Sinais Automáticos (`AutoSignalFeed.tsx`)**:
    *   Consulta o snapshot compartilhado do scheduler sem iniciar uma nova varredura por usuário.
    *   Atualiza a interface a cada minuto e exibe o ciclo técnico de 15 minutos.
    *   Cada card mostra direção, estágio, setup, timeframe, score, entrada, stop, TP1, TP2, R:R e invalidação.
    *   Ausência de sinal válido é exibida honestamente; o painel não promove ativos `WATCHING` apenas para preencher a tela.
*   **Busca Manual (`[[busca_manual]]`)**:
    *   Lógica de pesquisa pontual por símbolo digitado na barra de buscas, com controle de consumo de Nexus Credits.
*   **Ranking de Oportunidades (`opportunityQualityRanker.js` & `sharedEvaluator.js`)**:
    *   Mecanismo de ordenação que classifica os sinais retornados com base na qualidade técnica da confluência institucional.

---

## ⚖️ Regras de Negócio e de Produto

1. **Classificação e Exibição de Setups**:
   - Moedas em fase de observação inicial sem gatilho de preço confirmado são exibidas como `WATCHING` (Aguardar) e aparecem apenas no Radar informativo. Elas carregam a explicação visual do gatilho técnico faltante.
   - Moedas que atingiram confluência completa são listadas como `ENTRY_READY` ou `EXECUTABLE` com o plano de trade habilitado.
2. **Exclusão de Sinais Ruins**:
   - O radar de sinais impede a exibição de planos de trade com relação Risco/Retorno (RR) desfavorável ou com spread de exchange excessivo (bloqueio rígido a partir de 0,6% para Spot comum).
3. **Consumo de Créditos**:
   - Executar o **Autoscan Global** custa **25 Nexus Credits** do usuário comum.
   - Executar a **Busca Manual** de um ticker específico custa **15 Nexus Credits**.
   - Em caso de falhas críticas ou erros de servidor na varredura, o reembolso é disparado automaticamente.

---

## 🔗 Conexões Obsidian
- [[varredura_automatica]]
- [[busca_manual]]
- [[analise_manual]]
- [[motor_de_analise]]
- [[nexus_dashboard]]
- [[live_pro]]

## 2026-06-26 - Auditoria Auto alinhada ao Feed de Sinais

- A Auditoria Auto deve auditar a mesma regua do `AutoSignalFeed`: fontes oficiais do scheduler, `ENTRY`/`EXECUTABLE`, score minimo, entrada, stop, TP e geometria valida.
- Registros genericos do `signal_journal` vindos de WebSocket, scan manual, rejeicao, cooldown ou setup apenas observado nao podem aparecer como sinal automatico auditado.
- Fontes aceitas como `autoscan`: `scheduler_boot`, `scheduler_scan`, `futures_fast_discovery`, `public_spot_boot`, `public_spot_scheduler`, `scheduler_traditional_boot` e `scheduler_traditional_scan`.
- O monitor de trades simulados busca candles via Yahoo para Forex, Acoes e Commodities, preservando o modo apenas analitico desses mercados.

Links:
- [[nexus_dashboard]]
- [[varredura_automatica]]
- [[bugs_resolvidos]]
