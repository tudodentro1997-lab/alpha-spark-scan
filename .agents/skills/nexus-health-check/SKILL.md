---
name: nexus-health-check
description: Diagnostica a saude operacional do Alpha Spark Nexus usando evidencias locais de logs, signal journal, relatorios e codigo. Use quando o usuario perguntar se o Nexus esta ativo, por que nao abriu trades, se o Radar chega ao executor, se Stops estao protegidos, ou quando houver suspeita de rate limit, circuit breaker, ciclos sobrepostos ou falha de observabilidade.
---

# Nexus Health Check

Execute um diagnostico somente leitura. Nao altere configuracoes, banco, trades, ordens, journal ou logs durante a coleta.

## Fluxo

1. Ler `AGENTS.md` e o brain obrigatorio.
2. Ler tambem:
   - `docs/brain/nexus_execucao.md`
   - `docs/brain/varredura_automatica.md`
   - `docs/brain/bugs_abertos.md`
   - a verificacao operacional mais recente em `docs/brain/`
3. Executar o coletor local:

```powershell
node .agents/skills/nexus-health-check/scripts/collect-health.mjs
```

4. Confirmar as conclusoes importantes nos arquivos reais antes de reportar.
5. Consultar Mongo ou exchange somente quando a evidencia local nao responder a pergunta e o usuario autorizar o acesso necessario.

## Ordem Do Diagnostico

1. **Atividade:** verificar recencia de logs, journal e relatorios.
2. **Funil:** separar candidatos rejeitados, sinais publicados, tentativas de execucao, bloqueios e ordens realmente abertas.
3. **Protecao:** procurar falhas de confirmacao de Stop e divergencias do reconciler.
4. **Cobertura:** medir rate limit, circuit breaker e ciclos ignorados.
5. **Retencao:** calcular quanto tempo o `signal_journal` representa.
6. **Codigo:** rastrear a origem dos sintomas somente depois de confirmar o comportamento observado.

## Regras De Evidencia

- Mensagem `Executando trade automatica` representa tentativa, nao prova ordem aberta.
- Considerar ordem aberta apenas com sucesso de execucao e persistencia confirmada.
- Diferenciar bloqueio correto de risco de falha operacional.
- Nao concluir inatividade usando apenas o journal circular.
- Nao imprimir `.env`, chaves, tokens, cookies ou credenciais.
- Nao executar scripts com nomes como `reset`, `cleanup`, `drop` ou equivalentes.
- Nao enviar, cancelar ou alterar ordens.

## Saida

Reportar:

- veredito operacional;
- periodo coberto pelas evidencias;
- atividade confirmada;
- bloqueios dominantes;
- riscos criticos;
- lacunas de observabilidade;
- arquivos e comandos usados;
- proximas correcoes em ordem de risco.

Marcar claramente inferencias que nao foram confirmadas no banco ou na exchange.
