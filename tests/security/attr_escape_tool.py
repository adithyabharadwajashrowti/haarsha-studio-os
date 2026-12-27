import re, sys
ATTR = re.compile(r'''(\s(?:data-[\w-]+|href|id|for|value|title|aria-label|alt|name|src|placeholder|list|aria-describedby|aria-controls)=")([^"<>]*?)\$\{''')
SAFE = re.compile(r'^\s*(esc|HA\.esc|Number|encodeURIComponent|HA\.icon|\d)\b')
def transform(s):
    out=[]; i=0; n=0; skipped=[]
    while True:
        m=ATTR.search(s,i)
        if not m: out.append(s[i:]); break
        out.append(s[i:m.end()]); j=m.end()           # j points just after '${'
        # walk this attribute's ${...} expressions until the closing quote
        while True:
            depth=1; k=j; ok=True
            while depth:
                c=s[k]
                if c=='{': depth+=1
                elif c=='}': depth-=1
                elif c=='`': ok=False
                k+=1
            expr=s[j:k-1]
            if ok and not SAFE.match(expr) and '\n' not in expr:
                out.append('esc('+expr+')}'); n+=1
            else:
                out.append(expr+'}');
                if not ok: skipped.append(expr[:60])
            # continue within the same attribute value
            m2=re.compile(r'([^"<>]*?)(\$\{|")').match(s,k)
            if m2 and m2.group(2)=='${': out.append(m2.group(0)); j=m2.end(); continue
            i=k; break
    return ''.join(out), n, skipped
if __name__=='__main__':
    tot=0
    for f in sys.argv[2:]:
        s=open(f).read(); t,n,sk=transform(s); tot+=n
        print(f, n, 'skipped(nested template):', len(sk))
        if sys.argv[1]=='write' and n: open(f,'w').write(t)
    print('total', tot)
