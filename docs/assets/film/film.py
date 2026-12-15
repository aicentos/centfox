# macOS · uv run --no-project --with numpy --with pillow --with opencv-python-headless film.py
import subprocess as sp, numpy as np, cv2 as c, os, functools, wave
from PIL import Image,ImageFont,ImageDraw
from math import sin,cos,pi
os.chdir(os.path.dirname(os.path.abspath(__file__)))
c.setNumThreads(4)
rng=np.random.default_rng(19)
font=sp.check_output(['swift','-e','import AppKit;print((CTFontCopyAttribute(NSFont(name:"PingFangSC-Semibold",size:40)!,kCTFontURLAttribute) as! URL).path)']).decode().strip()
W,H=1920,1080
white=(255,250,248); gold=(98,159,255)
@functools.lru_cache(256)
def glyph(s,n):
 f=ImageFont.truetype(font,n,11 if n>=60 else 7); l,u,r,b=f.getbbox(s); im=Image.new('L',(r-l+4,b-u+4));ImageDraw.Draw(im).text((2-l,2-u),s,255,font=f);return np.array(im)[:,:,None]/np.float32(255)
def put(im,x,y,a,mask=1):
 h,w=im.shape[:2];x=round(x-w/2);y=round(y-h/2);assert x>=0 and y>=0 and x+w<=W and y+h<=H,(x,y,w,h)
 roi=out[y:y+h,x:x+w];m=mask*a
 if np.isscalar(m): c.addWeighted(roi,1-m,im,m,0,roi)
 else:roi[:]=roi*(1-m)+im*m
def txt(s,x,y,n,a=1,col=white):
 if a<=0:return
 m=glyph(s,n);put(np.broadcast_to(np.float32(col),(*m.shape[:2],3)),x,y,a,m)
def E(x):
 x=min(1,max(0,x));return x*x*(3-2*x)
logo=c.resize(c.imread('icon.png',-1),(324,324),interpolation=c.INTER_AREA);canvas=c.imread('design-canvas.webp'); watch=c.imread('design-watch-sleep.webp')
y,x=np.mgrid[-1:1:270j,-1:1:480j]; bg=np.uint8([12,8,6]+np.exp(-4*((x+.54)**2+(y+.75)**2))[:,:,None]*[33,15,8]+np.exp(-4*((x-.52)**2+(y-.72)**2))[:,:,None]*[3,11,34]);bg=c.resize(bg,(W,H));bg=c.add(bg,rng.integers(0,3,bg.shape,dtype='uint8'))
N=18000;u,v,w=rng.random((3,N)); q=2*pi*u; j=rng.normal(size=N); k=np.arange(N)%3-1
ly,lx=np.where(logo[:,:,3]>180);idx=rng.choice(len(lx),N);lx=lx[idx];ly=ly[idx]
def frame(t):
 global out
 out=bg.copy(); gate=lambda a,b:E((t-a)*2.4)*E((b-t)*2.4)
 # 光纤束折叠成球面，再分裂为三条并发轨道
 fold=E((t-4.6)/1.8); split=E((t-9)/1.6); end=E((t-24.5)/2.65);world=E((t-19.5)/1.6)
 a=q+t*.76; b=2*v-1; rad=(310+14*j+24*np.sin(6*a+5*b+t))*(1+.14*world); r=rad*np.sqrt(1-b*b)
 X=r*np.cos(a);Y=rad*b;Z=r*np.sin(a); zoom=1150/(1150-Z)
 sx=960+(360-360*world)*fold+X*zoom;sy=540+Y*zoom
 flow=(u+.23*t)%1; angle=flow*8+t*2+v*2; width=90+210*E((t-2.5)/1.6)
 px=flow*2400-240; py=720-180*E((t-2.7)/1.5)+width*np.sin(angle)*(w*.6+.4)+j*9
 px=px*(1-fold)+sx*fold;py=py*(1-fold)+sy*fold
 line=flow*2200-140; fan=E((line.mean()-500)/300)*np.sin(np.clip((line-450)/950,0,1)*pi/2)**2
 px=px*(1-split)+split*line;py=py*(1-split)+split*(540+fan*k*238+(24+36*w)*np.sin(angle+v)+j*8)
 px=px*(1-world)+world*sx;py=py*(1-world)+world*sy
 swirl=(1-end)*end*4;px=px*(1-end)+(798+lx)*end+swirl*720*np.cos(a+end*5)*w;py=py*(1-end)+(188+ly)*end+swirl*480*np.sin(a+end*5)*w
 amp=(.46+.54*E((t-2.6)/.7))*(1-.84*gate(14,20.9))*(1-E((t-27.08)/.38));pulse=np.exp(-((flow-((t*.57)%1))/.067)**2)
 color=np.where((v>.52)[:,None],[66,134,250],[245,180,112]); color=np.uint8(np.minimum(255,color*(amp*(.24+.7*w+.65*pulse))[:,None]))
 plane=np.zeros_like(out); xx=px.astype(int);yy=py.astype(int);ok=(xx>0)&(xx<W)&(yy>0)&(yy<H);plane[yy[ok],xx[ok]]=color[ok]
 small=c.resize(plane,(480,270),interpolation=c.INTER_AREA);halo=c.GaussianBlur(small,(0,0),5);c.addWeighted(out,1,c.resize(halo,(W,H)),13,0,out);c.add(out,plane,out);c.addWeighted(out,1,c.dilate(plane,np.ones((2,2),np.uint8)),.28,0,out)
 if t<3.6:
  s='设计一款睡眠追踪手表界面';n=min(len(s),int(t*5.6));alpha=E((3.55-t)*2);txt('Centfox',960,318,46,alpha,gold)
  for i,ch in enumerate(s[:n]):txt(ch,476+i*88,470,78,alpha*E((t*5.6-i)),white)
  txt('|',441+n*88,470,83,alpha,gold)
 if 3<t<6.3:
  for i,s in enumerate(['const task = {','  device: "watch",','  view: "sleep"','};']):
   p=E((t-4.4-i*.13)/1.15);txt(s,920+300*p,315+i*104+(1.5-i)*30*p,62,gate(3.35+i*.12,5.65+i*.12),gold if i==1 else white)
 def title(s,start,stop,x,y,size):
  for i,ch in enumerate(s):
   l=gate(start+.055*i,stop);txt(ch,x+(i-(len(s)-1)/2)*size,y+45*(1-l),size-5,l)
 title('理解意图',5.65,9.65,473,435,110);txt('拆解任务，规划步骤',473,585,48,gate(6.5,9.65),gold)
 title('智能体协作',9.65,14.15,477,335,98);txt('调用工具，并行分工',477,450,46,gate(10.2,14.15),gold)
 for i,s in enumerate(['读取素材   read','编写界面   write','检索代码   grep']):
  l=gate(10.1+i*.33,14.15);txt(s,1450+90*(1-l),212+i*238,48,l)
 if 14<t<21:
  p=E((t-14)/.96);h=E((t-17)/.92);exit=E((t-20.1)/.9);width=int(1060+550*p+35*(t-15)-510*h);put(c.resize(canvas,(width,int(width*.5625))),960-260*h,540,p*(1-exit)*(1-h))
  if h>0:
   size=int(550+310*h+18*(t-18));put(c.resize(watch,(size,size)),1320+140*(1-h),540,h*(1-exit));txt('睡眠追踪',442,474,112,h*(1-exit));txt('手表界面设计',442,605,51,h*(1-exit),gold)
 if 20.45<t<25.65:
  for i,s in enumerate(['iOS','Android']):
   l=gate(20.6+i*.18,25.35);txt(s,335+i*1250,535,76,l)
  txt('手机连接桌面',960,127,65,gate(20.55,25.3));txt('客户端开源   /   SDK   +   插件',960,961,44,gate(21.45,25.4),gold)
 if t>=26.8:
  put(logo[:,:,:3],960,350,E((t-26.8)*2),logo[:,:,3:]/np.float32(255));txt('Centfox',960,615,148,E((t-26.92)*2));title('让想法成为行动',27.22,31,960,787,73)
 return out
if __name__=='__main__':
 p=sp.Popen('ffmpeg -loglevel error -y -f rawvideo -pix_fmt bgr24 -s 1920x1080 -r 30 -i - -c:v libx264 -preset veryfast -crf 15 -pix_fmt yuv420p vision.mp4'.split(),stdin=sp.PIPE)
 for i in range(900):
  im=frame(i/30);p.stdin.write(im.tobytes())
  if i==862:c.imwrite('cover.png',im)
 p.stdin.close();assert p.wait()==0
