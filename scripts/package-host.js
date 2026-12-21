import fs from 'node:fs';
import path from 'node:path';

const output = path.resolve('dist');
if (!fs.existsSync('dist/client/index.html')) throw new Error('Build the client first.');
const planned = new Map();
function include(source, target = source) {
  if (!fs.lstatSync(source).isFile()) throw new Error('Expected a regular file: ' + source);
  planned.set(target, fs.readFileSync(source));
}
for (const directory of ['src/server', 'src/shared', 'migrations']) {
  for (const file of fs.readdirSync(directory, { recursive: true })) {
    const relative = path.join(directory, file).split(path.sep).join('/');
    if (relative === 'src/server/worker.js') continue;
    if (file.endsWith(directory === 'migrations' ? '.sql' : '.js')) include(relative);
  }
}
for (const script of ['migrate', 'admin-recovery', 'backup-export', 'backup-restore',
  'backup-verify', 'monitor', 'safe-backup', 'preflight']) include('scripts/' + script + '.js');
include('hosting/server.js', 'server.js');
include('hosting/HOSTING.md', 'HOSTING.md');
const guide = fs.readFileSync('docs/PASSWORDS.md', 'utf8');
const start = guide.indexOf('## Daily use');
if (start < 0) throw new Error('Missing password instructions.');
planned.set('PASSWORDS.md', '# Email and password access\n\nFollow [HOSTING.md](HOSTING.md) for initial setup of this prebuilt release. Email is a username. No mail service is required.\n\n' + guide.slice(start));
const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const lock = JSON.parse(fs.readFileSync('package-lock.json', 'utf8'));
delete manifest.devDependencies;
for (const dep of ['react', 'react-dom', 'lucide-react']) delete manifest.dependencies[dep];
manifest.scripts = {
  start: 'node server.js',
  ...Object.fromEntries(Object.entries(manifest.scripts).filter(([name]) =>
    name.startsWith('ops:') || ['db:verify', 'db:migrate'].includes(name))),
};
delete lock.packages[''].devDependencies;
lock.packages[''].dependencies = manifest.dependencies;
// These server libraries use a flat dependency tree. Keep their transitive
// dependencies and leave the already bundled UI out of the host install.
const runtime = new Set(Object.keys(manifest.dependencies));
for (const name of runtime) {
  const dependency = lock.packages['node_modules/' + name];
  for (const child of Object.keys(dependency.dependencies || {})) runtime.add(child);
}
lock.packages = Object.fromEntries(Object.entries(lock.packages).filter(([key]) =>
  !key || runtime.has(key.slice('node_modules/'.length))));
for (const [file, data] of [['package.json', manifest], ['package-lock.json', lock]]) {
  planned.set(file, JSON.stringify(data, null, 2) + '\n');
}
// Refuse stale files, secrets and symlinks instead of packaging local state.
for (const item of fs.readdirSync(output, { recursive: true, withFileTypes: true })) {
  const relative = path.relative(output, path.join(item.parentPath, item.name)).split(path.sep).join('/');
  if (item.isDirectory()) continue;
  if (!item.isFile() || (!planned.has(relative) &&
      !/^client\/(index\.html|assets\/[\w-]+\.(js|css|svg))$/.test(relative))) {
    throw new Error('Unexpected output file. Inspect before publishing: ' + relative);
  }
}
for (const [name, data] of planned) {
  const target = path.join(output, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
}
console.log('Node hosting package ready in dist. Read dist/HOSTING.md.');
