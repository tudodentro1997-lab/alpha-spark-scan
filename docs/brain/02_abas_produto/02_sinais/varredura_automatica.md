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

## 2026-06-18 - P0 de integridade do Radar

- O avaliador periodico passou a excluir explicitamente o candle 15m ainda aberto e a usar o fechamento do candle para delimitar a janela.
- O signal journal passou a usar IDs estaveis e merge por ID antes de salvar o batch, evitando apagar eventos gravados durante uma avaliacao longa.
- A fila regular do watcher passou a reservar capacidade para `WAIT_PULLBACK` antigo, preservando prioridade para entradas prontas.
- A regra experimental que obrigava todo scout levemente atrasado a esperar novo reteste foi reprovada no replay de 30 dias e permanece desligada.
- Validacao focada: 145 testes aprovados e `LOOKAHEAD=0` no replay pareado.
- A execucao automatica real continua bloqueada por falta de edge sustentado em 90 dias.

Links:
- [[backtest]]
- [[motor_de_analise]]
- [[bugs_resolvidos]]

---

## 2026-06-17 - Alertas por WhatsApp

Regra implementada:
- A varredura HTTP autenticada pode enviar alerta para o WhatsApp do usuario que iniciou o scan.
- O envio e opt-in por usuario em `User.settings.whatsappAlerts`.
- Configuracao via `GET /api/auth/me/whatsapp-alerts` e `PATCH /api/auth/me/whatsapp-alerts`.
- O backend so dispara para sinais direcionais `LONG`/`SHORT` com estagio minimo configurado (`ENTRY` ou `EXECUTABLE`), score minimo, entrada e stop loss presentes.
- Ativos `WATCHING`, radar-only, `NO_TRADE`, sem stop, sem entrada ou abaixo do score minimo nao disparam WhatsApp.
- O provedor atual e Twilio WhatsApp, ativado por `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` e `TWILIO_WHATSAPP_FROM`.
- Sem essas variaveis, a varredura continua normal e o envio e registrado como provedor desabilitado.
- O usuario pode ativar `autoScan.enabled` para o servidor rodar varredura recorrente e enviar WhatsApp somente quando existir entrada valida.
- Intervalo minimo: 30 minutos. Opcoes de UI: 30, 60 e 120 minutos.
- Usuario comum fica restrito a Spot; Futuros seguem restritos ao admin.
- O servico roda um scan compartilhado por perfil de mercado/modo e notifica os usuarios vencidos, evitando uma varredura separada para cada usuario.

Servico associado:
- `backend/src/services/whatsappSignalService.js`
- `backend/src/services/whatsappAutoScanService.js`

Anti-spam:
- Cooldown padrao de 60 minutos por usuario/simbolo/direcao/entrada.
- Cooldown configuravel entre 15 e 1440 minutos.
- A mensagem inclui ativo, direcao, status, setup, score, entrada, stop, TP1/TP2/TP3, invalidacao e aviso de uso informativo.

---

## 🔍 Auditoria Operacional
- O roteiro de auditoria adversarial completo para este motor de processamento background está estruturado em [[audit_prompt_autoscan]].
