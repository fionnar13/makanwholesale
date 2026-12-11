#!/usr/bin/env python3
"""Extract representative Tailwind class strings per app view component.
Outputs a markdown-ish summary used to build docs/UI_SECTIONS.md.
"""
import re, glob, os, json

ROOT = '/home/z/my-project/src/components/app'
OUT = '/home/z/my-project/scripts/ui-classes.json'

# patterns that mark "structural" classes worth reporting
STRUCTURAL = re.compile(r'^(bg-|border|rounded|grid|flex|sticky|fixed|w-|h-|p[xytbldr]?-|m[xytbldr]?-|gap-|space-|max-w|shadow|overflow|top-|inset|divide|text-(xs|sm|base|lg|xl|2xl|3xl)|font-)')

def extract(file):
    src = open(file, encoding='utf-8').read()
    # className="..." (single or double quoted) and className={`...`} template literals
    pats = re.findall(r'className=\{?["\'`]([^"\'`\n]{8,500})["\'`]\}?', src)
    # split template expressions: keep literal parts of `... ${...} ...`
    cleaned = []
    for p in pats:
        for chunk in re.split(r'\$\{[^}]*\}', p):
            chunk = chunk.strip()
            if chunk:
                cleaned.append(chunk)
    # dedupe preserving order
    seen, uniq = set(), []
    for c in cleaned:
        c = ' '.join(c.split())
        if c not in seen:
            seen.add(c)
            uniq.append(c)
    structural = [c for c in uniq if STRUCTURAL.match(c.split()[0] if c.split() else '')]
    return {
        'file': os.path.basename(file),
        'lines': src.count('\n') + 1,
        'n_class_attrs': len(pats),
        'structural': structural[:14],
        'first': uniq[:4],
    }

result = [extract(f) for f in sorted(glob.glob(ROOT + '/*.tsx'))]
json.dump(result, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

for r in result:
    print(f"\n## {r['file']} ({r['lines']}L, {r['n_class_attrs']} class attrs)")
    for c in r['structural'][:10]:
        print('  -', c)
