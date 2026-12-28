import sys,json,pathlib
sys.path[:0]=['server','data/field-tools']
from learned import *
root=pathlib.Path('data/repairs')
for r in json.loads((root/'masked-v8/manifest.json').read_text()):
 n=r['id']
 print(n,match(*[str(root/('2026-'+n+'-'+k+'.jpg')) for k in 'ab'],masks=[str(root/'masked-v8'/(n+'-'+k+'.png')) for k in 'ab']),flush=True)
