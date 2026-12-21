# Hand-assembled portable WebAssembly integer RGBA blend kernel.
# (src, edit, mask, out, pixels) -> void; mask one byte per pixel.
def u(n):
    a=[]
    while True:
        b=n&127;n>>=7;a.append(b|(128 if n else 0))
        if not n:return a
def signed(n):
    a=[]
    while True:
        b=n&127;n>>=7
        more=not ((n==0 and not (b&64)) or (n==-1 and (b&64)))
        a.append(b|(128 if more else 0))
        if not more:return a
def section(i,ls):return [i]+u(len(ls))+ls
def name(n):return u(len(n))+list(n.encode())
get=lambda i:[0x20,i]
setl=lambda i:[0x21,i]
const=lambda n:[0x41]+signed(n)
load8=[0x2d,0,0]
body=[1,2,0x7f, 0x02,0x40,0x03,0x40]+get(5)+get(4)+const(2)+[0x74,0x4f,0x0d,1]+get(2)+get(5)+const(2)+[0x76,0x6a]+load8+setl(6)+get(3)+get(5)+[0x6a]+get(0)+get(5)+[0x6a]+load8+const(255)+get(6)+[0x6b,0x6c]+get(1)+get(5)+[0x6a]+load8+get(6)+[0x6c,0x6a]+const(127)+[0x6a]+const(255)+[0x6e,0x3a,0,0]+get(5)+const(1)+[0x6a]+setl(5)+[0x0c,0,0x0b,0x0b,0x0b]
out=[0,97,115,109,1,0,0,0]+section(1,[1,0x60,5,*([0x7f]*5),0])+section(3,[1,0])+section(5,[1,0,1])+section(7,[2,*name("memory"),2,0,*name("blend"),0,0])+section(10,[1,*u(len(body)),*body])
print(",".join(str(x) for x in out))
