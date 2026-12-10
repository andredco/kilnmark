import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('web', 'dist', { recursive: true });
await build({
  entryPoints: {
    'mainnet-bitcoin': 'mainnet/bitcoin.mjs',
    'meteora-mainnet': 'mainnet/meteora.mjs',
    'issuer-mainnet': 'mainnet/issuer.mjs',
    'profile-mainnet': 'mainnet/profile.mjs',
    'timestamp-mainnet': 'mainnet/timestamp.mjs',
    'verify-browser': 'client/verify.mjs',
    'publish-browser': 'client/publish.mjs',
    'signet-browser': 'client/signet.mjs',
    'settle-browser': 'client/settle.mjs',
  },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  splitting: true,
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  inject: ['client/buffer.mjs'],
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.DEBUG': 'undefined',
    'process.browser': 'true',
  },
  plugins: [
    {
      name: 'browser-signatures',
      setup(build) {
        build.onResolve({ filter: /^\.\/crypto\.mjs$/ }, (a) =>
          a.importer.endsWith('/protocol/index.mjs')
            ? { path: resolve('client/crypto-browser.mjs') }
            : undefined,
        );
      },
    },
  ],
});
// A newly fetched page must also refresh its nested static and dynamic imports.
// Keep stable paths so already-open tabs can still resolve modules on a static host.
const entries = await readdir('dist', { recursive: true, withFileTypes: true });
const files = entries.filter(entry => entry.isFile())
  .map(entry => relative('dist', resolve(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();
const hash = createHash('sha256');
for (const file of files) {
  const bytes = await readFile(resolve('dist', file));
  hash.update(file + '\0' + bytes.length + '\0').update(bytes);
}
const revision = hash.digest('hex').slice(0, 16);
const versioned = path => path + '?build=' + revision;
const imports = Object.fromEntries(files.filter(file => file.endsWith('.mjs')).map(file => {
  const path = './' + file;
  return [path, versioned(path)];
}));
const page = await readFile('dist/index.html', 'utf8');
const moduleMap = `<meta name="kilnmark-build" content="${revision}" />\n    <script type="importmap">${JSON.stringify({ imports })}</script>`;
const html = page
  .replace(/(src|href)="(\.\/[^"?#]+)"/g, (_, attr, path) => `${attr}="${versioned(path)}"`)
  .replace('<!-- build:module-map -->', moduleMap);
for (const file of files.filter(file => file.endsWith('.css'))) {
  const path = resolve('dist', file);
  const css = await readFile(path, 'utf8');
  await writeFile(path, css.replace(/url\((['"]?)(\.\/[^)'"]+)\1\)/g,
    (_, quote, asset) => 'url(' + quote + versioned(asset) + quote + ')'));
}
await cp('public', 'dist', { recursive: true });
await writeFile('dist/index.html', html);
await writeFile('dist/.nojekyll', '');
