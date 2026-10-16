import { build } from 'esbuild';
/** Shares the real service error class with data-URL fixture loaders. */
export async function loadReadGuard(service, key) {
  globalThis[key] = service;
  const result = await build({ entryPoints: ['db/rbac/ticketRead.ts'], bundle: true, write: false,
    format: 'esm', platform: 'node', plugins: [{ name: 'shared-service-error', setup(b) {
      b.onResolve({ filter: /support\/service$/ }, () => ({ path: key, namespace: 'fixture' }));
      b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents:
        `export const SupportError=globalThis[${JSON.stringify(key)}].SupportError;` }));
    } }] });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
}
