// Headless screenshots of the mock-mode web export (phone viewport 390x844).
// Usage: npm run export:web && node scripts/screenshots.cjs [dark|light]
// Needs the `playwright` package and a Chromium it can launch (not a project dependency).
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../dist-web');
const types = { '.js': 'application/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.json': 'application/json' };
const serve = () => http.createServer((req, res) => {
  let p = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
const { chromium } = require('playwright');
const out = path.resolve(__dirname, '../docs/screenshots');
const scheme = process.argv[2] || 'dark';
const suffix = scheme === 'light' ? '-light' : '';
(async () => {
  const server = serve().listen(8099);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const base = 'http://localhost:8099';
  const shot = async (name) => { await page.waitForTimeout(900); await page.screenshot({ path: `${out}/${name}${suffix}.png` }); console.log('shot', name + suffix); };
  const go = async (p) => { await page.goto(base + p); await page.waitForTimeout(1500); };
  await go('/'); await page.waitForTimeout(1000);
  if (scheme === 'dark') await shot('00-pairing');
  await page.getByRole('button', { name: 'Pair this device' }).click();
  await page.waitForTimeout(2000);
  await shot('01-inbox');
  await go('/approval/apr_01HIGHRISKPUBLISH');
  await shot('02-approval-detail');
  await go('/approval/apr_01HIGHRISKPUBLISH/confirm');
  await page.getByPlaceholder('CONFIRM').fill('CONFIRM');
  await shot('03-high-risk-confirm');
  await go('/chat');
  await shot('04-chat');
  await go('/teams');
  await shot('05-teams');
  await go('/control');
  await shot('06-control');
  if (scheme === 'dark') {
    // End-to-end in mock mode: approve the high-risk item, then emergency stop.
    await go('/approval/apr_01HIGHRISKPUBLISH/confirm');
    await page.getByPlaceholder('CONFIRM').fill('CONFIRM');
    await page.getByRole('button', { name: 'Verify and approve' }).click();
    await page.waitForTimeout(1500);
    await go('/approval/apr_01HIGHRISKPUBLISH');
    console.log('high-risk approved in mock:', (await page.getByText('high-risk confirmed').count()) > 0);
    await page.waitForTimeout(3500);
    await go('/approval/apr_01HIGHRISKPUBLISH');
    await page.mouse.wheel(0, 2000);
    await shot('07-approval-executed');
    await go('/control');
    await page.getByRole('button', { name: 'EMERGENCY STOP' }).click();
    await page.waitForTimeout(500);
    await page.getByPlaceholder('e.g. wrong captions going out').fill('Wrong captions on the Bedtime Fox batch');
    await page.getByRole('button', { name: 'Verify and stop everything' }).click();
    await page.waitForTimeout(1500);
    await go('/');
    await shot('08-paused-banner');
    await go('/control');
    await page.getByRole('button', { name: 'Resume all agents' }).click();
    await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.waitForTimeout(1200);
    // Offline outbox: simulate offline in Settings, then send a chat message.
    await go('/settings');
    await page.getByRole('switch', { name: 'Simulate offline' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Back' }).click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Back' }).click().catch(() => {});
    await page.waitForTimeout(500);
    await page.getByRole('tab', { name: /Chat/ }).click().catch(async () => { await page.getByText('Chat', { exact: true }).last().click(); });
    await page.waitForTimeout(800);
    await page.getByLabel('Message', { exact: true }).fill('Hold the next batch until I check captions');
    await page.getByRole('button', { name: 'Send message' }).click();
    await page.waitForTimeout(800);
    await shot('09-chat-offline-queued');
    await go('/approvals'); await shot('10-approvals');
    await go('/activity'); await shot('11-activity');
    await go('/settings'); await shot('12-settings');
  }
  console.log('ERRORS', JSON.stringify(errors.slice(0, 10), null, 1));
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
