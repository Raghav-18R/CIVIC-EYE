"""Local evidence registration. No network, no uploaded metadata or user commands."""
import sys,json,cv2 as cv,numpy as np
cv.setNumThreads(1)
sift=cv.SIFT_create(nfeatures=950,contrastThreshold=.025)
def describe(path):
    im=cv.imdecode(np.fromfile(path,dtype=np.uint8),cv.IMREAD_GRAYSCALE)
    if im is None: raise ValueError("unreadable image")
    h,w=im.shape
    scale=640/max(h,w)
    im=cv.resize(im,None,fx=scale,fy=scale,interpolation=cv.INTER_AREA)
    contrast=np.percentile(im,95)-np.percentile(im,5)
    light=float(im.mean())
    raw=im
    im=cv.createCLAHE(clipLimit=2,tileGridSize=(8,8)).apply(im)
    k,d=sift.detectAndCompute(im,None)
    points=np.float32([p.pt for p in k])
    if d is not None: d=np.sqrt(d/(d.sum(axis=1,keepdims=True)+1e-8))
    return points,d,im.shape,light,float(contrast),raw,path
def register(a,b):
    p,d,shape,la,ca,first,_=a
    q,e,size,lb,cb,second,_=b
    r=dict(inliers=0,spread=0,rotation=0,scale=0,light=round(abs(la-lb)),contrast=round(min(ca,cb)),ratio=0)
    if min(len(p),len(q))<6:return r
    def matches(d,e):
        return {m.queryIdx:m.trainIdx for m,n in cv.BFMatcher().knnMatch(d,e,k=2) if m.distance<.78*n.distance}
    f=matches(d,e)
    g=matches(e,d)
    pairs=[(i,j) for i,j in f.items() if g.get(j)==i]
    if len(pairs)<4:return r
    x,y=zip(*pairs)
    s,t=p[list(x)],q[list(y)]
    m,mask=cv.estimateAffinePartial2D(s,t,method=cv.RANSAC,ransacReprojThreshold=5,maxIters=2000,confidence=.995)
    if m is None:return r
    keep=mask.ravel()>0
    def area(z,wh):
        return cv.contourArea(cv.convexHull(z[keep]))/np.prod(wh)
    r.update(inliers=int(keep.sum()),spread=round(float(min(area(s,shape),area(t,size))),4),ratio=round(float(keep.mean()),2),rotation=round(float(abs(np.degrees(np.arctan2(m[1,0],m[0,0])))),1),scale=round(float(np.linalg.norm(m[0,:2])),2))
    # Look for a resampled copy even after a global exposure change.
    if r['inliers']>=15 and r['ratio']>.6 and r['spread']>.08 and (r['light']>4 or abs(r['scale']-1)>.04 or r['rotation']>1):
        warped=cv.warpAffine(first,m,size[::-1])
        mask=cv.warpAffine(np.full(shape,255,np.uint8),m,size[::-1])==255
        mask=cv.erode(mask.astype(np.uint8),np.ones((9,9),np.uint8))>0
        if mask.mean()>.55:
            x=cv.GaussianBlur(warped,(7,7),1.6)[mask].astype(float)
            y=cv.GaussianBlur(second,(7,7),1.6)[mask].astype(float)
            r['copy']=bool(x.std()>5 and y.std()>5 and np.corrcoef(x,y)[0,1]>.988)
    return r
def measure(a,b):
    r=register(a,b)
    if r['inliers']<15 and r['contrast']>=25:
        from learned import match
        r['learned']=match(a[-1],b[-1])
    return r
def run(paths):
    a,b=paths[:2]
    inputs=list(map(describe,a))
    if not a and not b:
        from learned import model
        model()
    results=[[measure(i,j) for i in inputs] for j in map(describe,b)]
    if len(paths)==3:
        from learned import match
        original,repair=paths[2]
        for y,row in enumerate(results):
            for x,item in enumerate(row):
                item['visible']=match(a[x],b[y],(original[x],repair[y]))
    return results
if __name__=='__main__':
    for line in sys.stdin:
        print(json.dumps(run(json.loads(line))),flush=True)

