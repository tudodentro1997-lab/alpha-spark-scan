# Nexus Brain 🧠

Este diretório é o cérebro técnico do **Nexus**. Ele está organizado em subpastas estruturadas por função para evitar conflitos de regras e simplificar o desenvolvimento.

Use este vault no Obsidian para manter contexto unificado entre IAs (Codex, Antigravity, Gemini, ChatGPT) e a equipe de desenvolvimento.

---

## 📂 Organização das Pastas do Cérebro

```
docs/brain/
├── 01_central/                  # Núcleo de diretrizes e arquitetura geral do app
│   ├── memoria_principal.md     # Regras fixas e limites de admin vs público
│   ├── regras_para_ia.md        # Higiene de desenvolvimento e processos obrigatórios
│   ├── arquitetura_atual.md     # Camadas de dados, frontend e backend
│   └── roadmap.md               # Sprints e metas de evolução do produto
│
├── 02_abas_produto/             # Mapeamento técnico e regras por aba do painel
│   ├── 01_overview/             # Cockpit central e logs do servidor
│   │   └── overview.md
│   ├── 02_sinais/               # Radar de setups, planos de execução e buscas
│   │   ├── sinais.md
│   │   ├── varredura_automatica.md
│   │   └── busca_manual.md
│   ├── 03_analise_manual/       # Análise avulsa de ativos a pedido do usuário
│   │   └── analise_manual.md
│   ├── 04_analise_fundamentalista/ # Hold Scan e auditorias fundamentalistas
│   │   └── analise_fundamentalista.md
│   ├── 05_live_pro/             # Gráfico avançado, popover de indicadores, alertas
│   │   └── live_pro.md
│   ├── 06_alpha_news/           # Sentimento de notícias do mercado e filtros
│   │   └── alpha_news.md
│   ├── 07_ico_scanner/          # Lançamentos pré-vendas e novos tokens em DEX
│   │   ├── ico_scanner.md
│   │   └── ico_scanner_melhorias.md
│   └── 08_nexus_dashboard/      # Configurações do robô pessoal e auditoria do Radar
│       └── nexus_dashboard.md
│
├── 03_nexus_execucao/           # O motor de decisão operacional e simulação
│   ├── motor_de_analise.md      # Regimes de mercado e cálculo de scores
│   ├── market_intelligence_engine.md # Contrato e validação de análises multi-mercado
│   ├── regras_nexus.md          # Estados operacionais e regras de risco do robô
│   ├── nexus_execucao.md        # Logs de ciclo de trigger e conexões com exchange
│   └── backtest.md              # Regras anti-lookahead e resultados de replays
│
├── 04_infra_dados/              # Configurações de banco, exchanges e SaaS
│   ├── banco_de_dados.md        # Modelos e persistência MongoDB
│   ├── api_exchanges.md         # Integrações CCXT, Binance e Bybit
│   ├── seguranca.md             # API keys, tokens e secrets
│   ├── planos_e_creditos.md     # Consumo e estornos de Nexus Credits
│   ├── auth_login.md            # Autenticação e cadastro de usuários
│   └── infraestrutura.md        # Deploy no Render e Play Store
│
└── 05_historico_auditorias/     # Logs de erros, relatórios de replays e bugs
    ├── bugs_abertos.md          # Bugs detectados pendentes de correção
    ├── bugs_resolvidos.md       # Histórico de correções aplicadas
    ├── changelog.md             # Linha do tempo de alterações
    ├── decisoes_importantes.md  # Decisões técnicas e de arquitetura aprovadas
    └── auditorias_sinais...     # Relatórios passados de replays de 90 dias
```

---

## 🛠️ Como Usar (Fluxo Obrigatório)

### Antes de alterar qualquer arquivo de código ou cérebro:
1. Leia `docs/brain/README.md` para entender a árvore de pastas.
2. Leia [[memoria_principal]] e [[regras_para_ia]].
3. Entre na pasta correspondente à aba ou recurso a ser modificado (ex: [docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md](file:///c:/Users/rob-s/OneDrive/Desktop/Projeto%20titan/alpha-spark-scan/docs/brain/02_abas_produto/07_ico_scanner/ico_scanner.md)) e entenda as regras em vigor.

### Após realizar a alteração:
1. Atualize [[changelog]] (na pasta `05_historico_auditorias/`).
2. Atualize a nota específica do módulo alterado (dentro de sua pasta correspondente).
3. Se corrigiu um bug, retire-o de [[bugs_abertos]] e registre a resolução em [[bugs_resolvidos]].

---

## 🔗 Conexões Globais Obsidian
* [[mapa_mental]]
* [[memoria_principal]]
* [[regras_para_ia]]
* [[changelog]]
