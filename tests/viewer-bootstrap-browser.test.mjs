import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const samplePath = path.join(root, 'sample', 'ring.glb');
const mime = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.wasm', 'application/wasm'],
  ['.glb', 'model/gltf-binary'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml']
]);

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/__heartbeat' || url.pathname === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }
    if (url.pathname === '/__model') {
      if ((request.headers.referer || '').includes('missing=1')) {
        response.writeHead(404, { 'Content-Type': 'text/plain' });
        response.end('No model supplied');
        return;
      }
      const bytes = await fs.readFile(samplePath);
      response.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Cache-Control': 'no-store' });
      response.end(bytes);
      return;
    }
    const pathname = decodeURIComponent(url.pathname === '/' ? '/viewer.html' : url.pathname);
    const filename = path.resolve(root, '.' + pathname);
    if (filename !== root && !filename.startsWith(root + path.sep)) {
      response.writeHead(403); response.end('Forbidden'); return;
    }
    const bytes = await fs.readFile(filename);
    response.writeHead(200, {
      'Content-Type': mime.get(path.extname(filename).toLowerCase()) || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    response.end(bytes);
  } catch (error) {
    response.writeHead(404, { 'Content-Type': 'text/plain' });
    response.end('Not found');
  }
});

let browser;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--no-sandbox']
  });

  async function openViewer(query) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.stack || error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().includes('status of 404 (Not Found)')) {
        errors.push('console: ' + message.text());
      }
    });
    page.on('response', response => {
      const pathname = new URL(response.url()).pathname;
      if (!response.ok() && pathname !== '/__model' && pathname !== '/favicon.ico') {
        errors.push('HTTP ' + response.status() + ': ' + response.url());
      }
    });
    page.on('requestfailed', request => errors.push('request failed: ' + request.url() + ' — ' + request.failure()?.errorText));
    await page.goto(`http://127.0.0.1:${address.port}/viewer.html?${query}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__GLB_VIEWER_BOOTED__ === true, null, { timeout: 30000 })
      .catch(() => {
        throw new Error('Viewer application did not finish booting. ' + errors.join(' | '));
      });
    return { page, errors };
  }

  {
    const { page, errors } = await openViewer('test=1&open=1');
    await page.waitForFunction(() => Boolean(window.__GLB_VIEWER_TEST__?.currentModel), null, { timeout: 30000 });
    if (errors.length) throw new Error('Selected-model startup emitted browser errors: ' + errors.join(' | '));
    console.log('PASS: selected /__model file loads through the desktop startup route.');
    await page.close();
  }

  {
    const { page, errors } = await openViewer('test=1&open=1&missing=1');
    await page.waitForFunction(() => {
      const error = document.getElementById('error');
      return window.__GLB_VIEWER_TEST__?.currentModel === null && error && getComputedStyle(error).display !== 'none';
    }, null, { timeout: 10000 });
    const errorOverlay = await page.locator('#error').evaluate(element => getComputedStyle(element).display !== 'none');
    if (!errorOverlay) throw new Error('Expected the missing-model startup to show the model error state.');

    // Verify the toolbar button invokes the hidden file input, then assign the
    // fixture directly. Waiting for Chromium's native filechooser event is
    // flaky in headless Windows CI (the same workflow can pass on PR and fail
    // on the subsequent push despite identical source).
    await page.locator('#file-input').evaluate(input => {
      input.addEventListener('click', () => {
        window.__GLB_VIEWER_FILE_PICKER_OPENED__ = true;
      }, { once: true });
    });
    await page.locator('#file-picker-btn').click();
    await page.waitForFunction(() => window.__GLB_VIEWER_FILE_PICKER_OPENED__ === true);
    await page.locator('#file-input').setInputFiles(samplePath);
    await page.waitForFunction(() => Boolean(window.__GLB_VIEWER_TEST__?.currentModel), null, { timeout: 30000 });
    if (errors.length) throw new Error('Open GLB after an empty startup emitted browser errors: ' + errors.join(' | '));
    console.log('PASS: Open GLB remains usable when startup has no model and loads a chosen file.');
    await page.close();
  }
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
