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
3. **Limitação de Rate Limit Externo**:
   - Para gerenciar o rate limit da API da CoinGecko pública, a varredura limita a auditoria profunda a no máximo 6 ativos por rodada.

---

## 🔗 Conexões Obsidian
- [[memoria_principal]]
- [[planos_e_creditos]]
- [[banco_de_dados]]
- [[api_exchanges]]
- [[seguranca]]
