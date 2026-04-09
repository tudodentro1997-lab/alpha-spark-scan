const fs = require('fs');

const files = [
  'src/components/AIAssistant.tsx',
  'src/lib/ai-mock.ts',
  'src/lib/binance-api.ts'
];

for (const file of files) {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    content = content.replace(/\\`/g, '`').replace(/\\\$/g, '$');
    fs.writeFileSync(file, content);
    console.log(`Fixed ${file}`);
  }
}
