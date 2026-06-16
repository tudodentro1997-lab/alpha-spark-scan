# Varredura Automática (Autoscan)

O motor de **Varredura Automática (Autoscan)** é o serviço responsável por analisar paralelamente o universo de criptomoedas em busca de setups gráficos institucionais e confluências de Smart Money Concepts.

---

## 📂 Fluxo e Funcionamento Técnico

1. **Gatilho de Entrada (HTTP vs WebSocket)**:
   - **Administrador**: Usa conexões permanentes via WebSocket (`START_SCAN` / `STOP_SCAN`) para gerenciar o scanner global de produção e o executor operacional Nexus.
   - **Usuário Público**: Dispara a varredura sob demanda via requisições HTTP autenticadas. Cada requisição executa um escaneamento isolado por requisição/usuário, eliminando problemas de concorrência com a variável `isScanning` global.
2. **Tipos de Escopo (`scanScope`)**:
   - **`fast_discovery`**: Modo padrão rápido usado na interface pública. Descobre padrões rápidos sem travar a tela ou causar timeout HTTP.
   - **`full_scan`**: Análise completa e profunda, sujeita a cooldowns rígidos para evitar rate limit de APIs de exchanges.
3. **Mapeamento de Candidatos**:
   - Se o motor encontra um ativo com direção provável mas sem gatilho de preço imediato confirmado, ele o categoriza como `radarOnly` e envia-o para a interface no estágio `WATCHING`.
   - Se os filtros e regras de stop/alvo técnicos forem aprovados, o ativo é publicado como sinal ativo (`signals`).

---

## ⚙️ Funções e Componentes Associados

*   **Painel de Progresso (`ScanProgressModal.tsx`)**:
    - Exibe o progresso percentual estimado da varredura (`scanProgress`) e logs informativos do servidor em tempo real (`scanLogs`).
*   **Serviço Backend (`radarService.js`)**:
    - Gerencia o loop de monitoramento em background e a consolidação de dados de múltiplos timeframes (15m, 1h, 4h, 1D).
*   **Avaliador Compartilhado (`sharedEvaluator.js`)**:
    - Executa o cálculo dos filtros técnicos de spread, volume mínimo e profundidade de livro de ordens.

---

## ⚖️ Regras de Negócio e de Produto

1. **Taxas e Créditos**:
   - Executar uma varredura automática consome **25 Spark Credits** do saldo do usuário comum.
   - O middleware de cobrança aplica a política de estorno (`refundOnFailure`). Em caso de falha majoritária nas APIs públicas ou se o scanner retornar erro de rede, o saldo de créditos do usuário é reembolsado instantaneamente.
2. **Rejeição por Spread**:
   - A varredura descarta ativos com spread de bid/ask excessivo: limite máximo de **0,6%** para varredura comum e **0,9%** no modo fast discovery. Essa rejeição atua como barreira rígida (hard blocker).
3. **Limitação de Resultados Públicos**:
   - O radar de sinais exibe no máximo **5 ativos simultâneos** para usuários do plano PRO, e acesso total ilimitado para usuários ULTRA (Admin).
4. **Política Anti-Lookahead e Cooldown**:
   - Varreduras completas executadas no backend respeitam intervalos mínimos de cooldown por ativo para poupar recursos do servidor e proteger contra lookahead bias em dados de replay.

---

## 🔗 Conexões Obsidian
- [[sinais]]
- [[busca_manual]]
- [[motor_de_analise]]
- [[nexus_dashboard]]
- [[planos_e_creditos]]
