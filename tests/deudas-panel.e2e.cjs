// Hito 9: editar fiado y deudas desde la tarjeta (sumar, restar, total, nombre) con animaciones suaves.
// Fecha fija: lunes 14 de diciembre de 2026 (hora de Madrid). Uso: node tests/deudas-panel.e2e.cjs [captura.png]
const { chromium, devices } = require('playwright');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const KEY = 'clave-de-prueba-0123456789';
const NOW = new Date('2026-12-14T12:00:00+01:00');
const START = Date.now();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

// Servidor de pega con el mismo contrato que el workflow de n8n (ver tests/sync.e2e.cjs).
const table = new Map();
const api = http.createServer((req, res) => {
  const cors = { 'access-control-allow-origin': req.headers.origin || '*', 'access-control-allow-headers': req.headers['access-control-request-headers'] || '', 'access-control-allow-methods': 'POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const send = (code, body) => { res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers['x-gastos-key'] !== KEY) return send(403, {});
    const body = JSON.parse(raw || '{}');
    if (body.action === 'pull') {
      const since = Number(body.since) || 0;
      const rows = [...table.values()].filter((r) => r.syncedAt > since).map((r) => ({ id: r.recordId, data: r.data, updatedAt: r.clientUpdatedAt, deleted: r.deleted }));
      return send(200, { ok: true, cursor: Date.now() - 60000, rows });
    }
    if (body.action === 'push') {
      for (const row of body.rows) table.set(row.id, { recordId: row.id, data: row.data, clientUpdatedAt: row.updatedAt, deleted: row.deleted === true, syncedAt: Date.now() });
      return send(200, { ok: true });
    }
    send(400, {});
  });
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  await new Promise((r) => api.listen(0, r));
  const url = `http://localhost:${server.address().port}/`;
  const hook = `http://127.0.0.1:${api.address().port}/webhook/gastos-sync`;
  const browser = await chromium.launch();
  const errors = [];
  const eur = (s) => s.replace(/ /g, ' ');
  const step = (name) => console.log('ok -', name);

  async function device(name, opts = {}, offsetMs = 0) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'es-ES', timezoneId: 'Europe/Madrid', acceptDownloads: true, ...opts });
    await ctx.addInitScript(() => localStorage.setItem('gastos.sync.unlocked', '1'));
    const page = await ctx.newPage();
    // Todos los dispositivos comparten la misma línea temporal, que avanza en tiempo real desde NOW.
    await page.clock.install({ time: new Date(NOW.getTime() + offsetMs + (Date.now() - START)) });
    page.on('pageerror', (e) => errors.push(`${name}: ${e}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
    page.on('dialog', (d) => d.accept());
    await page.goto(url);
    return { ctx, page, text: async (sel) => eur(await page.textContent(sel)) };
  }

  const A = await device('A');
  const { page, text } = A;
  const items = async (p = page) => (await p.locator('#list .item').allTextContents()).map(eur);
  async function add(amount, category, { note = '', person = '', income = false, date = '2026-12-14' } = {}, p = page) {
    await p.click(`#add-form .seg label:has-text("${income ? 'Ingreso' : 'Gasto'}")`);
    await p.fill('#add-amount', amount);
    await p.click(`#add-cats .chip:has-text("${category}")`);
    if (person) await p.fill('#add-person', person);
    await p.fill('#add-form [name=date]', date);
    await p.fill('#add-form [name=note]', note);
    await p.evaluate(() => { document.querySelector('#add-msg').textContent = ''; });
    await p.click('#add-submit');
    await p.waitForFunction(() => document.querySelector('#add-msg').textContent.length > 0);
  }
  const row = (who, p = page) => p.locator(`#debts > li.debt:not(.leave):has(.who:has-text("${who}"))`);
  // Espera a que el importe termine de contar (la animación pasa por valores intermedios)
  const amountIs = async (who, value, p = page) => {
    await p.waitForFunction(([w, v]) => [...document.querySelectorAll('#debts > li.debt:not(.leave)')]
      .some((li) => li.querySelector('.who').textContent.includes(w) && li.querySelector('.debt-head .amt').textContent.replace(/\s/g, ' ') === v), [who, value]);
  };
  const pushed = async (test) => { for (let i = 0; i < 100 && !test(); i++) await new Promise((res) => setTimeout(res, 100)); assert.ok(test(), 'el cambio no ha llegado al servidor'); };

  // Sincronización activada desde el principio
  await page.click('#btn-data');
  await page.fill('#sync-url', hook);
  await page.fill('#sync-key', KEY);
  await page.click('#sync-save');
  await page.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync-msg').textContent));
  await page.click('#data-close');

  await add('50', 'Fiado', { person: 'Juan' });
  await add('100', 'Deudas', { person: 'María', income: true });
  assert.match(await text('#debts-total'), /^Te deben 50,00 € · Debes 100,00 €$/);

  // ---------- 1. Desplegar: un panel abierto a la vez ----------
  assert.equal(await row('Juan').locator('.debt-head').getAttribute('aria-expanded'), 'false');
  assert.ok((await row('Juan').locator('.debt-panel').boundingBox()).height < 1); // plegado
  assert.equal(await row('Juan').locator('.debt-panel').evaluate((n) => n.inert), true);
  await row('Juan').locator('.debt-head').click();
  assert.equal(await row('Juan').locator('.debt-head').getAttribute('aria-expanded'), 'true');
  await page.waitForFunction(() => document.querySelector('#debts li.open .debt-panel').getBoundingClientRect().height > 100);
  assert.match(await row('Juan').locator('.debt-hint').textContent(), /− te devuelve una parte · \+ le prestas más/);
  assert.equal(await row('Juan').locator('[name=name]').inputValue(), 'Juan');
  assert.equal(await row('Juan').locator('[name=total]').inputValue(), '50,00');
  assert.equal(await row('Juan').locator('.debt-move').count(), 1);
  await row('María').locator('.debt-head').click();
  assert.equal(await row('Juan').locator('.debt-head').getAttribute('aria-expanded'), 'false');
  assert.equal(await row('María').locator('.debt-head').getAttribute('aria-expanded'), 'true');
  await row('María').locator('.debt-head').click(); // cerrar
  assert.equal(await page.locator('#debts li.open').count(), 0);
  step('cada persona se despliega con su panel, solo uno a la vez');

  // ---------- 2. Sumar y restar sin Saldar ----------
  await row('Juan').locator('.debt-head').click();
  await row('Juan').locator('[data-act=plus]').click();
  assert.match(eur(await row('Juan').locator('.debt-msg').textContent()), /Escribe primero la cantidad/);
  assert.equal((await items()).length, 2);
  await row('Juan').locator('.debt-step').fill('10');
  await row('Juan').locator('[data-act=plus]').click();
  await amountIs('Juan', '60,00 €');
  assert.match(eur(await row('Juan').locator('.debt-msg').textContent()), /^Sumado 10,00 €\. Juan te debe 60,00 €\.$/);
  assert.equal(await row('Juan').locator('.debt-step').inputValue(), '');
  assert.equal(await row('Juan').locator('.debt-head').getAttribute('aria-expanded'), 'true'); // sigue abierto
  assert.ok((await items()).some((x) => /Más fiado.*10,00 €/.test(x)));
  await row('Juan').locator('.debt-step').fill('25,5');
  await row('Juan').locator('[data-act=minus]').click();
  await amountIs('Juan', '34,50 €');
  assert.ok((await items()).some((x) => /Devuelve una parte.*\+25,50 €/.test(x)));
  assert.equal(await row('Juan').locator('.debt-move').count(), 3);
  assert.match(eur(await row('Juan').locator('.debt-move >> nth=0').textContent()), /Devuelve una parte−25,50 €/);
  // Si le debes, − = le pagas una parte y + = te presta más
  await row('María').locator('.debt-head').click();
  assert.match(await row('María').locator('.debt-hint').textContent(), /− le pagas una parte · \+ te presta más/);
  await row('María').locator('.debt-step').fill('40');
  await row('María').locator('[data-act=minus]').click();
  await amountIs('María', '60,00 €');
  await row('María').locator('.debt-step').fill('15');
  await row('María').locator('[data-act=plus]').click();
  await amountIs('María', '75,00 €');
  assert.ok((await items()).some((x) => /Pago de una parte.*40,00 €/.test(x) && !/\+40/.test(x)));
  assert.ok((await items()).some((x) => /Más deuda.*\+15,00 €/.test(x)));
  assert.match(await text('#debts-total'), /^Te deben 34,50 € · Debes 75,00 €$/);
  step('sumar y restar desde el panel apunta el movimiento correcto (Fiado y Deudas)');

  // ---------- 3. Editar total y nombre ----------
  await row('María').locator('[name=total]').fill('50');
  await row('María').locator('[name=name]').fill('Mari');
  await row('María').locator('button[type=submit]').click();
  await amountIs('Mari', '50,00 €');
  assert.match(eur(await row('Mari').locator('.debt-msg').textContent()), /^Ahora se llama Mari \(3 movimientos\); total cambiado a 50,00 €\.$/);
  assert.equal(await row('Mari').locator('.debt-head').getAttribute('aria-expanded'), 'true');
  assert.equal(await page.locator('#debts > li.debt:not(.leave)').count(), 2);
  assert.ok((await items()).some((x) => /Ajuste del total.*25,00 €/.test(x)));
  assert.ok(!(await items()).some((x) => /María/.test(x)));
  await row('Mari').locator('button[type=submit]').click();
  assert.match(await row('Mari').locator('.debt-msg').textContent(), /No has cambiado nada/);
  await row('Mari').locator('[name=total]').fill('abc');
  await row('Mari').locator('button[type=submit]').click();
  assert.match(await row('Mari').locator('.debt-msg').textContent(), /no es un importe válido/);
  await row('Mari').locator('[name=total]').fill('50,00');
  step('cambiar el total apunta un ajuste y cambiar el nombre renombra todos sus movimientos');

  // ---------- 4. Lo que escribes sobrevive a la sincronización ----------
  await row('Juan').locator('.debt-head').click();
  await row('Juan').locator('.debt-step').fill('7');
  await page.click('#btn-refresh');
  await page.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync-status').textContent));
  assert.equal(await row('Juan').locator('.debt-step').inputValue(), '7');
  assert.equal(await row('Juan').locator('.debt-head').getAttribute('aria-expanded'), 'true');
  await pushed(() => [...table.values()].some((r) => /"person":"Mari"/.test(r.data) && /Ajuste del total/.test(r.data)));
  await pushed(() => ![...table.values()].some((r) => /"person":"María"/.test(r.data)));
  step('lo escrito en el panel no se pierde al sincronizar y los cambios se envían a n8n');

  // ---------- 5. Un movimiento del panel abre el editor; restar todo salda ----------
  await row('Juan').locator('.debt-move:has-text("Más fiado")').click();
  assert.equal(await page.inputValue('#edit-form [name=amount]'), '10,00');
  assert.equal(await page.inputValue('#edit-form [name=person]'), 'Juan');
  await page.fill('#edit-form [name=amount]', '20');
  await page.click('#edit-form button[type=submit]');
  await page.waitForFunction(() => !document.querySelector('#edit-dialog').open);
  await amountIs('Juan', '44,50 €');
  await row('Juan').locator('.debt-step').fill('44,50');
  await row('Juan').locator('[data-act=minus]').click();
  await page.waitForFunction(() => /Saldado: Juan ya no te debe nada/.test(document.querySelector('#list-msg').textContent));
  await page.waitForFunction(() => !document.querySelector('#debts > li.leave'));
  assert.equal(await page.locator('#debts > li.debt').count(), 1);
  assert.match(await text('#debts-total'), /^Te deben 0,00 € · Debes 50,00 €$/);
  // Saldar sigue estando a un toque
  await row('Mari').locator('.settle').click();
  await page.waitForFunction(() => /Nada pendiente/.test(document.querySelector('#debts').textContent));
  await page.waitForFunction(() => !document.querySelector('#debts > li.leave'));
  assert.equal(await page.locator('#debts > li').count(), 1);
  step('los movimientos del panel se editan con el editor de siempre; restar todo o Saldar la quitan de la lista');

  // ---------- 6. Animaciones y «reducir movimiento» ----------
  await add('30', 'Fiado', { person: 'Pepe' });
  assert.equal(await page.locator('#debts > li.debt.enter').count(), 1); // entra animada
  assert.notEqual(await page.$eval('#debts .debt-panel', (n) => getComputedStyle(n).transitionDuration), '0s');
  const R = await device('R', { reducedMotion: 'reduce' });
  await R.page.click('#btn-data');
  await R.page.fill('#sync-url', hook);
  await R.page.fill('#sync-key', KEY);
  await R.page.click('#sync-save');
  await R.page.waitForFunction(() => /Sincronizado/.test(document.querySelector('#sync-msg').textContent));
  await R.page.click('#data-close');
  await R.page.waitForFunction(() => /Pepe te debe/.test(document.querySelector('#debts').textContent));
  assert.equal(await R.page.locator('#debts > li.debt.enter').count(), 0);
  assert.equal(await R.page.$eval('#debts .debt-panel', (n) => getComputedStyle(n).transitionDuration), '0s');
  await row('Pepe', R.page).locator('.debt-head').click();
  await row('Pepe', R.page).locator('.debt-step').fill('5');
  await row('Pepe', R.page).locator('[data-act=plus]').click();
  // Sin animación el importe cambia de golpe: nunca pasa por valores intermedios
  await R.page.evaluate(() => { window.seen = new Set(); new MutationObserver(() => document.querySelectorAll('#debts .debt-head .amt').forEach((n) => window.seen.add(n.textContent))).observe(document.querySelector('#debts'), { subtree: true, childList: true, characterData: true }); });
  await row('Pepe', R.page).locator('.debt-step').fill('5');
  await row('Pepe', R.page).locator('[data-act=plus]').click();
  await amountIs('Pepe', '40,00 €', R.page);
  assert.deepEqual((await R.page.evaluate(() => [...window.seen])).map(eur).filter((v) => !['35,00 €', '40,00 €'].includes(v)), []);
  await pushed(() => [...table.values()].filter((r) => /"person":"Pepe"/.test(r.data)).length === 3);
  await page.click('#btn-refresh');
  await amountIs('Pepe', '40,00 €');
  step('altas y paneles animados; con «reducir movimiento» todo cambia sin animación; otro dispositivo recibe el cambio');

  // ---------- 7. Diseño ----------
  await row('Pepe').locator('.debt-head').click();
  await page.waitForTimeout(400);
  if (process.argv[2]) await page.locator('.card-debts').screenshot({ path: process.argv[2] });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  const D = await device('D', { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } });
  assert.ok(await D.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  step('sin scroll horizontal en móvil ni ordenador');

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  api.close();
  console.log('TODO OK');
})().catch((e) => { console.error(e); process.exit(1); });
