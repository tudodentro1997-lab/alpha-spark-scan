# Alpha Spark Brain

Memória técnica central do projeto **Alpha Spark Scan**.

Esta pasta funciona como um cérebro externo para Codex, Antigravity, Gemini, ChatGPT ou qualquer IA/desenvolvedor que trabalhe no projeto.

## Objetivo

Manter uma fonte única de verdade sobre:

- visão do produto;
- arquitetura atual;
- regras críticas do Nexus;
- decisões técnicas;
- bugs conhecidos;
- histórico de mudanças;
- prompts de auditoria;
- padrões obrigatórios para futuras alterações.

## Como usar

Antes de alterar código, a IA deve ler obrigatoriamente:

1. `memoria_principal.md`
2. `regras_para_ia.md`
3. `arquitetura_atual.md`
4. `regras_nexus.md`
5. `bugs_abertos.md`
6. `changelog.md`

Depois da alteração, a IA deve atualizar:

- `changelog.md`
- o arquivo do módulo afetado;
- `bugs_abertos.md`, se encontrar problema novo;
- `bugs_resolvidos.md`, se corrigir problema;
- `decisoes_importantes.md`, se tomar decisão técnica ou de produto.

## Regra de ouro

Nada de memória solta em chat. Toda mudança relevante precisa virar registro aqui.

Sem isso, o projeto vira bagunça: uma IA muda algo, outra não sabe, o backtest testa uma coisa e o app executa outra.