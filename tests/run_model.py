import sys,json,pathlib
sys.path[:0]=['server','data/field-tools']
from learned import match
root=pathlib.Path('data/repairs')
rows=json.loads((root/'results.json').read_text())
with (root/'learned.jsonl').open('w') as out:
 for i,row in enumerate(rows):
    if row['kind']=='control':continue
    result=match(row['before'],row['after'])
    print(json.dumps([row['id'],row['kind'],result]),file=out,flush=True)
    if i%30==0:print(i,flush=True)

