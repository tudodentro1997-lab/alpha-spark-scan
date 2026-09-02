const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '../../');

const filesToRename = [
  { old: 'src/components/BebelHero.tsx', new: 'src/components/NexusHero.tsx' },
  { old: 'src/components/BebelHistory.tsx', new: 'src/components/NexusHistory.tsx' },
  { old: 'backend/src/services/analysis/bebelControlCenterService.js', new: 'backend/src/services/analysis/nexusControlCenterService.js' }
];

// Renomear arquivos
filesToRename.forEach(f => {
  const oldPath = path.join(rootDir, f.old);
  const newPath = path.join(rootDir, f.new);
  if (fs.existsSync(oldPath)) {
    fs.renameSync(oldPath, newPath);
    console.log(`✅ Renomeado: ${f.old} -> ${f.new}`);
  } else {
    console.log(`⚠️ Arquivo não encontrado: ${f.old}`);
  }
});

// Arquivos para buscar e substituir
function walkSync(dir, filelist = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const dirFile = path.join(dir, file);
    if (fs.statSync(dirFile).isDirectory()) {
      if (file !== 'node_modules' && file !== '.git' && file !== 'dist' && file !== 'build') {
        walkSync(dirFile, filelist);
      }
    } else {
      if (dirFile.match(/\.(js|jsx|ts|tsx|json|md)$/)) {
        filelist.push(dirFile);
      }
    }
  }
  return filelist;
}

const dirsToScan = [
  path.join(rootDir, 'src'),
  path.join(rootDir, 'backend/src'),
  path.join(rootDir, 'backend/scripts'),
  path.join(rootDir, 'backend/server.js')
];

let allFiles = [];
dirsToScan.forEach(d => {
  if (fs.existsSync(d)) {
    if (fs.statSync(d).isDirectory()) {
      allFiles = allFiles.concat(walkSync(d));
    } else {
      allFiles.push(d);
    }
  }
});

let modifiedFiles = 0;

allFiles.forEach(file => {
  let content = fs.readFileSync(file, 'utf8');
  let originalContent = content;

  // Replacements
  // First specific ones (like file imports) if needed, but exact case replacements should handle it
  content = content.replace(/Bebel/g, 'Nexus');
  content = content.replace(/bebel/g, 'nexus');
  content = content.replace(/BEBEL/g, 'NEXUS');

  if (content !== originalContent) {
    fs.writeFileSync(file, content, 'utf8');
    modifiedFiles++;
    console.log(`🔄 Modificado: ${file.replace(rootDir, '')}`);
  }
});

console.log(`🎉 Concluído! ${modifiedFiles} arquivos modificados.`);
