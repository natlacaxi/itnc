/* split_inline.js — decoupe le CSS et le JS « inline » d'une page HTML en petits fichiers (css/…, js/…).
   Usage : node split_inline.js <dossier> [--js 4000] [--css 3000]   (acorn + postcss requis)
   - <style> -> plusieurs <link rel="stylesheet"> dans le MEME ordre (cascade identique) ; les url() relatifs sont recalcules.
   - <script> classique -> plusieurs <script src> dans le MEME ordre ; coupe uniquement entre deux instructions de premier niveau.
     Les fonctions appelees au chargement avant leur definition sont regroupees dans le premier fichier (hoisting conserve),
     les « var » sont predeclares. Les scripts sensibles (id, document.currentScript, document.write…) restent inline.
   - <script type=module> -> un seul fichier (les modules ne se coupent pas sans changer leur portee).
   - JSON-LD / autres types : inchanges. */
const fs = require('fs'), path = require('path');
const NM = process.env.NODE_PATH_TOOLS || '/home/claude/jstools/node_modules';
const acorn = require(NM + '/acorn'), postcss = require(NM + '/postcss');
const args = process.argv.slice(2); const root = args[0];
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? +args[i + 1] : d; };
const JS_MAX = opt('--js', 4000), CSS_MAX = opt('--css', 3000);
const stats = { pages: 0, js: 0, css: 0, kept: [] };
const pad = (n) => String(n).padStart(2, '0');

function splitCss(text, fileRel, outRel) {
  const rootN = postcss.parse(text); const chunks = []; let cur = '';
  const fix = (s) => s.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, u) => /^(data:|https?:|\/|#|blob:)/i.test(u.trim()) ? m : 'url(' + q + '../' + u.trim() + q + ')');
  for (const n of rootN.nodes) {
    const s = n.source.start.offset, e = n.source.end.offset;
    let piece = text.slice(s, e);
    if (n.type === 'atrule' && /^import$/i.test(n.name)) piece = fix(piece).replace(/@import\s+(['"])(?!https?:|\/|data:)/i, (m, q) => m.replace(q, q + '../'));
    else piece = fix(piece);
    if (cur && (cur.length + piece.length) > CSS_MAX) { chunks.push(cur); cur = ''; }
    cur += piece + '\n';
  }
  if (cur.trim()) chunks.push(cur);
  return chunks;
}
function identsIn(node, skipFn) {  // identifiants references « tout de suite » (hors corps de fonctions)
  const out = new Set();
  (function walk(n, inFn) {
    if (!n || typeof n.type !== 'string') return;
    const isFn = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
    if (isFn && skipFn) { // les parametres par defaut s'executent a l'appel : on ignore tout le corps
      return;
    }
    if (n.type === 'Identifier') out.add(n.name);
    for (const k of Object.keys(n)) { const v = n[k]; if (k === 'type' || k === 'start' || k === 'end') continue;
      if (Array.isArray(v)) v.forEach((x) => walk(x, inFn)); else if (v && typeof v.type === 'string') walk(v, inFn); }
  })(node, false);
  return out;
}
function allIdents(node) { return identsIn(node, false); }
function splitJs(code) {
  let ast; try { ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true }); } catch (e) { return null; }
  const body = ast.body; if (body.length < 2) return null;
  let strict = ''; if (body[0].type === 'ExpressionStatement' && body[0].directive === 'use strict') strict = '"use strict";\n';
  // 1. declarations de premier niveau
  const funcs = new Map(); const vars = new Set();
  body.forEach((n, i) => {
    if (n.type === 'FunctionDeclaration') funcs.set(n.id.name, i);
    if (n.type === 'VariableDeclaration' && n.kind === 'var') (function collect(d) { for (const x of d.declarations) (function pat(p) { if (p.type === 'Identifier') vars.add(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach((q) => pat(q.value || q.argument)); else if (p.type === 'ArrayPattern') p.elements.forEach((q) => q && pat(q)); else if (p.type === 'AssignmentPattern') pat(p.left); else if (p.type === 'RestElement') pat(p.argument); })(x.id); })(n);
  });
  // 2. segmentation en paquets de ~JS_MAX octets (a des frontieres d'instructions)
  const seg = []; let cur = []; let size = 0; let prevEnd = 0;
  body.forEach((n, i) => { const len = n.end - prevEnd; if (cur.length && size + len > JS_MAX) { seg.push(cur); cur = []; size = 0; } cur.push(i); size += len; prevEnd = n.end; });
  if (cur.length) seg.push(cur);
  if (seg.length < 2) return null;
  const segOf = new Map(); seg.forEach((s, k) => s.forEach((i) => segOf.set(i, k)));
  // 3. fonctions necessaires AVANT leur definition (appel au chargement) + fermeture transitive
  const need = new Set();
  const consider = (idents, atSeg) => { for (const id of idents) if (funcs.has(id) && segOf.get(funcs.get(id)) > atSeg) need.add(id); };
  body.forEach((n, i) => { if (n.type === 'FunctionDeclaration') return; consider(identsIn(n, true), segOf.get(i)); });
  // fonctions declarees dans un paquet ulterieur qui sont referencees (meme dans un corps) par du code immediat deja pris en compte
  let changed = true; while (changed) { changed = false; for (const f of [...need]) { const idents = allIdents(body[funcs.get(f)]); for (const id of idents) if (funcs.has(id) && !need.has(id)) { need.add(id); changed = true; } } }
  // 4. construction
  const text = (i) => { const n = body[i]; const s = i === 0 ? 0 : body[i - 1].end; return code.slice(s, n.end); };
  const hoisted = [...need].sort((a, b) => funcs.get(a) - funcs.get(b));
  const hoistedIdx = new Set(hoisted.map((f) => funcs.get(f)));
  const files = seg.map(() => []);
  files.forEach((f) => f.push(strict));
  if (hoisted.length) hoisted.forEach((f) => files[0].push(code.slice(body[funcs.get(f)].start, body[funcs.get(f)].end) + '\n'));
  const laterVars = [...vars]; if (laterVars.length > 0 && seg.length > 1) files[0].push('var ' + laterVars.join(', ') + ';\n');
  seg.forEach((s, k) => s.forEach((i) => { if (hoistedIdx.has(i)) { /* deja en tete : garder le texte (commentaires) sans la fonction */ const n = body[i]; const s0 = i === 0 ? 0 : body[i - 1].end; const pre = code.slice(s0, n.start); if (pre.trim()) files[k].push(pre + '\n'); } else files[k].push(text(i)); }));
  const out = files.map((f) => f.join('')).map((t) => t.replace(/^\s*\n/, '')); // supprime les fichiers vides eventuels
  return out.filter((t) => t.trim());
}
const SENSITIVE = /document\.currentScript|document\.scripts|getElementsByTagName\(\s*['"]script|document\.write|import\.meta/;
function processHtml(file) {
  const dir = path.dirname(file), base = path.basename(file, '.html');
  let html = fs.readFileSync(file, 'utf8'); let nj = 0, nc = 0; let changedFlag = false;
  const idRefs = new Set([...html.matchAll(/getElementById\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]));
  const wj = (code, mod) => { const rel = 'js/' + base + '-' + pad(++nj) + '.js'; fs.mkdirSync(path.join(dir, 'js'), { recursive: true }); fs.writeFileSync(path.join(dir, rel), code.endsWith('\n') ? code : code + '\n'); stats.js++; return rel; };
  html = html.replace(/<style([^>]*)>([\s\S]*?)<\/style>/gi, (m, attrs, css) => {
    if (/<svg/i.test(html.slice(Math.max(0, html.indexOf(m) - 400), html.indexOf(m))) && !/<\/svg>/i.test(html.slice(Math.max(0, html.indexOf(m) - 400), html.indexOf(m)))) return m;
    if (!css.trim()) return m;
    let chunks; try { chunks = splitCss(css, file, ''); } catch (e) { stats.kept.push(file + ' <style> (analyse impossible)'); return m; }
    fs.mkdirSync(path.join(dir, 'css'), { recursive: true });
    const media = (attrs.match(/media\s*=\s*("[^"]*"|'[^']*')/i) || [''])[0];
    changedFlag = true;
    return chunks.map((c) => { const rel = 'css/' + base + '-' + pad(++nc) + '.css'; fs.writeFileSync(path.join(dir, rel), c); stats.css++; return '<link rel="stylesheet" href="' + rel + '"' + (media ? ' ' + media : '') + '>'; }).join('\n');
  });
  html = html.replace(/<script([^>]*)>([\s\S]*?)<\/script>/gi, (m, attrs, code) => {
    if (/\bsrc\s*=/i.test(attrs) || !code.trim()) return m;
    const type = (attrs.match(/type\s*=\s*["']?([^"'\s>]+)/i) || [, ''])[1].toLowerCase();
    const isModule = type === 'module';
    if (type && !isModule && !/^(text|application)\/javascript$/.test(type)) return m;   // JSON-LD, donnees…
    const idm = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    if ((idm && idRefs.has(idm[1])) || SENSITIVE.test(code) || /\b(nonce|integrity|data-[\w-]+)\s*=/i.test(attrs)) { stats.kept.push(path.relative(root, file) + ' <script' + (attrs.trim() ? ' ' + attrs.trim().slice(0, 40) : '') + '> reste inline'); return m; }
    changedFlag = true;
    const keep = attrs.replace(/\s*\bid\s*=\s*("[^"]*"|'[^']*')/i, '').replace(/\s*\btype\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i, '').replace(/\s*\b(defer|async)\b/gi, '').trim();
    const extra = keep ? ' ' + keep : '';
    if (isModule) {
      let src = code;
      try { // imports relatifs : le fichier est maintenant dans js/ -> prefixe ../
        const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true }); const pos = [];
        (function walk(n) { if (!n || typeof n.type !== 'string') return;
          if ((/^(ImportDeclaration|ExportNamedDeclaration|ExportAllDeclaration|ImportExpression)$/.test(n.type)) && n.source && n.source.type === 'Literal' && typeof n.source.value === 'string' && /^\.{1,2}\//.test(n.source.value)) pos.push(n.source.start + 1);
          for (const k of Object.keys(n)) { const v = n[k]; if (k === 'type') continue; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); } })(ast);
        pos.sort((x, y) => y - x).forEach((p) => { src = src.slice(0, p) + '../' + src.slice(p); });
      } catch (e) { stats.kept.push(path.relative(root, file) + ' <script module> reste inline (analyse impossible)'); return m; }
      const rel = wj(src, true); return '<script type="module" src="' + rel + '"' + extra + '></script>';
    }
    const parts = splitJs(code);
    if (!parts) { const rel = wj(code, false); return '<script src="' + rel + '"' + extra + '></script>'; }
    return parts.map((p) => '<script src="' + wj(p, false) + '"' + extra + '></script>').join('\n');
  });
  if (changedFlag) { fs.writeFileSync(file, html); stats.pages++; }
}

/* ---- fichiers JS/CSS externes (classiques) references par une balise : decoupes aussi, si leur nom n'est cite QUE dans la balise et dans sw.js */
const q = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function allText(dir) { const out = {}; (function w(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const st = fs.statSync(p); if (st.isDirectory()) { if (!['node_modules', '.git'].includes(f)) w(p); } else if (/\.(html|js|css|json|webmanifest|py|yml)$/.test(f)) out[p] = fs.readFileSync(p, 'utf8'); } })(dir); return out; }
function processExternal(htmlFile) {
  let html = fs.readFileSync(htmlFile, 'utf8'); const dir = path.dirname(htmlFile); let changed = false;
  const tagRe = /<script([^>]*?)\bsrc\s*=\s*"([^":]+?\.js)"([^>]*)><\/script>|<link([^>]*?)\bhref\s*=\s*"([^":]+?\.css)"([^>]*)>/gi;
  html = html.replace(tagRe, (m, a1, jsrc, a2, b1, csrc, b2) => {
    const isJs = !!jsrc; const rel = isJs ? jsrc : csrc; const attrs = isJs ? (a1 + ' ' + a2) : (b1 + ' ' + b2);
    if (isJs && /\b(type\s*=\s*"?module|async|integrity|nomodule)/i.test(attrs)) return m;
    if (!isJs && !/rel\s*=\s*"?stylesheet/i.test(attrs)) return m;
    if (/^(https?:|\/\/|\/)/.test(rel)) return m;
    const fp = path.join(dir, rel); if (!fs.existsSync(fp)) return m;
    const text = fs.readFileSync(fp, 'utf8'); if (text.length < (isJs ? JS_MAX : CSS_MAX) * 1.6) return m;
    const base = path.basename(rel).replace(/\.(js|css)$/, ''); const rdir = path.dirname(rel) === '.' ? '' : path.dirname(rel) + '/';
    // references ailleurs ?
    const T = allText(root); const re = new RegExp('[\'"`](?:[^\'"`\\n]*/)?' + q(path.basename(rel)) + '[\'"`]');
    for (const [p, t] of Object.entries(T)) { if (p === fp) continue; if (!re.test(t)) continue; if (path.basename(p) === 'sw.js' || p === htmlFile) continue; stats.kept.push(path.relative(root, fp) + ' reste entier (cité dans ' + path.relative(root, p) + ')'); return m; }
    if (isJs && SENSITIVE.test(text)) { stats.kept.push(path.relative(root, fp) + ' reste entier (document.currentScript…)'); return m; }
    let chunks;
    if (isJs) { chunks = splitJs(text); if (!chunks) return m; } else { try { chunks = splitCss(text, fp, ''); } catch (e) { return m; } if (path.dirname(rel) !== '.') { /* css deja dans un sous-dossier : les url() restent relatifs a ce dossier + ../ */ } }
    if (chunks.length < 2) return m;
    const sub = isJs ? 'js' : 'css'; fs.mkdirSync(path.join(dir, rdir + sub), { recursive: true });
    const names = chunks.map((c, i) => { const r = rdir + sub + '/' + base + '-' + pad(i + 1) + '.' + sub; fs.writeFileSync(path.join(dir, r), c.endsWith('\n') ? c : c + '\n'); isJs ? stats.js++ : stats.css++; return r; });
    // sw.js : la liste de pre-cache recoit les morceaux
    for (const [p, t] of Object.entries(T)) { if (path.basename(p) !== 'sw.js') continue; const swDir = path.dirname(p);
      const r2 = new RegExp('([\'"`])([^\'"`\\n]*/)?' + q(path.basename(rel)) + '\\1', 'g');
      const nt = t.replace(r2, (mm, qt, pre) => names.map((n) => qt + (pre || '') + path.relative(swDir, path.join(dir, n)).replace(/\\/g, '/') + qt).join(', '));
      if (nt !== t) fs.writeFileSync(p, nt); }
    fs.unlinkSync(fp); changed = true;
    const extra = (isJs ? a1 + ' ' + a2 : '').replace(/\s+/g, ' ').trim(); const media = !isJs ? (attrs.match(/media\s*=\s*"[^"]*"/i) || [''])[0] : '';
    return names.map((n) => isJs ? '<script src="' + n + '"' + (extra ? ' ' + extra : '') + '></script>' : '<link rel="stylesheet" href="' + n + '"' + (media ? ' ' + media : '') + '>').join('\n');
  });
  if (changed) { fs.writeFileSync(htmlFile, html); stats.pages++; }
}
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (!fs.existsSync(p)) continue; const st = fs.statSync(p);
  if (st.isDirectory()) { if (!['css', 'js', 'node_modules', '.git'].includes(f)) walk(p); } else if (f.endsWith('.html') && !/^google|readability/.test(f)) { processHtml(p); processExternal(p); } } })(root);
console.log(JSON.stringify(stats));
