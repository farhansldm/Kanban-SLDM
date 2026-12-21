import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function buildPreview(root, secret) {
  const read = source => fs.readFileSync(source,'utf8');
  const runtime = path.join(root,'kanban-runtime');
  fs.mkdirSync(runtime,{recursive:true});
  for (const name of ['index.html','assets']) {
    fs.cpSync('dist/client/'+name,path.join(root,name),{recursive:true});
  }
  const entry = read('cpanel/public/index.php').replace("require dirname(__DIR__) . '/sldm-private/app.php';",
    "define('SLDM_PREVIEW',true);\n    require __DIR__.'/kanban-runtime/app.php';");
  if (!entry.includes("define('SLDM_PREVIEW'")) throw new Error('Check preview entry point');
  fs.writeFileSync(path.join(root,'index.php'),entry);
  fs.writeFileSync(path.join(root,'.htaccess'),read('cpanel/public/.htaccess')
    .replace('RewriteEngine On','RewriteEngine On\nRewriteRule ^kanban-runtime(?:/|$) - [F,L]'));
  for (const name of ['app.php','directory.php','tasks.php','auth.php']) {
    const php = read('cpanel/private/'+name).replace('declare(strict_types=1);',
      "declare(strict_types=1);\nif (!defined('SLDM_PREVIEW')) exit;");
    fs.writeFileSync(path.join(runtime,name),php);
  }
  fs.copyFileSync('cpanel/preview/schema.php',path.join(runtime,'schema.php'));
  const digest = createHash('sha256').update(secret).digest('hex');
  fs.writeFileSync(path.join(runtime,'config.php'),read('cpanel/preview/config.php')
    .replace('__FIRST_ADMIN_DIGEST__',digest));
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const folder = fs.mkdtempSync(path.resolve('dist-preview-'));
  const key = randomBytes(24).toString('hex');
  buildPreview(path.join(folder,'upload'),key);
  fs.writeFileSync(path.join(folder,'First admin code.txt'),key+'\n',{mode:0o600,flag:'wx'});
  console.log('Upload only the contents of the upload directory in '+folder);
}
