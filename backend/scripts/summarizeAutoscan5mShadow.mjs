import {
  getAutoscan5mShadowPath,
  summarizeAutoscan5mShadowSnapshots
} from '../src/services/scanner/autoscan5mShadowRecorder.js';

const filePath = process.argv[2] || getAutoscan5mShadowPath();
const summary = summarizeAutoscan5mShadowSnapshots({ filePath });

process.stdout.write(`${JSON.stringify({ filePath, ...summary }, null, 2)}\n`);
