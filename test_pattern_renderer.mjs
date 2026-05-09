import { renderPatternChart, svgToDataUri } from './backend/src/services/analysis/patternChartRenderer.js';
import fs from 'fs';

const mockKlines = [];
for (let i = 0; i < 60; i++) {
  mockKlines.push({
    open: 100 + Math.sin(i / 5) * 10,
    high: 115 + Math.sin(i / 5) * 10,
    low: 85 + Math.sin(i / 5) * 10,
    close: 105 + Math.sin(i / 5) * 10,
    time: Date.now() - (60 - i) * 3600000
  });
}

const mockPattern = {
  name: 'Head & Shoulders (OCO)',
  type: 'reversal',
  direction: 'SHORT',
  confidence: 8.5,
  confirmed: true,
  details: { neckline: 95 }
};

const svg = renderPatternChart(mockKlines, mockPattern, 'BTC', '1H');
if (svg) {
  console.log('✅ SVG generated successfully');
  fs.writeFileSync('pattern_test.svg', svg);
  console.log('Saved to pattern_test.svg');
} else {
  console.error('❌ Failed to generate SVG');
}
