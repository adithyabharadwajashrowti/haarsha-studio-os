import re, glob, os
files=[f for f in glob.glob('*.js') if not f.startswith('vendor')]
html=' '.join(open(f).read() for f in glob.glob('*.html'))
src={f:open(f).read() for f in files}
allsrc='\n'.join(src.values())+html
rows=[]
# action handlers HA.A.x, forms HA.F.x, views HA.V.x and other HA.x helpers
for f,s in src.items():
    for m in re.finditer(r'\bHA\.(A|F|V)\.([A-Za-z_$][\w$]*)\s*=', s):
        ns,name=m.group(1),m.group(2)
        line=s[:m.start()].count('\n')+1
        uses = len(re.findall(r'data-a="%s"|data-a=\\"%s\\"|HA\.%s\.%s\b(?!\s*=[^=])|\b%s\.%s\(|[\'"`]%s[\'"`]' % (name,name,ns,name,ns,name,name), allsrc))
        if ns=='V': uses += len(re.findall(r"['\"#]%s['\"]|hash\s*===?\s*'%s'" % (name,name), allsrc))
        if uses==0: rows.append((f,line,'HA.%s.%s'%(ns,name)))
    for m in re.finditer(r'\bHA\.([A-Za-z_$][\w$]*)\s*=(?!=)', s):
        name=m.group(1)
        if name in ('A','F','V','ui','live','sb','member','SI','EXTRA_COLS','VERSION','PERM','MODS','QUICK','ROLES','_outbox','_merge3','_known','_saving','_leaving','CATS_A'): continue
        line=s[:m.start()].count('\n')+1
        refs=len(re.findall(r'\bHA\.%s\b' % re.escape(name), allsrc)) - len(re.findall(r'\bHA\.%s\s*=(?!=)' % re.escape(name), allsrc))
        if refs<=0: rows.append((f,line,'HA.%s'%name))
# file-local functions/constants never used in their own file
for f,s in src.items():
    for m in re.finditer(r'^\s*(?:const|let|function)\s+([A-Za-z_$][\w$]*)\s*[=(]', s, re.M):
        name=m.group(1)
        if len(re.findall(r'\b%s\b' % re.escape(name), s))==1: rows.append((f, s[:m.start()].count('\n')+1, name+' (local, never used)'))
seen=set()
for r in sorted(rows):
    if r in seen: continue
    seen.add(r); print('%s:%d\t%s' % r)
print('TOTAL', len(seen))
