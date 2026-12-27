"""The script's image buffers as the original's own JPEG decoder fills them (the check for docs/js/jpeg.js: tools/test-jpeg.mjs).
usage: python3 buffer_dump.py OUTDIR      writes <buffer>.<bpp> for the buffers made at the start"""
import sys,os,struct
import golden as G
from golden import mu,w,st,BUF0
out=os.path.abspath(sys.argv[1]); os.makedirs(out,exist_ok=True)
def done():
    for i in range(16):
        d=bytes(mu.mem_read(BUF0+0x28*i,0x28)); n=d[:16].split(b'\0')[0].decode('latin1'); wd,h,bpp,_,p=struct.unpack('<5I',d[16:36])
        if wd and p: open('%s/%s.%d'%(out,n.lower(),bpp),'wb').write(bytes(mu.mem_read(p,wd*h*bpp//8)))
    mu.emu_stop()
G.at(0x101364,lambda:G.setclock(0.02)); G.at(0x10814d,done); w('ESP',st['regs']['ESP']); mu.emu_start(st['regs']['EIP'],0)
