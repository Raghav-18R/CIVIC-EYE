from PIL import Image, ImageOps,ImageDraw
import json,pathlib,sys
root=pathlib.Path('data/repairs')
rows=json.loads((root/'pairs.json').read_text())
for start in map(int,sys.argv[1:]):
 out=Image.new('RGB',(1000,1000),'#182330')
 d=ImageDraw.Draw(out)
 for i,r in enumerate(rows[start:start+40]):
  x=i%4*250
  y=i//4*100
  for j,k in enumerate('ab'):
   im=ImageOps.contain(Image.open(root/(r['id']+'-'+k+'.jpg')),(118,96))
   out.paste(im,(x+j*120,y))
  d.text((x,y),str(i+start),fill='yellow',stroke_width=1,stroke_fill='black')
 out.save(root/(str(start)+'.jpg'),quality=88)

