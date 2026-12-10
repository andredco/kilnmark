import { build } from 'esbuild';
import { cp, mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
await cp('web', 'dist', { recursive: true });
await cp('public', 'dist', { recursive: true });
await build({
  entryPoints: {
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
await writeFile('dist/.nojekyll', '');
