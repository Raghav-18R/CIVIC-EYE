import json,sys,pathlib
sys.path[:0]=['server','data/field-tools']
from geometry import describe,measure
from learned import candidate
root=pathlib.Path('data/repairs')
data=json.loads((root/'results.json').read_text())
def check(left,right):
    return measure(describe(left),describe(right))
for row in data:
    g=row["geometry"].get('learned') or {}
    if candidate(g):
        row['geometry']=check(row['before'],row['after'])
        print(row['id'],row['geometry']['learned'],flush=True)
(root/'zoom.json').write_text(json.dumps(data))
controls=[]
ids=['8LE47P','9YRHMP','7YW7RU','LLJ7XD','6BPFH2','4JG424','W4AYTE','UBGTM3']
for a in ids[:2]:
    for b in ids:
        if a==b:continue
        left=str(root/('2026-'+a+'-a.jpg'))
        right=str(root/('2026-'+b+'-b.jpg'))
        controls.append(dict(before=left,after=right,geometry=check(left,right)))
(root/'lookalikes.json').write_text(json.dumps(controls))
