import fs from 'node:fs';
import path from 'node:path';

const output = path.resolve('dist-cpanel');
const files = new Map();
for (const [from, to] of [['dist/client','public'],['cpanel/public','public'],['cpanel/private','sldm-private']]) {
  for (const item of fs.readdirSync(from,{recursive:true,withFileTypes:true})) {
    if (item.isDirectory()) continue;
    const src = path.join(item.parentPath,item.name);
    if (!item.isFile() || item.name==='config.php') throw new Error('Private or unexpected file: '+src);
    const name = path.relative(from,src).split(path.sep).join('/');
    if (!/^(assets\/[a-zA-Z0-9_.-]+\.(js|css|svg|png)|index\.html|index\.php|\.htaccess|app\.php|auth\.php|tasks\.php|directory\.php|config\.example\.php)$/.test(name)) {
      throw new Error('Unexpected input: '+name);
    }
    files.set(to+'/'+name,src);
  }
}
for (const name of ['schema.sql','INSTALL.md']) files.set(name,'cpanel/'+name);
if (fs.existsSync(output)) {
  for (const item of fs.readdirSync(output,{recursive:true,withFileTypes:true})) {
    if (item.isDirectory()) continue;
    const filename = path.join(item.parentPath,item.name);
    const rel = path.relative(output,filename).split(path.sep).join('/');
    if (!item.isFile()) throw new Error('Unexpected link: '+rel);
    if (files.has(rel)) continue;
    if (/^public\/assets\/[a-zA-Z0-9_.-]+\.(js|css|svg|png)$/.test(rel)) fs.unlinkSync(filename);
    else throw new Error('Inspect unexpected output: '+rel);
  }
}
for (const [name,src] of files) {
  const dest = path.join(output,name);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(src,dest);
}
console.log('cPanel package prepared in dist-cpanel. Follow INSTALL.md.');
