"""The ORIGINAL TOUR engine (state.bin) on a fixed picture grid, several windows in one run.
usage: python3 golden_rate.py OUTDIR RATE start:count[:every] ...     start = seconds or rORDER.ROW (r8.0)
Every picture k of a window is run at k/RATE seconds; between windows the clock steps 0.5 s, but stops at every picture where a script
group fires and at the one before it, so each event starts when it does in an uninterrupted run.  From 18:0 to 25:0 nothing is left out
(cellrd is a simulation, and a looping scene starts again at its first picture past the end); with FROM=22 the leaps go on until 22:0.  Windows must not overlap.  Writes OUTDIR/<start>.bin (640x480x4 bytes per picture, BGRx) + .json; compare: tools/cmp-rate.mjs."""
import sys,os,json,math,re,struct
import golden as G
from golden import mu,ireg,w,st,TIMES,BUF0
H=os.path.dirname(os.path.abspath(__file__)); out,rate=os.path.abspath(sys.argv[1]),float(sys.argv[2]); os.makedirs(out,exist_ok=True); W=[]
for a in sys.argv[3:]:
    p=a.split(':'); s=p[0]; o,r=s[1:].split('.') if s[0]=='r' else (0,0)
    W.append((max(0,int((TIMES[int(o)][int(r)] if s[0]=='r' else float(s))*rate)-1),int(p[1]),int(p[2]) if len(p)>2 else 1,s))
W.sort(); step=lead=int(rate/2)
P=lambda o:math.ceil(TIMES[o][0]*rate-1e-6)
FROM=P(int(os.environ.get('FROM',18)))-1
FIRE={math.ceil(TIMES[int(m[1])][int(m[2])]*rate-1e-6) for m in re.finditer(r'^\s*(\d+)\s+(\d+)\s+\S',open(H+'/../docs/assets/script.unr',encoding='latin1').read(),re.M)}
FIRE=sorted(FIRE|{k-1 for k in FIRE})
K=[-1]; f=[None]; n=[0]
def start():
    k=K[0]
    if k<0 or not W or k>=W[0][0]-lead or FROM<=k<=P(25): K[0]+=1
    else: K[0]=min([k+step,max(k+1,W[0][0]-lead)]+[x for x in FIRE if x>k][:1])
    G.setclock(K[0]/rate)
def present():
    if not W: mu.emu_stop(); return
    k0,c,ev,s=W[0]
    if K[0]<k0: return
    if n[0]==0: f[0]=open('%s/%s.bin'%(out,s),'wb')
    if n[0]%ev==0: f[0].write(bytes(mu.mem_read(struct.unpack('<I',mu.mem_read(BUF0+0x20,4))[0],640*480*4)))
    n[0]+=1
    if n[0]>=c:
        f[0].close(); json.dump(dict(rate=rate,k0=k0,n=c,every=ev),open('%s/%s.json'%(out,s),'w')); print(s,'pictures',k0,'to',k0+c-1,flush=True); W.pop(0); n[0]=0
        if not W: mu.emu_stop()
for h,fn in ((0x101364,start),(0x10814d,present)): G.at(h,fn)
w('ESP',st['regs']['ESP'])
try: mu.emu_start(st['regs']['EIP'],0)
except Exception as e: print('ERR',e,hex(ireg('EIP')))
