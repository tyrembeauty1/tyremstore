// npm run build:prototype  ->  dist-prototype/prototype.html (one file: scripts, styles and logos inlined)
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
execSync('npx vite build --config vite.prototype.config.js', { stdio: 'inherit', env: { ...process.env, VITE_PREVIEW: 'true', VITE_PREVIEW_STOCK: 'sample', VITE_PREVIEW_ROUTER: 'memory' } });
const dir = 'dist-prototype', assets = readdirSync(`${dir}/assets`);
const js = readFileSync(`${dir}/assets/${assets.find((f) => f.endsWith('.js'))}`, 'utf8');
const css = readFileSync(`${dir}/assets/${assets.find((f) => f.endsWith('.css'))}`, 'utf8');
const uri = (f) => `data:image/png;base64,${readFileSync(`public/${f}`).toString('base64')}`;
let inlined = js;
for (const f of ['logo-black-wordmark.png', 'logo-white-wordmark.png', 'logo-black-full.png']) inlined = inlined.split(`/${f}`).join(uri(f));
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tyrem Beauty storefront prototype</title>
<meta name="claude:search" content="A clickable prototype of an online lip care and beauty store. You browse products by category, pick a lip gloss or lipliner shade, switch its photo gallery, add to a bag, and walk through checkout with Lagos or outside-Lagos delivery, pickup or your own dispatch rider. Soft pink and white boutique look. Also called a store demo or e-commerce mockup.">
<meta name="theme-color" content="#FCC7CD">
<link rel="icon" href="${uri('favicon-32.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<script type="module">${inlined.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>`;
writeFileSync(`${dir}/prototype.html`, html);
console.log(`prototype.html ${(html.length / 1024).toFixed(0)} KB`);
