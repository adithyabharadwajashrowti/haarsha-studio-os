import sys, json, datetime as dt
sys.path.insert(0,'/home/claude/haarsha-studio-os/tools')
import import_studio as I
out={}
for f in sys.argv[1:]:
    rep=I.Report(); data=I.read_workbook(f, rep); R,team=I.build(data, rep)
    out[f]={'R':R,'errors':rep.errors,'warnings':rep.warnings,'today':dt.date.today().isoformat()}
print(json.dumps(out, ensure_ascii=False, default=str))
