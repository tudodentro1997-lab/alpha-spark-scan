# Decisões Importantes — Alpha Spark Scan

Este arquivo registra decisões técnicas, estratégicas e de produto.

## Modelo de decisão

```md
## Decisão: Título

- Data:
- Área: Produto / Backend / Frontend / Nexus / Backtest / Infra / Monetização
- Decisão:
- Motivo:
- Alternativas consideradas:
- Impacto:
- Riscos:
- Status: Ativa / Em revisão / Cancelada
```

---

## Decisão: Criar memória técnica central em `docs/brain/`

- Data: 2026-06-04
- Área: Organização / IA / Documentação
- Decisão: Criar uma pasta de memória técnica do projeto para ser consultada e atualizada por Codex, Antigravity, ChatGPT, Gemini ou qualquer IA/desenvolvedor.
- Motivo: Evitar perda de contexto, mudanças duplicadas, motores paralelos, bugs recorrentes e auditorias repetidas.
- Alternativas consideradas: Manter memória apenas em chats soltos ou documentos externos.
- Impacto: Toda IA deve ler esta pasta antes de mexer no projeto e atualizar a memória depois.
- Riscos: A memória ficar desatualizada se as IAs não forem obrigadas a atualizar.
- Status: Ativa

## Decisão: Priorizar Spot e análise no lançamento inicial

- Data: 2026-06-04
- Área: Produto / Risco
- Decisão: O lançamento inicial deve priorizar análise gráfica, varredura, radar e validação. Execução automática e Futures devem ficar para etapa posterior.
- Motivo: Reduzir risco legal, técnico e operacional.
- Alternativas consideradas: Lançar execução automática desde o início.
- Impacto: Produto começa mais seguro e mais fácil de validar.
- Riscos: Menor apelo para usuários avançados no começo.
- Status: Ativa
