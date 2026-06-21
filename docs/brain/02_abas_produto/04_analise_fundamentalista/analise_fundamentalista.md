# Aba Análise Fundamentalista (Hold Scan & Watchlist)

A aba **Análise Fundamentalista** é a seção dedicada à avaliação de projetos cripto com viés de médio a longo prazo (Hold). Ela oferece ferramentas de escaneamento fundamentalista e o controle da lista pessoal de ativos salvos pelo usuário.

---

## 📂 Componentes e Seções Visuais

A interface da aba, implementada em `FundamentalAnalysis.tsx`, divide-se nas seguintes seções:

1. **Painel de Busca Fundamentalista**:
   - Barra de busca para pesquisar um ativo específico por símbolo (ex: `LDO`) ou por ID direto da CoinGecko (ex: `lido-dao`).
2. **Radar de Hold (Fundamental Radar)**:
   - Apresenta até 12 ativos pré-selecionados na varredura inicial (`preScreened`) e exibe os que passaram na auditoria fundamental profunda (`discoveries`).
3. **Ficha de Auditoria Fundamentalista**:
   - Exibe o **Fundamental Score** (nota de 0 a 100 baseada em métricas como TVL, saúde de desenvolvimento, tokenomics e equipe), o **Risk Score** (classificação de riscos estruturais) e o status de elegibilidade.
   - Fornece o contexto de **Momentum de Entrada** (`holdTiming`) para identificar zonas de acumulação ou pullback gráfico.
4. **Minha Lista de Hold (Hold Watchlist)**:
   - Exibe a lista pessoal de moedas salvas pelo usuário com snapshots de preço e pontuação no momento em que foram arquivadas.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/market/fundamental`**:
    *   **Controller**: `getFundamentalAnalysis` em `fundamentalController.js`
    *   **Função**: Conecta-se às APIs públicas da CoinGecko e DefiLlama para compilar dados de desenvolvedores, redes sociais, TVL, holders e vesting do token.
*   **`GET /api/market/fundamental-scan`**:
    *   **Função**: Executa a varredura dinâmica de descoberta de projetos de médio/baixo valor de mercado (`dynamic_discovery`).
*   **Rotas de Watchlist (`/api/hold-list`)**:
    *   Métodos `GET`, `POST`, `DELETE` persistidos no MongoDB via modelo `UserHoldAsset`, isolados por identificador de usuário (`uid`).

---

## ⚖️ Regras de Negócio e de Produto

1. **Políticas de Elegibilidade e Risco**:
   - Tokens com contratos críticos identificados recebem veredito de rejeição imediata (`AVOID`).
   - Risk Score superior a 75 ou insuficiência crítica de dados (`Data Confidence` < 50%) marcam o ativo como não elegível.
   - Candidatos recomendados para estudo de pesquisa exigem Fundamental Score >= 70, Risco < 40 e Data Confidence >= 70%.
2. **Consumo de Spark Credits**:
   - Uma análise individual custa **15 Spark Credits**.
   - Executar a varredura do Radar de Hold custa **25 Spark Credits**.
   - O salvamento, listagem ou exclusão de itens na Hold Watchlist pessoal **não** consome créditos.
   - Respostas de erro disparam estornos automáticos de créditos.
3. **Limitação de Rate Limit Externo e Caching**:
   - Para gerenciar o rate limit da API da CoinGecko pública, a varredura limita a auditoria profunda a no máximo 6 ativos por rodada.
   - O cursor de auditoria profunda é atualizado de forma determinística com base em janelas de tempo de 4 horas. Isso garante que chamadas subsequentes na mesma janela consultem exatamente as mesmas moedas, permitindo um aproveitamento de 100% do cache consolidado do scan global de 30 minutos.
   - Dados estáticos que mudam muito lentamente (detalhe da moeda, histórico de preços, histórico de mercado e lista da descoberta de mercado do CoinGecko) utilizam um TTL estendido de cache de 6 horas (`SLOW_FUNDAMENTAL_TTL`).
   - A descoberta inicial consulta até três páginas de mercado (até 750 ativos), mantém até 24 candidatos visíveis por padrão e gira a fila de auditoria profunda de forma determinística entre as rodadas.
4. **Diversidade da Descoberta**:
   - O radar distribui candidatos entre quatro grupos: produto com TVL, microcaps líquidas, projetos emergentes e projetos em crescimento.
   - Porte pequeno não equivale a aprovação. Volume mínimo, turnover, anti-FOMO e bloqueios de contrato continuam obrigatórios.
   - A interface informa por que cada ativo entrou no radar e separa pré-seleção de auditoria fundamental concluída.

## Motor Fundamental V2

O resultado individual e a varredura utilizam um diagnóstico V2 em modo `shadow_unvalidated`, mantendo rastreabilidade do modelo anterior durante a coleta de evidências históricas.

- **Qualidade**: utilidade, produto/TVL, receita, desenvolvimento, equipe/transparência e adoção por holders.
- **Crescimento**: mudança de TVL, tendência de volume, desenvolvimento e evolução dos snapshots próprios.
- **Valuation**: `Market Cap/TVL`, `Market Cap/Receita`, `FDV/Receita`, `FDV/Market Cap` e comparação setorial quando a DefiLlama fornece pares suficientes.
- **Tokenomics**: supply circulante, diluição, unlocks e concentração dos maiores holders.
- **Liquidez**: volume médio e acumulado de 7/30/90 dias, turnover, liquidez DEX, listagens e estabilidade do volume.
- **Segurança**: risco de contrato, concentração, vesting, liquidez e caráter especulativo.

As travas `CONTRACT_HIGH_RISK`, `V2_TOKENOMICS_CRITICAL`, `V2_LIQUIDITY_CRITICAL` e `V2_INSUFFICIENT_DATA` limitam ou bloqueiam o veredito. Uma média alta não pode esconder uma falha crítica.

Snapshots são persistidos no MongoDB em intervalos mínimos de seis horas pela coleção `FundamentalSnapshot`. Eles permitem comparar TVL, receita, scores e valuation ao longo do tempo sem usar dados futuros.

## Evidências oficiais e análise de entrada

- A ficha mostra site, whitepaper, GitHub, explorer e página de anúncios somente quando a CoinGecko fornece URL HTTP(S) válida.
- Auditorias independentes e seus relatórios são exibidos quando declarados pela DefiLlama. A verificação automatizada GoPlus permanece identificada separadamente e não é apresentada como auditoria formal.
- As corretoras são derivadas dos tickers públicos da CoinGecko e recebem link direto quando a fonte fornece `trade_url`.
- O botão **Analisar gráfico para entrada** consome o mesmo custo da análise gráfica manual e consulta candles Spot de Binance, com fallback para Bybit.
- O motor de entrada usa apenas candles fechados de 1D, 1W e 1M. Exige alinhamento de pelo menos dois timeframes e consenso ponderado antes de classificar `LONG` ou `SHORT`.
- A zona de entrada usa pullback para médias e estrutura diária/semanal. Stop usa swing e ATR; alvos exigem pelo menos 2R. Stops superiores a 15% invalidam o plano em vez de forçar níveis artificiais.
- `SHORT` em Spot é exibido como alerta para evitar/reduzir exposição e nunca como autorização de venda a descoberto.

---

## 🔗 Conexões Obsidian
- [[memoria_principal]]
- [[planos_e_creditos]]
- [[banco_de_dados]]
- [[api_exchanges]]
- [[seguranca]]
