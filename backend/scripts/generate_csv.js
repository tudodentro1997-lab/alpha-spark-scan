import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rawData = JSON.parse(fs.readFileSync(path.join(__dirname, 'raw_test_results.json'), 'utf8'));

const headers = [
  'moeda',
  'categoria',
  'score_final',
  'utilidade',
  'tokenomics',
  'seguranca',
  'liquidez',
  'equipe',
  'comunidade',
  'desenvolvimento',
  'onchain',
  'recomendacao_hold',
  'principais_riscos',
  'dados_faltantes',
  'erro_detectado',
  'melhoria_sugerida'
];

const rows = [headers.join(',')];

for (const result of rawData) {
  const c = result.coin;
  if (result.status === 'error') {
    rows.push(`${c},,,, , , , , , , , , , ,"${result.error}","Implementar fallback de busca local/cache para endpoints restritos"`);
    continue;
  }
  
  const d = result.data;
  const score = d.score || {};
  const concl = d.conclusion || {};
  const missing = d.missingData || [];
  
  const row = [
    c,
    concl.tipoAtivo || 'Desconhecido',
    score.total || 0,
    score.utilidade || 0,
    score.tokenomics || 0,
    score.seguranca || 0,
    score.liquidez || 0,
    score.equipe || 0,
    score.comunidade || 0,
    score.desenvolvimento || 0,
    score.onchain || 0,
    d.holdAssessment?.recommendation || 'Evitar completamente',
    `"${concl.riscos ? concl.riscos.join('; ') : ''}"`,
    `"${missing.join('; ')}"`,
    'Nenhum (Sucesso)',
    'N/A'
  ];
  
  rows.push(row.join(','));
}

fs.writeFileSync(path.join(__dirname, '../../testes_moedas_fundamentalistas.csv'), rows.join('\n'));
console.log('CSV gerado com sucesso!');
