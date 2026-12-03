/**
 * Confere se TODO o grafo de dependências de produção entrou no app.asar.
 *
 * O electron-builder monta o pacote a partir da própria varredura de
 * dependências, e uma omissão só aparece como "Cannot find module" na primeira
 * execução do .exe instalado — longe demais do build. Este script compara o
 * `npm ls --omit=dev` com o conteúdo real do asar.
 *
 * Uso: node scripts/asar-check.js [caminho/do/app.asar]
 */
const { execFileSync } = require('node:child_process');
const asar = require('@electron/asar');

const target = process.argv[2] || 'release/win-unpacked/resources/app.asar';

// --- o que deveria estar lá ---
const tree = JSON.parse(
  execFileSync('npm', ['ls', '--omit=dev', '--all', '--json'], {
    encoding: 'utf8',
    shell: true,
    maxBuffer: 32 * 1024 * 1024,
  }),
);

const expected = new Set();
(function walk(node) {
  for (const [alias, dep] of Object.entries(node.dependencies ?? {})) {
    // `npm ls` usa o alias como chave; o nome real vem em `resolved` quando o
    // pacote foi instalado sob outro nome (ex.: request -> @cypress/request).
    const name = realName(dep) ?? alias;
    if (expected.has(name)) continue;
    expected.add(name);
    walk(dep);
  }
})(tree);

function realName(dep) {
  const match = /\/(?:-\/)?(?:@[^/]+\/)?[^/]+\/-\//.exec(dep.resolved ?? '');
  if (!match) return null;
  const scoped = /\/(@[^/]+\/[^/]+)\/-\//.exec(dep.resolved);
  if (scoped) return scoped[1];
  const plain = /\/([^/]+)\/-\//.exec(dep.resolved);
  return plain ? plain[1] : null;
}

// --- o que está lá ---
// Pacotes podem estar aninhados (node_modules/a/node_modules/b), então
// registramos todo segmento que venha logo depois de um `node_modules`.
const packed = new Set();
for (const entry of asar.listPackage(target)) {
  const parts = entry.split(/[\\/]/).filter(Boolean);
  parts.forEach((part, index) => {
    if (part !== 'node_modules') return;
    const next = parts[index + 1];
    if (!next) return;
    packed.add(
      next.startsWith('@') && parts[index + 2] ? `${next}/${parts[index + 2]}` : next,
    );
  });
}

const missing = [...expected].filter((name) => !packed.has(name)).sort();

console.log(`esperados: ${expected.size}  |  empacotados: ${packed.size}`);
if (missing.length === 0) {
  console.log('OK — nenhuma dependência de produção faltando.');
  process.exit(0);
}

console.error(`\nFALTANDO (${missing.length}):`);
for (const name of missing) console.error('  -', name);
process.exit(1);
