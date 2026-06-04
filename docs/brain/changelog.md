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
