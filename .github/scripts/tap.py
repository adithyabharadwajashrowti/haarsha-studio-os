# Finds a control by its text in a uiautomator dump and prints "x y" of its centre (exit 1 if not found).
import re, sys, xml.etree.ElementTree as ET
dump, want = sys.argv[1], sys.argv[2].lower()
nodes = list(ET.parse(dump).iter('node'))
if want.startswith('#edit'):   # the Nth text box on screen (#edit1, #edit2): Flutter does not always label them
    boxes = [n for n in nodes if n.get('class') == 'android.widget.EditText']
    i = int(want[5:] or 1) - 1
    if i < len(boxes):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', boxes[i].get('bounds'))); print((x1 + x2) // 2, (y1 + y2) // 2); sys.exit(0)
    sys.exit(1)
for n in nodes:
    label = (n.get('text') or '') + ' ' + (n.get('content-desc') or '')
    if want in label.lower():
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', n.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2); sys.exit(0)
sys.exit(1)
