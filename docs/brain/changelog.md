<<<<<<< HEAD
# Changelog

Modelo para nova entrada:

```md
## AAAA-MM-DD - Titulo

Tipo: feature | fix | docs | refactor | test | audit
Modulo:
Arquivos alterados:
- 
Resumo:
Validacao:
Riscos restantes:
Links:
- nome_da_nota_relacionada
```

## 2026-06-05 - Migracao para Obsidian Brain

Tipo: docs
Modulo: Memoria tecnica / IA
Arquivos alterados:
- `AGENTS.md`
- `docs/brain/README.md`
- `docs/brain/mapa_mental.md`
- `docs/brain/memoria_principal.md`
- `docs/brain/regras_para_ia.md`
- `docs/brain/arquitetura_atual.md`
- `docs/brain/regras_nexus.md`
- `docs/brain/backtest.md`
- `docs/brain/bugs_abertos.md`
- `docs/brain/bugs_resolvidos.md`
- `docs/brain/decisoes_importantes.md`
- `docs/brain/roadmap.md`
- `docs/brain/prompt_mestre_para_ia.md`
- notas modulares em `docs/brain/`

Resumo:
- Criada estrutura Obsidian Brain oficial para o projeto.
- Criado `AGENTS.md` obrigando IAs a ler e atualizar o cerebro tecnico.
- Migrada memoria do arquivo legado `CEREBRO_ALPHA_SPARK.md` para [[memoria_principal]].

Validacao:
- Conferida inexistencia previa de `AGENTS.md` e `docs/brain/`.
- Criados links internos para Graph View.

Riscos restantes:
- O arquivo legado `CEREBRO_ALPHA_SPARK.md` ainda existe e deve ser tratado como historico.

Links:
- [[memoria_principal]]
- [[mapa_mental]]
- [[regras_para_ia]]

## 2026-06-05 - Nexus TEST automatico alinhado ao pipeline real paper

Tipo: fix
Modulo: Nexus / Executor
Arquivos alterados:
- `backend/src/services/binanceExecutor.js`
- `backend/src/services/exchange/PaperExchangeAdapter.js`
- `backend/src/tests/binanceExecutor.test.js`

Resumo:
- TEST automatico deixou de apenas logar simulacao.
- Agora cria trade TEST monitoravel via pipeline paper.

Validacao:
- `node --check backend/src/services/binanceExecutor.js`
- `node --check backend/src/services/exchange/PaperExchangeAdapter.js`
- `node --test --test-name-pattern "TEST automatic" backend/src/tests/binanceExecutor.test.js`
- `npm.cmd run build`

Riscos restantes:
- Paper nao simula perfeitamente partial fill, rejeicao real, slippage real ou book real extremo.

Links:
- [[regras_nexus]]
- [[nexus_execucao]]
- [[bugs_resolvidos]]

## 2026-06-05 - Auditoria e melhorias profundas na aba Analise Fundamentalista

Tipo: feature + fix + audit
Modulo: Fundamental Analysis (Backend + Frontend)
Arquivos alterados:
- `backend/src/services/fundamentalService.js`
- `src/lib/fundamental-api.ts`
- `src/components/FundamentalAnalysis.tsx`
- `relatorio_auditoria_aba_analise.md`
- `testes_moedas_fundamentalistas.csv`
- `fontes_usadas.md`
- `falhas_criticas.md`
- `melhorias_priorizadas.md`

Resumo:
- Corrigido score injusto para L1s nativas (BTC/ETH/SOL) via MATURE_L1_WHITELIST. Agora recebem score justo de seguranca (9), on-chain (8), equipe (7+) e comunidade (6+).
- Adicionado COIN_ID_MAP com 70+ moedas para fallback contra rate limit do CoinGecko. PEPE e FLOKI nao falharao mais.
- Exibido holdAssessment na analise individual (recommendation, maxPortfolioPct, horizon, reasons, risks, conditionsToImprove).
- Adicionados socialLinks (Twitter, Telegram, Reddit, GitHub, Discord, Explorer) no header do token.
- Expandidas flags de seguranca GoPlus: agora exibe Codigo Aberto, Proxy, Blacklist e Owner Oculto alem dos 4 existentes.
- Adicionado Reddit subscribers na secao Comunidade e Stars na secao Dev Activity.
- Score de comunidade graduado (10/8/6/4/3/2) em vez de binario (8/4).
- Classificacao de tipo de ativo expandida para 7 categorias: Projeto solido, Infraestrutura/L1-L2, DeFi com produto, Utilitario DeFi, Promissor, Especulativo, Possivel scam.
- Calculado volumeFalsoDetectado via heuristica vol/mcap ratio > 1.5x.
- Adicionado explorerUrl para link direto ao Etherscan/BscScan/Solscan.

Validacao:
- Revisao de codigo das 3 alteracoes.
- Verificacao de tipos TypeScript alinhados ao backend.

Riscos restantes:
- DropsTab API key ainda precisa ser configurada em producao.
- Distribuicao de tokens (equipe/VCs/comunidade) continua null - requer integracao CryptoRank/Messari.
- Comparacao side-by-side entre projetos nao implementada (versao Pro).

Links:
- [[arquitetura_atual]]
- [[decisoes_importantes]]
=======
# Changelog — Alpha Spark Brain

Histórico de mudanças relevantes no projeto e nesta memória técnica.

## Modelo

```md
## AAAA-MM-DD — Título da mudança

- Tipo: Documentação / Código / Bugfix / Arquitetura / Produto / Segurança
- Módulo:
- Resumo:
- Arquivos alterados:
- Risco:
- Como testar:
- Observações:
```

---

## 2026-06-04 — Criação do Alpha Spark Brain

- Tipo: Documentação / Organização
- Módulo: Memória técnica do projeto
- Resumo: Criada a estrutura inicial `docs/brain/` para funcionar como memória central do Alpha Spark Scan.
- Arquivos criados:
  - `README.md`
  - `memoria_principal.md`
  - `regras_para_ia.md`
  - `arquitetura_atual.md`
  - `regras_nexus.md`
  - `backtest.md`
  - `bugs_abertos.md`
  - `bugs_resolvidos.md`
  - `decisoes_importantes.md`
  - `changelog.md`
- Risco: Baixo. Apenas documentação.
- Como testar: Verificar se os arquivos existem e se qualquer IA consegue ler a pasta antes de alterar código.
- Observações: Toda tarefa futura deve atualizar este changelog.

## 2026-06-04 — Criação de instrução raiz para agentes IA

- Tipo: Documentação / Organização / Governança
- Módulo: Fluxo de trabalho com IA
- Resumo: Criado `AGENTS.md` na raiz do repositório para obrigar Codex, Antigravity, Gemini, ChatGPT ou qualquer agente a ler `docs/brain/` antes de alterar código e atualizar a memória depois da mudança.
- Arquivos alterados:
  - `AGENTS.md`
  - `docs/brain/changelog.md`
- Risco: Baixo. Apenas documentação.
- Como testar: Abrir o repositório e confirmar que `AGENTS.md` está na raiz com as instruções obrigatórias.
- Observações: Este arquivo deve ser tratado como regra operacional do projeto. Alterações futuras precisam preservar o fluxo: ler cérebro → modificar → salvar no cérebro.

## 2026-06-04 — Criação do mapa mental para Obsidian Graph View

- Tipo: Documentação / Organização / Obsidian
- Módulo: Alpha Spark Brain
- Resumo: Criado `mapa_mental.md` com links internos no padrão Obsidian para formar conexões visuais no Graph View. Também foram adicionados links na memória principal e reforçada no `AGENTS.md` a obrigação de usar links `[[arquivo]]` ao atualizar notas.
- Arquivos alterados:
  - `docs/brain/mapa_mental.md`
  - `docs/brain/memoria_principal.md`
  - `AGENTS.md`
  - `docs/brain/changelog.md`
- Risco: Baixo. Apenas documentação.
- Como testar: Abrir `docs/brain/` como vault no Obsidian e acessar o Graph View.
- Observações: Quanto mais notas e links internos forem adicionados, mais o gráfico ficará parecido com uma esfera/constelação.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
