import fs from 'fs';
import path from 'path';

function inspectFile(filename) {
  const filepath = path.join('./backend', filename);
  if (!fs.existsSync(filepath)) {
    console.log(`File not found: ${filepath}`);
    return;
  }
  const stats = fs.statSync(filepath);
  console.log(`\nFile: ${filename} | Size: ${(stats.size / 1024 / 1024).toFixed(2)} MB`);
  
  try {
    const raw = fs.readFileSync(filepath, 'utf8');
    const parsed = JSON.parse(raw);
    console.log(`Type: ${typeof parsed}`);
    if (Array.isArray(parsed)) {
      console.log(`Array length: ${parsed.length}`);
      if (parsed.length > 0) {
        console.log("First element keys:", Object.keys(parsed[0]));
        console.log("Sample element:", JSON.stringify(parsed[0], null, 2).slice(0, 1000));
      }
    } else {
      console.log("Keys:", Object.keys(parsed));
      if (parsed.results) {
        console.log("Results type:", typeof parsed.results);
        if (Array.isArray(parsed.results)) {
          console.log("Results length:", parsed.results.length);
          if (parsed.results.length > 0) {
            console.log("First result keys:", Object.keys(parsed.results[0]));
            console.log("Sample result:", JSON.stringify(parsed.results[0], null, 2).slice(0, 1000));
          }
        }
      }
    }
  } catch (err) {
    console.error(`Error reading/parsing ${filename}:`, err.message);
  }
}

inspectFile('audit_report_bebel_final.json');
inspectFile('backtest_results_real.json');
inspectFile('audit_output.json');
