import sys,json,pathlib
sys.path[:0]=['data/field-tools','server']
from learned import match,needs_perspective
base=pathlib.Path('data/repairs')
for name in ['results','lookalikes']:
 rows=json.loads((base/(name+'.json')).read_text())
 for row in rows:
  g=row['geometry']
  if needs_perspective(g.get('learned')):
   g['learned']=match(row['before'],row['after'],experimental=True)
   if g['learned'].get('perspectiveConfirmed'):print(row['before'],row.get('kind'),flush=True)
 (base/(name+'-perspective.json')).write_text(json.dumps(rows))
