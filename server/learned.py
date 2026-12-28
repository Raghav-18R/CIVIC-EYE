import cv2 as cv
import numpy as np
import hashlib, pathlib
from functools import lru_cache

@lru_cache(maxsize=1)
def model():
    import onnxruntime as ort
    weights=pathlib.Path("data/disk.onnx")
    with weights.open("rb") as stream: digest=hashlib.file_digest(stream,"sha256").hexdigest()
    if digest!="23300fb62b76bca5639e61ec6b7f8579757f49b15c5fe70d93fb1f403d93c6d3":
        raise ValueError("Unexpected registration weights")
    options=ort.SessionOptions()
    options.intra_op_num_threads=1
    options.enable_cpu_mem_arena=False
    options.enable_mem_pattern=False
    return ort.InferenceSession(str(weights),options,providers=['CPUExecutionProvider'])

def prepare(path):
    im=cv.imdecode(np.fromfile(path,dtype=np.uint8),cv.IMREAD_COLOR)
    ratio=384/max(im.shape[:2])
    im=cv.resize(im,None,fx=ratio,fy=ratio,interpolation=cv.INTER_AREA)
    h,w=im.shape[:2]
    canvas=np.zeros((384,384,3),np.float32)
    canvas[:h,:w]=im[:,:,::-1]/255
    return canvas.transpose(2,0,1),np.array([w,h])

def match(a,b,masks=None,*,experimental=False):
    x,wh=prepare(a)
    y,sz=prepare(b)
    points,indices,scores=model().run(None,{'images':np.stack([x,y])})
    p=points[0,indices[:,1]].astype('float32')
    q=points[1,indices[:,2]].astype('float32')
    valid=((p>8)&(q>8)&(p<wh-8)&(q<sz-8)).all(axis=1)&(scores>.12)
    if masks:
        for path,points,shape in zip(masks,(p,q),(wh,sz)):
            img,dims=prepare(path)
            if not np.array_equal(shape,dims):return None
            gray=np.all(np.abs(img-92/255)<.001,axis=0)
            covered=cv.dilate(gray.astype('uint8'),np.ones((9,9),'uint8'))
            valid&=covered[points[:,1].astype(int),points[:,0].astype(int)]==0
    p,q=p[valid],q[valid]
    if len(p)<10:return None
    m,mask=cv.estimateAffinePartial2D(p,q,method=cv.RANSAC,ransacReprojThreshold=6,maxIters=2500,confidence=.995)
    if m is None:return None
    k=mask.ravel()>0
    def spread(u,shape):
        return cv.contourArea(cv.convexHull(u[k]))/np.prod(shape)
    result=dict(inliers=int(k.sum()),ratio=round(float(k.mean()),3),spread=round(float(min(spread(p,wh),spread(q,sz))),4),rotation=round(float(abs(np.degrees(np.arctan2(m[1,0],m[0,0])))),1),scale=round(float(np.linalg.norm(m[0,:2])),2))
    if not masks and candidate(result):
        result['zoomConfirmed']=confirm_zoom(x,y,wh,sz,p,q)
    if experimental and not masks and needs_perspective(result):
        result['perspectiveConfirmed']=confirm_zoom(x,y,wh,sz,p,q,True)
    return result

def candidate(g):
    if not g:return False
    standard=g['inliers']>=30 and g['spread']>=.025 and .56<=g['scale']<=1.8
    return not standard and g['inliers']>=15 and g['ratio']>=.2 and g['spread']>=.01 and .4<=g['scale']<=2.5 and g['rotation']<=25

def needs_perspective(g):
    return bool(g and not g.get('zoomConfirmed') and 12<=g['inliers']<30 and
                .4<=g['scale']<=2.5 and g['rotation']<=25 and g['spread']>=.015 and g['ratio']>=.18)

def confirm_zoom(x,y,wh,sz,source,target,normalize=False):
    if normalize:
        # Fit the forward map on unmodified photos. Validate against a
        # separate pass after equalizing local luminance, excluding padding.
        def equalized(image,size):
            w,h=size
            out=np.zeros_like(image)
            patch=(image[:,:h,:w].transpose(1,2,0)*255).astype('uint8')
            lum=cv.cvtColor(patch,cv.COLOR_RGB2GRAY)
            out[:,:h,:w]=cv.createCLAHE(2.0,(6,6)).apply(lum)/255
            return out
        x,y=equalized(x,wh),equalized(y,sz)
    # Re-run the matcher with swapped images. Only use high-scoring points,
    # and test round-trip consistency across the foreground and surroundings.
    points,indices,scores=model().run(None,{'images':np.stack([y,x])})
    q=points[0,indices[:,1]].astype('float32')
    p=points[1,indices[:,2]].astype('float32')
    valid=((p>8)&(q>8)&(p<wh-8)&(q<sz-8)).all(axis=1)&(scores>.6)
    p,q=p[valid],q[valid]
    if len(p)<30:return False
    # A planar road under a change of viewpoint has perspective distortion.
    forward,_=cv.findHomography(source,target,cv.USAC_MAGSAC,4)
    rev,_=cv.findHomography(q,p,cv.USAC_MAGSAC,4)
    if rev is None or forward is None:return False
    def project(u,m):
        return cv.perspectiveTransform(u[:,None,:],m)[:,0,:]
    pred=project(p,forward)
    ok=(np.linalg.norm(pred-q,axis=1)<=4)&(np.linalg.norm(project(q,rev)-p,axis=1)<=4)&(np.linalg.norm(project(pred,rev)-p,axis=1)<=4)
    areas=[cv.contourArea(cv.convexHull(u[ok]))/np.prod(size) for u,size in ((p,wh),(q,sz))] if ok.sum()>=30 else [0]
    if normalize:
        # Require spatially distributed support, including the central area.
        for u,size in ((p,wh),(q,sz)):
            cells=np.floor(3*u[ok]/size).astype(int)
            if len(np.unique(cells,axis=0))<5 or not (cells==1).all(axis=1).any():return False
        return bool(min(areas)>=.10 and max(areas)>=.20 and ok.sum()>=30 and ok.mean()>=.65)
    return bool(min(areas)>=.08 and max(areas)>=.25 and ok.sum()>=50 and ok.mean()>=.60)
