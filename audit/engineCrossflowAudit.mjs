import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const files = {
  analysis: read('backend/src/services/analysis/index.js'),
  controller: read('backend/src/controllers/marketController.js'),
  scanner: read('backend/src/services/scanner/scannerV2.js'),
  radar: read('backend/src/services/scanner/radarService.js'),
  radarModel: read('backend/src/models/Radar.js'),
  autoFeed: read('backend/src/services/autoSignalFeedService.js'),
  executor: read('backend/src/services/binanceExecutor.js'),
  scheduler: read('backend/src/services/schedulerService.js'),
  hybrid: read('backend/src/services/scanner/hybridTrigger.js'),
};

const checks = [];
function add(id, severity, title, evidence, impact, recommendation, status = 'confirmed') {
  checks.push({ id, severity, title, status, evidence, impact, recommendation });
}

const manualHybridAssigned = /analysis\.hybridTrigger\s*=\s*buildHybridTriggerDecision/.test(files.controller);
const manualHybridGates = /hybridTrigger\?\.allowed|hybridTrigger\.allowed/.test(files.controller) &&
  /isExecutable\s*=|executionBlockers\.push|manualEntryVerdict/.test(files.controller.slice(files.controller.indexOf('analysis.hybridTrigger')));
if (manualHybridAssigned && !manualHybridGates) {
  add(
    'P0-MANUAL-HYBRID-DISPLAY-ONLY', 'P0',
    'Análise manual calcula o gatilho híbrido, mas não o usa como trava operacional',
    'marketController atribui analysis.hybridTrigger, porém o resumo e o verdict continuam baseados em analysis.isExecutable/manualEntryVerdict sem condicionar hybridTrigger.allowed.',
    'Manual pode apresentar entrada liberada enquanto o mesmo setup seria bloqueado pelo Trigger Engine do Radar.',
    'Unificar um executionVerdict final e exigir hybridTrigger.allowed para ENTRY_RELEASED, ou explicitar que o manual é apenas tese e nunca entrada.'
  );
}

const scannerDirectExecution = /getAutoSignalExecutableContracts\(/.test(files.scanner) && /binanceExecutor\.executeTrade\(/.test(files.scanner);
const scannerUsesHybrid = /buildHybridTriggerDecision/.test(files.scanner);
if (scannerDirectExecution && !scannerUsesHybrid) {
  add(
    'P0-AUTO-BYPASSES-RADAR-TRIGGER', 'P0',
    'Sinais Automáticos possuem caminho de execução direta que não passa pelo gatilho híbrido do Radar',
    'scannerV2 cria contratos executáveis e chama binanceExecutor.executeTrade; o arquivo não chama buildHybridTriggerDecision.',
    'O mesmo motor pode executar um sinal no Autoscan que o Radar manteria em WATCH/WAIT por falta de microestrutura.',
    'Escolher uma única autoridade de liberação: todo automático deve passar pelo mesmo ExecutionVerdict/Trigger Engine antes do executor.'
  );
}

const shadowMarkedNonOperational = /operational:\s*false/.test(files.analysis);
const shadowConsumedOperationally = /nexusAgentsShadow\?\.final/.test(files.radar) && /agentsDirection/.test(files.radar) && /radarAnalysis\.rawSignal\s*=\s*agentsDirection/.test(files.radar);
if (shadowMarkedNonOperational && shadowConsumedOperationally) {
  add(
    'P0-SHADOW-LEAKS-INTO-RADAR', 'P0',
    'Nexus Agents marcados como shadow podem alterar o Radar operacional',
    'analysis/index.js marca nexusAgentsShadow como operational:false; radarService usa final/sendToRadar para criar direção, score e estágio quando o legado está NO_TRADE.',
    'Experimento shadow deixa de ser apenas observação e pode criar/elevar oportunidades reais sem validação equivalente.',
    'Impedir qualquer mutação operacional enquanto operational=false; registrar comparação separada no journal.'
  );
}

const symbolUniqueAlone = /symbol:\s*\{[^}]*unique:\s*true/.test(files.radarModel);
const compoundIdentity = /radarSchema\.index\(\s*\{\s*symbol:\s*1\s*,\s*marketType:\s*1\s*\}\s*,\s*\{[^}]*unique:\s*true/.test(files.radarModel);
const symbolOnlyQuery = /Radar\.findOne\(\{\s*symbol:\s*fullSymbol\s*\}\)/.test(files.radar) || /Radar\.updateOne\(\{\s*symbol:/.test(files.radar);
if (symbolUniqueAlone && !compoundIdentity && symbolOnlyQuery) {
  add(
    'P0-RADAR-SPOT-FUTURES-COLLISION', 'P0',
    'Radar identifica ativos apenas por símbolo e mistura Spot/Futures',
    'Radar schema mantém symbol unique:true; radarService faz findOne/updateOne por symbol sem marketType.',
    'BTC/USDT Spot e Futures não podem coexistir e um fluxo pode atualizar/cancelar o registro do outro.',
    'Migrar para índice único {symbol, marketType}; todas as consultas e updates devem usar ambos ou _id.'
  );
}

const duplicateRadarPipeline = (files.radar.match(/async processRadarEntry/g) || []).length === 1 &&
  (files.radar.match(/buildHybridTriggerDecision\(/g) || []).length >= 2 &&
  (files.radar.match(/applyRegimeExecutionPlanToSignal\(/g) || []).length >= 2;
if (duplicateRadarPipeline) {
  add(
    'P1-RADAR-DUPLICATED-PIPELINE', 'P1',
    'Radar mantém duas implementações do mesmo pipeline de monitoramento',
    'scanRadar e processRadarEntry repetem coleta, analyzeAsset, watcher, quality gate, hybrid trigger e atualização.',
    'Correções podem entrar em um caminho e não no outro, gerando decisões diferentes para o mesmo ativo.',
    'Extrair uma única função processEntryCore usada por cron, websocket e chamadas unitárias.'
  );
}

const schedulerFastExecTrue = /source:\s*'futures_fast_discovery'[\s\S]{0,300}executeNexus:\s*true/.test(files.scheduler) || /executeNexus:\s*true[\s\S]{0,300}source:\s*'futures_fast_discovery'/.test(files.scheduler);
const schedulerClaimsNoDirect = /FAST-DISCOVERY[\s\S]{0,1000}sem execucao direta/i.test(files.scheduler);
if (schedulerFastExecTrue && schedulerClaimsNoDirect) {
  add(
    'P1-SCHEDULER-CONTRACT-CONTRADICTION', 'P1',
    'Scheduler afirma que Fast Discovery não executa, mas envia executeNexus:true',
    'O ciclo futures_fast_discovery passa executeNexus:true e o log operacional diz “sem execução direta”.',
    'Operação e observabilidade discordam; administrador pode acreditar que um ciclo é somente radar quando não é.',
    'Alinhar configuração e mensagem; preferencialmente fast discovery deve somente armar Radar.'
  );
}

const autoSyntheticZone = /const autoWidth\s*=/.test(files.autoFeed) && /source:\s*'auto_tolerance'/.test(files.autoFeed);
if (autoSyntheticZone) {
  add(
    'P1-AUTO-SYNTHETIC-ENTRY-ZONE', 'P1',
    'Feed automático inventa uma zona de entrada quando o motor não fornece zona explícita',
    'extractEntryRange cria autoWidth por percentual/preço e distância do stop, marcando source:auto_tolerance.',
    'Uma tolerância de transporte pode parecer ao usuário uma zona técnica validada e alterar a geometria de risco.',
    'Exigir zona técnica explícita para ENTRY/EXECUTABLE; auto_tolerance apenas para exibição, nunca contrato de execução.'
  );
}

const hotMoverBias = /FAST_DISCOVERY_MIN_ABS_CHANGE\s*=\s*1\.2/.test(files.scanner) && /HOT_MOVER_MIN_ABS_CHANGE\s*=\s*4\.0/.test(files.scanner);
if (hotMoverBias) {
  add(
    'P1-PREFILTER-LATE-MOVER-BIAS', 'P1',
    'Universo automático favorece ativos que já se moveram',
    'Hot lane usa mudança absoluta de 24h >=4%; fast discovery >=1,2%, com ranking crescente pela variação.',
    'Melhora captura de continuidade, mas prejudica pré-movimento silencioso e aumenta risco de entrada tardia.',
    'Criar lane separada de compressão/volatilidade nascente sem exigir variação de 24h; medir desempenho por lane.'
  );
}

const correlatedManualScore = /structure\.trend === 'bullish'[\s\S]{0,200}longScore \+= 34/.test(files.analysis) &&
  /ema_stack_bullish/.test(files.analysis) && /macd\.histogram > 0/.test(files.analysis);
if (correlatedManualScore) {
  add(
    'P1-CORRELATED-FEATURE-COUNTING', 'P1',
    'Componente MTF soma sinais correlacionados como confirmações separadas',
    'Estrutura, BOS/CHOCH, EMA stack, MACD, RSI e ADX acumulam pontos no mesmo timeframe.',
    'Tendência pode receber confiança excessiva porque várias métricas descrevem o mesmo movimento.',
    'Agrupar por famílias (estrutura, momentum, localização, fluxo, volatilidade) e limitar contribuição por família.'
  );
}

const feedAge45 = /MAX_ITEM_AGE_MS\s*=\s*AUTO_SIGNAL_INTERVAL_MINUTES \* 3/.test(files.autoFeed);
const execAge20 = /AUTO_SIGNAL_EXECUTION_MAX_AGE_MS \|\| 20 \* 60 \* 1000/.test(files.executor);
if (feedAge45 && execAge20) {
  add(
    'P2-FEED-EXECUTION-AGE-MISMATCH', 'P2',
    'Feed pode exibir sinal por 45 minutos, enquanto o executor rejeita após 20 minutos',
    'autoSignalFeedService mantém item por 3 ciclos de 15m; binanceExecutor usa máximo padrão de 20m.',
    'Usuário pode ver “entrada pronta” que já não seria aceita pelo executor.',
    'Expor expiresAt operacional no card e usar a mesma política de idade em feed e executor.'
  );
}

const executorHasConcurrencyLock = /activeLocks\.has\(symbol\)/.test(files.executor);
const executorHasDbDuplicate = /Trade\.findOne\(\{[\s\S]{0,180}status:\s*\{\s*\$in:\s*this\.getActiveStatuses\(\)/.test(files.executor);
add(
  'CONTROL-DUPLICATE-ORDER-GUARDS', executorHasConcurrencyLock && executorHasDbDuplicate ? 'OK' : 'P1',
  'Executor possui proteção contra concorrência e trade já ativo',
  `active lock=${executorHasConcurrencyLock}; DB active-trade check=${executorHasDbDuplicate}.`,
  executorHasConcurrencyLock && executorHasDbDuplicate
    ? 'Reduz o risco de duas ordens simultâneas, mas não elimina divergência entre autoridades de decisão.'
    : 'Pode permitir duplicidade operacional.',
  'Manter as travas e adicionar idempotencyKey única por oportunidade/market/account.',
  executorHasConcurrencyLock && executorHasDbDuplicate ? 'passed' : 'confirmed'
);

const hybridUsesClosed1m = /klines1m\.length > 1 \? klines1m\.slice\(0, -1\)/.test(files.hybrid);
add(
  'CONTROL-HYBRID-CLOSED-CANDLES', hybridUsesClosed1m ? 'OK' : 'P0',
  'Trigger híbrido usa candles de 1m fechados',
  `closed 1m policy=${hybridUsesClosed1m}.`,
  hybridUsesClosed1m ? 'Reduz repaint no gatilho micro.' : 'Risco de repaint no gatilho.',
  'Preservar e testar explicitamente timestamps.',
  hybridUsesClosed1m ? 'passed' : 'confirmed'
);

const summary = {
  generatedAt: new Date().toISOString(),
  counts: checks.reduce((acc, c) => { acc[c.severity] = (acc[c.severity] || 0) + 1; return acc; }, {}),
  checks,
};

fs.mkdirSync(path.join(root, 'audit', 'output'), { recursive: true });
fs.writeFileSync(path.join(root, 'audit', 'output', 'engine-crossflow-audit.json'), JSON.stringify(summary, null, 2));

const order = { P0: 0, P1: 1, P2: 2, OK: 3 };
const rows = [...checks].sort((a, b) => order[a.severity] - order[b.severity]);
let md = '# Auditoria cruzada — Manual, Sinais Automáticos e Radar Alpha\n\n';
md += `Gerado em: ${summary.generatedAt}\n\n`;
md += `Resumo: **${summary.counts.P0 || 0} P0**, **${summary.counts.P1 || 0} P1**, **${summary.counts.P2 || 0} P2**, **${summary.counts.OK || 0} controles aprovados**.\n\n`;
md += '| Severidade | ID | Achado | Status |\n|---|---|---|---|\n';
for (const c of rows) md += `| ${c.severity} | ${c.id} | ${c.title} | ${c.status} |\n`;
md += '\n## Detalhes\n';
for (const c of rows) {
  md += `\n### ${c.severity} — ${c.title}\n\n`;
  md += `**Evidência:** ${c.evidence}\n\n`;
  md += `**Impacto:** ${c.impact}\n\n`;
  md += `**Correção recomendada:** ${c.recommendation}\n`;
}
fs.writeFileSync(path.join(root, 'audit', 'output', 'ENGINE_CROSSFLOW_AUDIT.md'), md);
console.log(JSON.stringify(summary.counts));

if ((summary.counts.P0 || 0) > 0) process.exitCode = 2;
