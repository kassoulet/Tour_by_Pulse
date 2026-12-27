"""What every event (effect) of the original leaves in its output buffer, for given pictures: the reference for tools/cmp-events.mjs.
usage: python3 event_dump.py OUT K[,K..]      env WARM=n: draw the n pictures before each K too (effects that keep something), default 3
Hooks the event loop (0x105d81 = call [event+0x24], 0x105d84 = after it).  Writes OUT.<k>.json (events in order: name, buffer) and
OUT.<k>.bin (the output buffers one after the other).  Between the pictures wanted the clock leaps 0.5 s, but never over a script group or the
picture before it.  cellrd (from 18:0) is a simulation: every picture from there to K is drawn."""
import sys,os,json,math,re,struct
import golden as G
from golden import mu,ireg,w,st,TIMES,BUF0
H=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.abspath(sys.argv[1]); todo=sorted(int(x) for x in sys.argv[2].split(',')); WARM=int(os.environ.get('WARM','3')); rate=25175000/420000; os.makedirs(os.path.dirname(OUT),exist_ok=True)
FIRE=sorted({math.ceil(TIMES[int(m[1])][int(m[2])]*rate-1e-6)-d for m in re.finditer(r'^\s*(\d+)\s+(\d+)\s+\S',open(H+'/../docs/assets/script.unr',encoding='latin1').read(),re.M) for d in (0,1)})
SIM=(math.ceil(TIMES[18][0]*rate),math.ceil(TIMES[25][0]*rate)); K=[-1]; now=[None]; ev=[0]
rd=lambda a,n: bytes(mu.mem_read(a,n)); u32=lambda a: struct.unpack('<I',rd(a,4))[0]
def start():
    k=K[0]; lead=todo[0]-WARM if todo else k
    if todo and SIM[0]-1<=k and todo[0]<SIM[1] and not os.environ.get('NOSIM'): lead=k
    K[0]=k+1 if k<0 or k>=lead else min([k+30,max(k+1,lead)]+[x for x in FIRE if x>k][:1])
    G.setclock(K[0]/rate); now[0]=([],open('%s.%d.bin'%(OUT,K[0]),'wb')) if todo and K[0]==todo[0] else None
def before(): ev[0]=ireg('EBX')
def after():
    e=ev[0]; ev[0]=0                                   # 0x105d84 is also reached for an empty slot
    if now[0] is None or not e: return
    name=lambda a: rd(a,16).split(b'\0')[0].decode('latin1'); d=u32(e+0x40); o=None
    if d:
        n=name(d); wd,h,b=struct.unpack('<III',rd(d+0x10,12))
        if n and 0<wd<=640 and 0<h<=480 and b in (8,16,32) and u32(d+0x20): o=[n,b]; now[0][1].write(rd(u32(d+0x20),wd*h*b//8))
    now[0][0].append([name(e),name(e+0x10),o])
def present():
    if now[0] is not None: now[0][1].close(); json.dump(now[0][0],open('%s.%d.json'%(OUT,K[0]),'w')); todo.pop(0)
    if not todo: mu.emu_stop()
def run():
    for a,fn in ((0x101364,start),(0x105d81,before),(0x105d84,after),(0x10814d,present)): G.at(a,fn)
    w('ESP',st['regs']['ESP'])
    try: mu.emu_start(st['regs']['EIP'],0)
    except Exception as e: print('ERR',e,hex(ireg('EIP')))
if __name__=='__main__': run()
