"""The original's 3D scene opened up: what it has in memory while it draws given pictures (offline reference for tools/cmp-scene.mjs), and what
event_dump.py writes for the same pictures.
usage: python3 scene_dump.py OUT K[,K..]     (env WARM as in event_dump.py)      Writes OUT.<k>.json: per scene call the camera record, lights, and per
object its record, corners (0x60 byte records: position, normal, camera space, screen, texture coordinates, light) and faces, after 0x125b42."""
import sys,json,struct
import event_dump as V
from event_dump import mu,ireg,u32,rd,G,OUT
cam=[0]; calls=[]
def scene():
    if V.now[0] is None: return
    a=cam[0]; objs=[]; base=u32(0x1f9d98)
    for i in range(u32(0x1f9dc4)):
        r=rd(base+i*0x36c,0x36c); fp,nf=struct.unpack_from('<II',r,0x18); F=rd(fp,nf*0x3c) if nf else b''; f=[struct.unpack_from('<15I',F,j*0x3c) for j in range(nf)]; vs=sorted({v for x in f for v in x[12:15]}); ids={v:n for n,v in enumerate(vs)}
        objs.append(dict(name=r[:16].hex(),rec=struct.unpack_from('<219f',r),flags=sorted({x[1] for x in f}),mats=[rd(m,0xf3).hex() for m in sorted({x[0] for x in f})],faces=[[ids[v] for v in x[12:15]] for x in f],uvs=[[struct.unpack('<2f',rd(p,8)) if p>0x1000 else 0 for p in x[9:12]] for x in f] if nf<9000 else [],verts=[struct.unpack('<24f',rd(v,0x60)) for v in vs],out=[u32(v+0x3c) for v in vs]))
    calls.append(dict(cam=struct.unpack('<56f',rd(a,0xe0)),time=struct.unpack('<f',rd(0x1f9ddc,4))[0],lights=[struct.unpack('<64f',rd(u32(0x1f9dac)+0x100*i,0x100)) for i in range(u32(0x1f9dd0))],objs=objs))
def done():
    if V.now[0] is not None: open('%s.%d.scene.json'%(OUT,V.K[0]),'w').write(json.dumps(calls).replace('NaN','null').replace('-Infinity','null').replace('Infinity','null')); calls.clear()
G.at(0x125990,lambda:cam.__setitem__(0,ireg('EAX'))); G.at(0x125b42,scene); G.at(0x10814d,done)
V.run()
