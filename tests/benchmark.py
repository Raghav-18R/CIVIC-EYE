"""Run the registration step locally, never send case images to a provider."""
import pathlib,json,sys,hashlib,re
from PIL import Image,ImageEnhance
root=pathlib.Path("data/repairs")
sys.path.insert(0,"server")
sys.path.insert(0,"data/field-tools")
from geometry import describe,register,measure
rows=json.loads((root/"selected.json").read_text())
if len(set(x['id'] for x in rows))!=len(rows) or not 100<=len(rows)<=200:
    raise ValueError("Expected 100–200 distinct, reviewed tickets")
for x in rows:
    if not re.fullmatch(r'\d{4}-[A-Z0-9]+',x['id']) or x['split'] not in ('development','holdout'):
        raise ValueError("Invalid ticket")
    for i,k in enumerate('ab'):
        if hashlib.sha256((root/(x['id']+'-'+k+'.jpg')).read_bytes()).hexdigest()!=x['hash'][i]:
            raise ValueError("Source changed")
results=[]
for split in ["development","holdout"]:
    group=[x["id"] for x in rows if x["split"]==split]
    for i,name in enumerate(group):
        a=str(root/(name+"-a.jpg"))
        b=str(root/(name+"-b.jpg"))
        other=str(root/(group[(i+len(group)//2)%len(group)]+"-b.jpg"))
        transformed=str(root/(name+"-control.jpg"))
        im=Image.open(a)
        im=ImageEnhance.Brightness(im).enhance(.60 if i%2 else 1.30)
        w,h=im.size
        im=im.rotate(8 if i%2 else -8,Image.Resampling.BICUBIC)
        im.crop((w//9,h//9,w-w//9,h-h//9)).save(transformed,quality=86)
        left=describe(a)
        for kind,after in [('paired',b),('shuffled',other),('control',transformed)]:
            fn=register if '--classic' in sys.argv else measure
            results.append(dict(id=name,split=split,kind=kind,before=a,after=after,geometry=fn(left,describe(after))))
(root/'results.json').write_text(json.dumps(results))
