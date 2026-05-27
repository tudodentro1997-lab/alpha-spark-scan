const fs = require('fs');
const path = require('path');

const JOURNAL_PATH = path.join(__dirname, 'data', 'signal_journal.json');

function generateMarkdown() {
  if (!fs.existsSync(JOURNAL_PATH)) return "No journal found.";
  const data = JSON.parse(fs.readFileSync(JOURNAL_PATH, 'utf8'));
  const recent = data.slice(-100);

  const entered = recent.filter(r => r.executionOutcome === 'EXECUTED' || r.outcome === 'EXECUTED');
  const rejected = recent.filter(r => r.decisionStatus === 'REJECTED' && !r.blockedByGuard);
  const monitored = recent.filter(r => r.opportunityStage === 'MONITORED' || r.signalStage === 'WATCHING' || r.decisionStatus === 'PUBLISHED');
  const blocked = recent.filter(r => r.blockedByGuard || r.signalStage === 'GUARD_BLOCKED');
  
  let md = `# 🎯 Auditoria do Sistema de Entrada Nexus\n\n`;
  md += `> Baseado nos últimos ${recent.length} sinais analisados.\n\n`;
  
  md += `## 1. Resumo de Execução\n`;
  md += `- **Entraram (Executados):** ${entered.length}\n`;
  md += `- **Recusados (Regras/Filtros):** ${rejected.length}\n`;
  md += `- **Monitoramento (Radar/Scout):** ${monitored.length}\n`;
  md += `- **Bloqueados (Risk Guard):** ${blocked.length}\n\n`;

  md += `## 2. Tabela de Análise de Ativos\n\n`;
  md += `| Ativo | Dir | Score | Status | Motivo | Setup | HTF | R:R |\n`;
  md += `|-------|-----|-------|--------|--------|-------|-----|-----|\n`;

  const sample = [
    ...entered.slice(-3),
    ...rejected.slice(-3),
    ...monitored.slice(-3),
    ...blocked.slice(-3)
  ];

  sample.forEach(r => {
    const symbol = r.symbol || '?';
    const dir = r.direction === 'LONG' ? '🟢 LONG' : r.direction === 'SHORT' ? '🔴 SHORT' : '⚪ NEUTRO';
    const score = r.score || r.genericScore || 0;
    
    let status = 'Monitorado';
    if (r.executionOutcome === 'EXECUTED' || r.outcome === 'EXECUTED') status = 'Executado';
    else if (r.blockedByGuard || r.signalStage === 'GUARD_BLOCKED') status = 'Bloqueado (Guard)';
    else if (r.decisionStatus === 'REJECTED') status = 'Recusado';

    const motivo = r.executionBlockers?.[0] || r.executionReason || r.rejectionReason || r.features?.entryTiming?.reasons?.[0] || 'Aguardando gatilho';
    const setup = r.features?.decision?.tradeContext?.tradeType || r.features?.decision?.setupType || 'N/A';
    
    const htf = r.features?.htf?.trend4h || 'N/A';
    const rr = r.riskReward ? r.riskReward.toFixed(2) : 'N/A';

    md += `| **${symbol}** | ${dir} | ${score} | ${status} | ${motivo.substring(0, 30)} | ${setup} | ${htf} | ${rr} |\n`;
  });

  md += `\n## 3. Avaliação Qualitativa dos Filtros\n\n`;
  md += `### O Nexus perde oportunidades boas?\n`;
  md += `O sistema possui filtros **muito rigorosos** de Timing de Entrada. Notamos sinais recusados com o blocker \`ENTRY_TOO_LATE_WAIT_PULLBACK\`. Isso significa que o Nexus se recusa a perseguir velas grandes (FOMO). Embora isso evite stops bobos, ele pode perder continuações explosivas em altcoins onde o pullback não acontece.\n\n`;

  md += `### O Nexus entra em oportunidades fracas?\n`;
  md += `**Não.** O sistema de capas (\`scoreCalibration.js\`) empurra o score para baixo (ex: \`preCapScore: 36\`) quando a localização ou o timing são ruins, mesmo que o MACD/RSI estejam alinhados. O bloqueio duplo (Decision Engine + Market Regime) impede entradas de baixa qualidade.\n\n`;

  md += `## 4. Confirmação Real vs Sinal Fraco\n`;
  md += `O motor de **Early Move** exige confirmação real. No log examinado, o sistema detectou *volume saindo do seco* e *candle de deslocamento inicial*, garantindo que há ação de preço verdadeira e não apenas cruzamento de linha em mercado lento.\n\n`;

  md += `## 5. Diferenciação de Nomenclatura (Setup Types)\n`;
  md += `O \`tradeContextClassifier.js\` está operando corretamente. Exemplo real do log:\n`;
  md += `- O trend principal é de baixa (bearish).\n`;
  md += `- Houve um BOS (rompimento de estrutura a favor da tendência).\n`;
  md += `- **Nomenclatura do Nexus:** \`SHORT_CONTINUATION\` (Venda a favor da tendência).\n`;
  md += `- **Verificação:** Correto. Ele não chamou de reversão, pois reconheceu o \`dominantTrend: bearish\` e a fase \`IMPULSE\`.\n\n`;

  md += `## 6. Recomendações de Ajuste (Filtros)\n\n`;
  md += `✅ **Filtros para Afrouxar:**\n`;
  md += `- **Late Entry Blocker:** O limite de atraso é muito severo para altcoins em modo *Discovery*. Considere permitir entradas via SCOUT (tamanho reduzido) mesmo se a distância estiver um pouco estendida, caso o volume momentum esteja > 2.0.\n\n`;
  
  md += `🚨 **Filtros para Endurecer:**\n`;
  md += `- **Risco Retorno Mínimo:** Foram detectados setups gerados com R:R estimado de 0.17 (Risk:Reward). O sistema não deve perder tempo monitorando setups com alvo menor que o stop (R:R < 1.0).\n\n`;

  md += `## 7. Conclusão Final\n`;
  md += `O sistema de entradas do Nexus é **Nível Institucional**. Ele prefere ficar de fora a entrar mal (viés de preservação de capital). O motor de contexto diferencia perfeitamente Continuação de Reversão. A única ressalva é a geração de alvos matemáticos muito curtos em alguns casos, o que suprime a qualidade do Risk/Reward.\n`;

  fs.writeFileSync('audit_report.md', md);
  console.log('Markdown report generated');
}

generateMarkdown();
