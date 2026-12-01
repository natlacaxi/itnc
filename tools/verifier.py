#!/usr/bin/env python3
"""verifier.py — controle et AFFICHE tous les elements d'un depot Talco (public ou secret).
Usage :  python3 tools/verifier.py <dossier> <public|secret> [--controle]
  --controle : mode « avant publication » (refuse si erreur). Sans option : affiche tout (arborescence, langages, fichiers).
Ce que verifie le script : dossiers attendus presents, fichiers locaux cites par les pages (script/link/img) existants,
JSON valides, AUCUN fichier prive (regles Firebase, guide, donnees), sites secrets jamais dans le depot public (et inversement)."""
import collections, json, os, re, sys

root = sys.argv[1] if len(sys.argv) > 1 else '.'
kind = sys.argv[2] if len(sys.argv) > 2 else 'public'
errors, warns = [], []
SKIP_DIRS = {'.git', '.github', '__MACOSX'}
LANG = {'.html': 'HTML', '.js': 'JavaScript', '.css': 'CSS', '.py': 'Python', '.c': 'C', '.kt': 'Kotlin', '.yml': 'YAML', '.json': 'JSON',
        '.md': 'Markdown', '.svg': 'SVG', '.xml': 'XML', '.webmanifest': 'JSON', '.txt': 'Texte', '.png': 'Image', '.ico': 'Image', '.jpg': 'Image'}
files = []
for dp, dn, fs in os.walk(root):
    dn[:] = sorted(d for d in dn if d not in SKIP_DIRS)
    for f in sorted(fs):
        p = os.path.join(dp, f); files.append((os.path.relpath(p, root).replace(os.sep, '/'), os.path.getsize(p)))
rels = {r for r, _ in files}

attendu = {}
try: attendu = json.load(open(os.path.join(root, 'tools', 'attendu.json'), encoding='utf8'))
except Exception: pass
for d in attendu.get('dossiers', []):
    if not any(r.startswith(d + '/') for r in rels): errors.append('dossier attendu absent : ' + d)
for f in attendu.get('fichiers', []):
    if f not in rels: errors.append('fichier attendu absent : ' + f)

PRIVATE = re.compile(r'(rules.*\.json$|\.rules$|GUIDE_A_Z|(^|/)itn-\d|firestore\.rules|database\.rules\.json|donnees_a_importer|adminKeys)', re.I)
for r, _ in files:
    if PRIVATE.search(r): errors.append('fichier PRIVE interdit : ' + r)
has_garde = [r for r in rels if r.endswith('talco-garde.js')]
if kind == 'public' and has_garde: errors.append('des sites SECRETS (talco-garde.js) sont dans le depot public : ' + ', '.join(has_garde[:3]))
if kind == 'secret':
    if any(r.endswith('service.json') for r in rels): errors.append('des LOGINS PUBLICS (service.json) sont dans le depot secret')
    if not has_garde: errors.append('aucun talco-garde.js : ce zip n\'est pas celui du depot secret')

SKIPREF = re.compile(r'^(https?:|//|data:|#|mailto:|tel:|javascript:|blob:|\{|\$\{|about:)', re.I)
for r, _ in files:
    p = os.path.join(root, r)
    if r.endswith(('.json', '.webmanifest')):
        try: json.load(open(p, encoding='utf8'))
        except Exception as e: errors.append('JSON invalide : %s (%s)' % (r, str(e)[:60]))
    if r.endswith('.html'):
        t = open(p, encoding='utf8', errors='ignore').read(); base = os.path.dirname(r)
        for m in re.finditer(r'<(?:script|link|img|source)\b[^>]*?(?:src|href)\s*=\s*"([^"]+)"', t, re.I):
            u = m.group(1).split('#')[0].split('?')[0].strip()
            if not u or SKIPREF.match(u) or u.startswith('/'): continue
            if '${' in u: continue
            tgt = os.path.normpath(os.path.join(base, u)).replace(os.sep, '/')
            if tgt not in rels and not any(x.startswith(tgt + '/') for x in rels): errors.append('%s cite un fichier absent : %s' % (r, u))

# ------------------------------------------------------------------ affichage
by_lang = collections.Counter(); size_lang = collections.Counter()
for r, s in files:
    l = LANG.get(os.path.splitext(r)[1].lower(), 'Autre'); by_lang[l] += 1; size_lang[l] += s
tops = collections.OrderedDict()
for r, s in files:
    top = r.split('/')[0] if '/' in r else '(racine)'; tops.setdefault(top, [0, 0]); tops[top][0] += 1; tops[top][1] += s
print('=== %s : %d fichiers, %.1f Mo ===' % (kind.upper(), len(files), sum(s for _, s in files) / 1048576))
print('\n-- Par langage --')
for l, n in by_lang.most_common(): print('  %-11s %5d fichiers  %7.1f Ko' % (l, n, size_lang[l] / 1024))
print('\n-- Par dossier --')
for d, (n, s) in tops.items(): print('  %-24s %5d fichiers  %8.1f Ko' % (d + '/', n, s / 1024))
if '--liste' in sys.argv or '--controle' not in sys.argv:
    print('\n-- Tous les fichiers --')
    for r, s in files: print('  %8d  %s' % (s, r))
summary = os.environ.get('GITHUB_STEP_SUMMARY')
if summary and '--controle' not in sys.argv:
    with open(summary, 'a', encoding='utf8') as f:
        f.write('## Contenu du dépôt (%s) : %d fichiers\n\n| Langage | Fichiers | Ko |\n|---|---:|---:|\n' % (kind, len(files)))
        for l, n in by_lang.most_common(): f.write('| %s | %d | %.1f |\n' % (l, n, size_lang[l] / 1024))
        f.write('\n<details><summary>Tous les fichiers (%d)</summary>\n\n```\n' % len(files))
        for r, s in files: f.write('%8d  %s\n' % (s, r))
        f.write('```\n</details>\n')
if errors:
    print('\n!! %d ERREUR(S) :' % len(errors))
    for e in errors[:60]: print('  -', e)
    sys.exit(1)
print('\nOK : aucun problème détecté.')
