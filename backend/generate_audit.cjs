const fs = require('fs');
const path = require('path');

const JOURNAL_PATH = path.join(__dirname, 'data', 'signal_journal.json');

function runAudit() {
  if (!fs.existsSync(JOURNAL_PATH)) {
    console.log("No signal_journal.json found");
    return;
  }

  const data = JSON.parse(fs.readFileSync(JOURNAL_PATH, 'utf8'));
  // Pegar os ultimos 500 sinais
  const recent = data.slice(-500);

  const entered = [];
  const rejected = [];
  const monitored = [];
  const blockedGuard = [];

  recent.forEach(r => {
    if (r.executionOutcome === 'EXECUTED' || r.outcome === 'EXECUTED') entered.push(r);
    else if (r.blockedByGuard) blockedGuard.push(r);
    else if (r.decisionStatus === 'REJECTED') rejected.push(r);
    else monitored.push(r);
  });

  // we just print a JSON summary of 20 representative trades so the LLM can analyze them
  const sample = [
    ...entered.slice(-5),
    ...rejected.slice(-5),
    ...monitored.slice(-5),
    ...blockedGuard.slice(-5)
  ];

  console.log(JSON.stringify(sample, null, 2));
}

runAudit();
