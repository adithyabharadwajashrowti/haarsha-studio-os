# Finds a control by its text in a uiautomator dump and prints "x y" of its centre (exit 1 if not found).
import re, sys, xml.etree.ElementTree as ET
dump, want = sys.argv[1], sys.argv[2].lower()
for n in ET.parse(dump).iter('node'):
    label = (n.get('text') or '') + ' ' + (n.get('content-desc') or '')
    if want in label.lower():
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2); sys.exit(0)
sys.exit(1)
