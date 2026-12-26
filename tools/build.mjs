import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { APPS, QUESTIONS, DEPLOY } from '../js/data.js';
const at = p => new URL('../' + p, import.meta.url);
rmSync(at('dist'), { recursive: true, force: true });
for (const p of ['index.html', '404.html', 'assets', 'css', 'js']) cpSync(at(p), at('dist/' + p), { recursive: true });
const select = qs => qs.map(({id,type,options,req}) => ({id,type,req:!!req,options: ['choice','multi'].includes(type)?options.map(o=>o[0]):options}));
const schema={apps:APPS.map(a=>a[0]),environments:Object.fromEntries(Object.keys(QUESTIONS).map(e=>[e,{configuration:select(QUESTIONS[e]),deployment:select(DEPLOY[e])}]))};
writeFileSync(at('dist/_worker.js'), 'const SCHEMA = '+JSON.stringify(schema)+';\n'+readFileSync(at('server/worker.js'),'utf8'));
writeFileSync(at('dist/_routes.json'),JSON.stringify({version:1,include:['/api/*'],exclude:[]}));
writeFileSync(at('dist/release.json'),JSON.stringify({commit:process.env.GITHUB_SHA||'local'}));
// A new release uses a new module path, so cached imports cannot mix releases.
const revision=process.env.GITHUB_SHA||'local';
if(!/^(?:[a-f0-9]{40}|local)$/.test(revision)) throw Error('Invalid release SHA');
const modulePath='releases/'+revision+'/js';
cpSync(at('js'),at('dist/'+modulePath),{recursive:true});
writeFileSync(at('dist/index.html'),readFileSync(at('index.html'),'utf8').replaceAll('./js/vendor/','./'+modulePath+'/vendor/').replace('src="js/app.js"','src="'+modulePath+'/app.js"').replace(/href="css\/([^"]+)"/g,'href="css/$1?v='+revision+'"'));
writeFileSync(at('dist/_headers'),'/*\n  Cache-Control: no-cache\n  X-Content-Type-Options: nosniff\n');
