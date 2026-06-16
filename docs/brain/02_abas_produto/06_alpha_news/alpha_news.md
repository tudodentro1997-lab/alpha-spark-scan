# Aba Alpha News (Sentimento & Notícias)

A aba **Alpha News** é o painel de monitoramento de notícias e sentimento do mercado cripto em tempo real do **Alpha Spark Scan**. Ela agrega novidades das principais fontes especializadas e analisa o impacto potencial no mercado usando heurísticas de risco e classificação de ativos.

---

## 📂 Componentes e Seções Visuais

A interface, implementada em `NewsMonitor.tsx`, é composta por:

1. **Feed de Notícias Chronológicas**:
   - Lista vertical de notícias exibindo a manchete, fonte, link original e data de publicação.
2. **Barra de Pesquisa e Filtros**:
   - Filtro de notícias por ativo específico (ex: `BTC`, `ETH`) e campo de busca por palavras-chave.
3. **Indicador de Sentimento e Impacto**:
   - Classificação visual do impacto provável da notícia (Alto, Médio, Baixo) e sentimento (Positivo, Negativo, Neutro).
4. **Alerta de Cautela e Risco**:
   - Exibição de flags de risco de mercado detectadas no texto da notícia, orientando o usuário a ter cautela.

---

## ⚙️ Funções e Endpoints Backend

*   **`GET /api/market/news`**:
    *   **Controller**: `getNews` em `newsController.js`
    *   **Função**: Coleta, filtra e normaliza as notícias cripto a partir das fontes integradas.
*   **Serviço de Notícias (`newsService.js`)**:
    *   Gerencia o scraper/consumo periódico de feeds RSS e APIs públicas de notícias cripto.
*   **Modelo de Banco de Dados (`News.ts`)**:
    *   Persiste os registros das notícias coletadas no MongoDB para evitar requisições repetidas às fontes externas.

---

## ⚖️ Regras de Negócio e de Produto

1. **Fontes Suportadas**:
   - Coleta de dados exclusiva de fontes cripto confiáveis e gratuitas: CryptoCompare, CoinDesk, CoinTelegraph, The Block, Decrypt, Bitcoin Magazine, CryptoSlate, Bitcoin.com, Binance Blog, Coinbase Blog e Kraken Blog.
2. **Neutralidade Operacional**:
   - O feed e as análises das notícias são orientados a contextualizar cenários. É estritamente **proibido** sugerir ordens operacionais de compra ou venda (LONG/SHORT) baseadas de forma direta em manchetes isoladas.
3. **Resumo PT-BR Conservador**:
   - A tradução ou resumo das notícias utiliza métodos extrativos conservadores no backend, operando de forma autônoma sem depender de APIs de tradução pagas na versão base.
4. **Higiene e Resiliência contra Falhas**:
   - Em caso de indisponibilidade de alguma fonte pública de notícias, o serviço gera um log de warning e prossegue silenciosamente com o fallback das fontes ativas, sem travar ou quebrar o feed do usuário.

---

## 🔗 Conexões Obsidian
- [[memoria_principal]]
- [[arquitetura_atual]]
- [[seguranca]]
