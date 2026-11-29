// Turn the single-file build into a page fragment (the host supplies <html>/<head>/<body>).
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync('dist-artifact/index.html', 'utf8');
const styles = [...html.matchAll(/<style[^>]*>[\s\S]*?<\/style>/g)].map((m) => m[0]).join('\n');
const scripts = [...html.matchAll(/<script[^>]*>[\s\S]*?<\/script>/g)].map((m) => m[0]).join('\n');
const out = `<title>Fuel Log</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="theme-color" content="#1757ac">
${styles}
<div id="root"></div>
${scripts}
`;
writeFileSync('dist-artifact/fuel-log.html', out);
console.log('wrote dist-artifact/fuel-log.html', (out.length / 1024).toFixed(0), 'KB');
