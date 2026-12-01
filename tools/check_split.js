// Compare une page ORIGINALE et sa version DECOUPEE : memes erreurs, memes globales (fonctions/var/let/const/class), meme texte affiche.
const {chromium}=require('/opt/npm-tools/node_modules/playwright'); const http=require('http'),fs=require('fs'),path=require('path');
const acorn=require('/home/claude/jstools/node_modules/acorn');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.ico':'image/x-icon','.txt':'text/plain','.xml':'text/xml'};
const serve=(dir)=>new Promise(r=>{const s=http.createServer((q,res)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(dir,p);if(fs.existsSync(f)&&fs.statSync(f).isFile()){res.writeHead(200,{'content-type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res)}else{res.writeHead(404);res.end('')}}).listen(0,()=>r(s))});
function names(dir,page){const html=fs.readFileSync(path.join(dir,page),'utf8');const out=new Set();
  const items=[...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)].map(m=>{const sm=m[1].match(/\bsrc\s*=\s*"([^":]+\.js)"/i);if(sm&&!/type\s*=\s*"?module/i.test(m[1])&&fs.existsSync(path.join(dir,sm[1])))return [m[0],' ',fs.readFileSync(path.join(dir,sm[1]),'utf8')];return m}); 
  for(const m of items){ if((/src=/i.test(m[1])&&m[1]!==' ')||!m[2].trim())continue; const t=(m[1].match(/type\s*=\s*["']?([^"'\s>]+)/i)||[,''])[1]; if(t&&!/javascript$/.test(t))continue; if(t==='module')continue;
    let ast;try{ast=acorn.parse(m[2],{ecmaVersion:'latest',sourceType:'script',allowHashBang:true})}catch(e){continue}
    const pat=(p)=>{if(!p)return;if(p.type==='Identifier')out.add(p.name);else if(p.type==='ObjectPattern')p.properties.forEach(q=>pat(q.value||q.argument));else if(p.type==='ArrayPattern')p.elements.forEach(pat);else if(p.type==='AssignmentPattern')pat(p.left);else if(p.type==='RestElement')pat(p.argument)};
    for(const n of ast.body){if(n.type==='FunctionDeclaration'||n.type==='ClassDeclaration')out.add(n.id.name);else if(n.type==='VariableDeclaration')n.declarations.forEach(d=>pat(d.id))}}
  return [...out]}
async function snap(browser,dir,page,nm){const s=await serve(dir);const port=s.address().port;const ctx=await browser.newContext({viewport:{width:1000,height:800},serviceWorkers:'block'});
  const errs=[];const p=await ctx.newPage();
  await ctx.route(/^(?!http:\/\/127\.0\.0\.1)/,r=>r.abort());
  const STUB="(function(){const f=function(){};const px=new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>0:(k==='then'?undefined:(k==='apps'?[]:px)),apply:()=>px,construct:()=>px});window.firebase=px;})();";
  await ctx.route(/gstatic\.com\/firebasejs\/.*compat.*\.js/,r=>r.fulfill({status:200,contentType:'text/javascript',body:STUB}));
  p.on('pageerror',e=>errs.push('PAGEERROR '+e.message.slice(0,160)));
  await p.goto('http://127.0.0.1:'+port+'/'+page,{waitUntil:'load'}).catch(e=>errs.push('GOTO '+e.message.slice(0,80)));
  await p.waitForTimeout(1800);
  await p.addStyleTag({content:'*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}'}).catch(()=>{});await p.waitForTimeout(250);
  const r=await p.evaluate((nm)=>{const t={};for(const n of nm){try{t[n]=(0,eval)('typeof '+n)}catch(e){t[n]='ERR'}}return {types:t,text:(document.body?document.body.innerText:'').replace(/\s+/g,' ').replace(/127\.0\.0\.1:\d+/g,'H').slice(0,3000),keys:Object.keys(window).filter(k=>!/^(on|webkit)/.test(k)).sort().join(','),nodes:document.querySelectorAll('*:not(script):not(style):not(link)').length,css:[...document.querySelectorAll('*:not(script):not(style):not(link):not(head):not(meta):not(title)')].slice(0,400).map(e=>{const k=getComputedStyle(e);return e.tagName+(e.id&&!/gradient|clip|mask|filter|pattern/i.test(e.tagName)?'#'+e.id:'')+'|'+k.display+'|'+k.visibility+'|'+k.color+'|'+k.backgroundColor+'|'+k.fontSize+'|'+k.position+'|'+parseFloat(k.opacity).toFixed(1)+'|'+k.borderRadius+'|'+k.backgroundImage.replace(/127\.0\.0\.1:\d+/g,'H').slice(0,60)}).join('\n')}},nm);
  await ctx.close();s.close();return {errs,...r}}
(async()=>{const [od,sd,page='index.html']=process.argv.slice(2);const nm=names(od,page);const b=await chromium.launch();
  const A=await snap(b,od,page,nm),B=await snap(b,sd,page,nm);await b.close();
  const diffs=[];
  if(JSON.stringify(A.errs)!==JSON.stringify(B.errs))diffs.push('erreurs: '+JSON.stringify(A.errs).slice(0,150)+' VS '+JSON.stringify(B.errs).slice(0,150));
  for(const n of nm)if(A.types[n]!==B.types[n])diffs.push('global '+n+': '+A.types[n]+' → '+B.types[n]);
  const ka=A.keys.split(','),kb=B.keys.split(',');const miss=ka.filter(k=>!kb.includes(k));if(miss.length)diffs.push('window perd: '+miss.slice(0,6));
  if(A.css!==B.css){const x=A.css.split('\n'),y=B.css.split('\n');let n=0,first='';for(let i=0;i<Math.max(x.length,y.length);i++)if(x[i]!==y[i]){n++;if(!first)first=(x[i]||'-')+'  =>  '+(y[i]||'-')}diffs.push('STYLES differents sur '+n+' elements, ex: '+first.slice(0,200))}
  if(!process.env.NOTEXT&&A.text!==B.text){let i=0;while(i<A.text.length&&A.text[i]===B.text[i])i++;diffs.push('texte affiche different a la position '+i+': «'+A.text.slice(Math.max(0,i-20),i+30)+'» vs «'+B.text.slice(Math.max(0,i-20),i+30)+'»')}
  if(A.nodes!==B.nodes)diffs.push('noeuds DOM '+A.nodes+' vs '+B.nodes);
  console.log((diffs.length?'ECART ':'IDENTIQUE ')+page+' | '+nm.length+' noms globaux testés | erreurs orig='+A.errs.length+' | '+(diffs.join(' ; ')||'ok'));process.exit(diffs.length?1:0)})();
