// Copies the website, and nothing else, to dist/ for hosting: npm run build
import { cpSync, rmSync } from 'node:fs';
const at = p => new URL('../' + p, import.meta.url);
rmSync(at('dist'), { recursive: true, force: true });
for (const p of ['index.html', '404.html', 'assets', 'css', 'js']) cpSync(at(p), at('dist/' + p), { recursive: true });
