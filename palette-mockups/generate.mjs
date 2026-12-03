import { chromium } from '../client/node_modules/@playwright/test/index.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const output = path.dirname(fileURLToPath(import.meta.url));
const origin = 'http://localhost:5173';
const palettes = [
  { id: 'cobalt', name: 'Cobalt', main: '#2859c5', hover: '#2048a2', wash: '#e4ecff', soft: '#a8c1ff', dark: '#173779', hue: 222 },
  { id: 'evergreen', name: 'Evergreen', main: '#226b56', hover: '#185340', wash: '#e2f1e9', soft: '#a8d6c1', dark: '#124634', hue: 161 },
  { id: 'aubergine', name: 'Aubergine', main: '#69488e', hover: '#533671', wash: '#eee6f5', soft: '#cbb4df', dark: '#3c2754', hue: 269 },
  { id: 'berry', name: 'Berry', main: '#9c3c69', hover: '#802c53', wash: '#f9e6ef', soft: '#e8b1c9', dark: '#62203f', hue: 333 },
  { id: 'graphite', name: 'Graphite', main: '#3b4651', hover: '#283440', wash: '#ebeff2', soft: '#bfc9d2', dark: '#1e2830', hue: 210 },
];

const mockApplications = [
  { _id: 'a1', role: 'Product Designer', company: 'Northstar', location: 'Remote', status: 'wishlist', position: 0 },
  { _id: 'a2', role: 'Frontend Engineer', company: 'Fieldwork', location: 'Kathmandu', status: 'applied', position: 0 },
  { _id: 'a3', role: 'UX Researcher', company: 'Relay', location: 'Hybrid', status: 'applied', position: 1 },
  { _id: 'a4', role: 'Design Systems Lead', company: 'Harbor', location: 'Remote', status: 'interview', position: 0 },
  { _id: 'a5', role: 'Senior Product Designer', company: 'Morrow', location: 'Remote', status: 'offer', position: 0 },
];

const transformSource = `(${function transform(input, palette) {
  const exact = {
    '#2563eb': palette.main,
    '#1d4ed8': palette.hover,
    '#dbeafe': palette.wash,
    '#93c5fd': palette.soft,
    '#1e40af': palette.dark,
  };
  const toHex = (v) => Math.round(v).toString(16).padStart(2, '0');
  const recolor = (hex) => {
    const key = hex.toLowerCase();
    if (exact[key]) return exact[key];
    const raw = key.length === 4 ? key.slice(1).split('').map((v) => v + v) : key.match(/[0-9a-f]{2}/g);
    if (!raw || raw.length < 3) return hex;
    const rgb = raw.slice(0, 3).map((v) => parseInt(v, 16) / 255);
    const hi = Math.max(...rgb), lo = Math.min(...rgb);
    const light = (hi + lo) / 2;
    if (light > 0.985 || light < 0.025) return hex;
    const delta = hi - lo;
    const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * light - 1));
    const targetSat = saturation < 0.12
      ? (light > 0.84 ? 0.10 : light < 0.28 ? 0.22 : 0.14)
      : (light > 0.84 ? Math.min(saturation, 0.35) : light < 0.28 ? Math.min(saturation, 0.42) : Math.min(saturation, 0.68));
    const hue = palette.hue / 60;
    const chroma = (1 - Math.abs(2 * light - 1)) * targetSat;
    const x = chroma * (1 - Math.abs(hue % 2 - 1));
    const part = hue < 1 ? [chroma, x, 0] : hue < 2 ? [x, chroma, 0] : hue < 3 ? [0, chroma, x] : hue < 4 ? [0, x, chroma] : hue < 5 ? [x, 0, chroma] : [chroma, 0, x];
    const shift = light - chroma / 2;
    return `#${part.map((v) => toHex((v + shift) * 255)).join('')}${raw.length === 4 ? raw[3] : ''}`;
  };
  return input
    .replace(/#[0-9a-fA-F]{3,8}\b/g, recolor)
    .replace(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+%?))?\s*\)/gi, (_match, red, green, blue, alpha) => {
      const original = `#${[red, green, blue].map((v) => toHex(Number(v))).join('')}`;
      const next = recolor(original);
      if (!alpha) return next;
      const channels = [1, 3, 5].map((i) => parseInt(next.slice(i, i + 2), 16));
      return `rgba(${channels.join(', ')}, ${alpha})`;
    });
}})`;

const collectCss = `(${function collectCss(palette, source) {
  const recolor = eval(source);
  const entries = [];
  const walk = (rules, wrapper = '') => {
    for (const rule of rules) {
      if (rule.type === CSSRule.STYLE_RULE) {
        const changes = [];
        for (const name of rule.style) {
          const original = rule.style.getPropertyValue(name);
          const changed = recolor(original, palette);
          if (changed !== original) changes.push(`${name}: ${changed}${rule.style.getPropertyPriority(name) ? ' !important' : ''};`);
        }
        if (changes.length) entries.push(`${wrapper}${rule.selectorText} { ${changes.join(' ')} }${wrapper ? ' }' : ''}`);
      } else if (rule.cssRules) {
        const next = rule.type === CSSRule.MEDIA_RULE ? `@media ${rule.conditionText} { ` : wrapper;
        walk(rule.cssRules, next);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try { walk(sheet.cssRules); } catch { /* Cross-origin sheets are outside this site. */ }
  }
  return [...new Set(entries)].join('\n');
}})`;

await mkdir(output, { recursive: true });
const originalLogo = await readFile(path.join(output, '../client/public/logo.svg'), 'utf8');
for (const palette of palettes) {
  await writeFile(path.join(output, `${palette.id}-logo.svg`), eval(transformSource)(originalLogo, palette));
}
const browser = await chromium.launch({ headless: true });
try {
  for (const palette of palettes) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error('Page error:', error.message));
    page.on('requestfailed', (request) => console.error('Request failed:', request.url(), request.failure()?.errorText));
    let currentView = 'landing';
    await page.route('http://localhost:5001/api/**', async (route) => {
      const pathname = new URL(route.request().url()).pathname;
      if (pathname === '/api/auth/me' && ['login', 'register'].includes(currentView)) {
        await route.fulfill({ status: 401, contentType: 'application/json', body: '{"message":"Unauthenticated"}' });
        return;
      }
      const body = pathname === '/api/auth/me'
        ? { user: { _id: 'preview', name: 'Alex Morgan', email: 'alex@example.com', emailVerified: true, provider: 'local' } }
        : pathname === '/api/applications' ? { applications: mockApplications }
          : pathname === '/api/resumes' ? { resumes: [] }
          : pathname === '/api/cover-letters' ? { coverLetters: [] }
          : pathname === '/api/ai/access' ? { enabled: false } : {};
      await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' }, body: JSON.stringify(body) });
    });
    let mergedCss = '';
    for (const view of [
      { id: 'landing', path: '/', ready: '#hero-title' },
      { id: 'login', path: '/login', ready: '.auth-heading' },
      { id: 'workspace', path: '/app', ready: '.card' },
    ]) {
      currentView = view.id;
      console.log(`Rendering ${palette.name} ${view.id}`);
      await page.goto(`${origin}${view.path}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      try {
        await page.locator(view.ready).first().waitFor({ timeout: 15000 });
      } catch (error) {
        console.error('Page URL:', page.url());
        console.error('Page body:', (await page.locator('body').innerText()).slice(0, 800));
        throw error;
      }
      const css = await page.evaluate(({ palette, source, collector }) => eval(collector)(palette, source), { palette, source: transformSource, collector: collectCss });
      mergedCss += `${css}\n`;
      await page.addStyleTag({ content: css });
      const recoloredLogo = await readFile(path.join(output, `${palette.id}-logo.svg`), 'utf8');
      await page.evaluate((data) => {
        document.querySelectorAll('img[src="/logo.svg"]').forEach((img) => { img.src = `data:image/svg+xml,${encodeURIComponent(data)}`; });
      }, recoloredLogo);
      await page.screenshot({ path: path.join(output, `${palette.id}-${view.id}.png`), animations: 'disabled' });
    }
    for (const view of [
      { id: 'register', path: '/register', ready: '.auth-heading' },
      { id: 'legal', path: '/privacy', ready: '.legal-page' },
      { id: 'documents', path: '/app/documents', ready: '.documents-page' },
      { id: 'settings', path: '/app/settings', ready: '.settings-page' },
    ]) {
      currentView = view.id;
      await page.goto(`${origin}${view.path}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.locator(view.ready).first().waitFor({ timeout: 15000 });
      mergedCss += `${await page.evaluate(({ palette, source, collector }) => eval(collector)(palette, source), { palette, source: transformSource, collector: collectCss })}\n`;
    }
    await writeFile(path.join(output, `${palette.id}.css`), [...new Set(mergedCss.split('\n'))].join('\n'));
    await context.close();
  }
} finally {
  await browser.close();
}

const cards = palettes.map((palette, index) => `
  <section class="palette" id="${palette.id}">
    <header><span class="number">0${index + 1}</span><div><h2>${palette.name}</h2><p>Primary <code>${palette.main}</code> · Hover <code>${palette.hover}</code></p></div><span class="swatches"><i style="background:${palette.dark}"></i><i style="background:${palette.main}"></i><i style="background:${palette.soft}"></i><i style="background:${palette.wash}"></i></span></header>
    <div class="shots"><figure><img src="${palette.id}-landing.png" alt="${palette.name} landing page color mockup"><figcaption>Landing</figcaption></figure><figure><img src="${palette.id}-login.png" alt="${palette.name} sign-in page color mockup"><figcaption>Sign in</figcaption></figure><figure><img src="${palette.id}-workspace.png" alt="${palette.name} workspace color mockup"><figcaption>Workspace</figcaption></figure></div>
  </section>`).join('');
await writeFile(path.join(output, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>JobTracker · Color palette mockups</title><style>
*{box-sizing:border-box}body{margin:0;background:#f5f6f7;color:#202830;font:15px/1.5 system-ui,sans-serif}main{max-width:1600px;margin:auto;padding:32px 24px 72px}h1{font-size:clamp(1.8rem,3vw,2.8rem);margin:0 0 6px}p{margin:0}nav{display:flex;gap:8px;flex-wrap:wrap;margin:24px 0 32px}nav a{padding:8px 12px;border:1px solid #ccd3d9;background:white;color:inherit;text-decoration:none}.palette{margin:0 0 28px;background:white;border:1px solid #d8dde1}.palette header{display:flex;align-items:center;gap:16px;padding:20px 24px;border-bottom:1px solid #e1e5e8}.number{font-size:1.6rem;font-weight:700;color:#6c7780}.palette h2{margin:0;font-size:1.35rem}.palette p{font-size:.85rem;color:#68747a}.swatches{display:flex;gap:4px;margin-left:auto}.swatches i{display:block;width:30px;height:30px;border:1px solid #d7dce0}.shots{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding:16px}.shots figure{margin:0;min-width:0}.shots img{display:block;width:100%;border:1px solid #d9dfe4}.shots figcaption{margin-top:5px;color:#68747a;font-size:.8rem}@media(max-width:800px){.shots{grid-template-columns:1fr}.palette header{flex-wrap:wrap}.swatches{margin-left:0}}
</style><main><h1>JobTracker color palettes</h1><p>Five color-only previews of the current landing, sign-in, and workspace screens. Layout, content, and spacing are identical.</p><nav>${palettes.map((p) => `<a href="#${p.id}">${p.name}</a>`).join('')}</nav>${cards}</main></html>`);
console.log(`Created 5 palette comparisons in ${output}`);
