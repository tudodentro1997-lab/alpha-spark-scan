import fs from 'fs';
import readline from 'readline';

const logFile = './backend/logs/combined.log';
if (!fs.existsSync(logFile)) {
  console.log("No combined.log found.");
  process.exit(0);
}

console.log("Searching combined.log for real trade executions...");

const fileStream = fs.createReadStream(logFile);
const rl = readline.createInterface({
  input: fileStream,
  crlfDelay: Infinity
});

let lineCount = 0;
let matchCount = 0;
const matches = [];

rl.on('line', (line) => {
  lineCount++;
  if (line.includes('[TRADE LOGGER]') || line.includes('Historico') || line.includes('parcial') || line.includes('Order:') || line.includes('Position opened') || line.includes('closed for PnL')) {
    matchCount++;
    matches.push({ lineNum: lineCount, text: line });
    if (matches.length > 100) {
      matches.shift(); // keep last 100
    }
  }
});

rl.on('close', () => {
  console.log(`Total lines scanned: ${lineCount}`);
  console.log(`Total matching lines found: ${matchCount}`);
  console.log("\nLast 30 matching lines:");
  const last30 = matches.slice(-30);
  last30.forEach(m => console.log(`Line ${m.lineNum}: ${m.text}`));
});
