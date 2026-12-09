import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';
import { build } from 'esbuild';

const exec = promisify(execFile);
const chrome =
  process.env.CHROME_BIN ??
  (process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : 'google-chrome');

test('the Pi model catalog row keeps its focus indicator visible and unclipped after the dialog closes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'hh-pi-catalog-outline-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await build({
    entryPoints: ['apps/desktop/dev/pi-catalog-outline-acceptance.jsx'],
    bundle: true,
    format: 'esm',
    outfile: join(dir, 'check.js'),
    jsx: 'automatic',
    define: {
      'process.env.NODE_ENV': '"development"',
      __HH_DEFAULT_PET__: await readFile('plugins/pets/hi/pet.json', 'utf8'),
    },
  });
  const page = join(dir, 'index.html');
  await writeFile(
    page,
    '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="check.css"><div id="root"></div><script>onerror = message => { document.body.textContent = message }; onunhandledrejection = e => { document.body.textContent = String(e.reason) }</script><script type="module" src="check.js"></script>',
  );
  try {
    const { stdout } = await exec(
      chrome,
      [
        '--headless',
        '--disable-gpu',
        '--disable-background-networking',
        '--no-first-run',
        '--allow-file-access-from-files',
        '--user-data-dir=' + join(dir, 'profile'),
        '--virtual-time-budget=20000',
        '--dump-dom',
        pathToFileURL(page).href,
      ],
      { timeout: 90000 },
    );
    const failure = stdout.match(/<pre id="failure">([\s\S]*?)<\/pre>/);
    assert.equal(failure, null, failure ? failure[1] : undefined);
    assert.match(stdout, /data-verification="passed"/);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    t.skip('Chrome is unavailable');
  }
});
