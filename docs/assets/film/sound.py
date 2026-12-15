import numpy as np, subprocess as sp, os
os.chdir(os.path.dirname(os.path.abspath(__file__)))
R=48000; N=R*30; music=np.zeros((N,2)); rng=np.random.default_rng(42); tau=np.pi*2
clock=np.arange(N)/R
for i,chord in enumerate([[38,45,53,60,64],[34,41,50,57,60],[36,43,52,55,62],[33,40,48,55,60],[34,41,50,53,60],[38,45,50,57,64],[36,43,52,55,62],[38,45,54,57,64]]):
 start=i*3.75
 for h,n in enumerate(chord):
  f=440*2**((n-69)/12);t=clock[:R*5];a=int(start*R);m=music[a:a+len(t)];t=t[:len(m)]
  for side in range(2):
   phase=tau*(f+(.13*side if h else 0))*t
   m[:,side]+=(np.sin(phase)+.2*np.sin(phase*2.001))*np.minimum(1,t*2)*np.minimum(1,5-t)*(.079 if h==0 else .036)
 for j in range(8):
  a=int((start+j*.46875)*R);m=music[a:a+R*2];t=clock[:len(m)];f=440*2**((chord[[2,3,4,3,1,4,2,3][j]]-57)/12)
  if a<28*R:m+=((np.sin(tau*f*t)+.28*np.sin(tau*2.004*f*t))*np.exp(-4*t)*np.minimum(1,t*120)*.078)[:,None]*([1,.46] if j%2 else [.46,1])
for at in [3.45,5.75,9.8,14.35,17.55,20.8,25,27.25]:
 a=int(at*R);t=clock[:R];music[a:a+R]+=(.27*np.sin(tau*(48*t+3*(1-np.exp(-27*t))))*np.exp(-5*t))[:,None]
 z=np.convolve(rng.standard_normal(R),np.ones(19)/19,'same');music[a-R:a]+=z[:,None]*np.sin(np.pi*t[:,None])**4*np.stack([t,1-t],1)*.34
for j in range(12):
 a=int((j+1)*R/5.6);t=clock[:2400];music[a:a+2400]+=(rng.standard_normal(len(t))*.037*np.exp(-160*t))[:,None]
music*=np.minimum(1,30-clock[:,None]);voice=np.zeros(N);duck=np.ones(N)
for start,d,s in [(.24,3.8,'想给手表，设计一个睡眠界面？'),(5.65,3.75,'从一句话，拆解出每一步。'),(9.9,4.1,'多个智能体分工协作，调用工具。'),(14.75,5,'在画布上，看看昨晚的睡眠，如何变成一张图。'),(20.95,4.65,'手机连接桌面。开源客户端，支持插件扩展。'),(26.74,2.98,'Centfox，让想法成为行动。')]:
 sp.run(['say','-v','Tingting','-r','220','-o','line.aiff',s],check=True)
 def decode(speed):return np.frombuffer(sp.check_output(f'ffmpeg -loglevel error -i line.aiff -af highpass=f=95,atempo={speed} -ar 48000 -ac 1 -f f32le -'.split()),np.float32)
 y=decode(1);y=decode(max(1,len(y)/(R*(d-.08))));print(s,round(len(y)/R,2));assert len(y)<R*d
 a=int(R*start);voice[a:a+len(y)]=.55*np.tanh(y*1.55/max(abs(y)));duck=np.minimum(duck,1-.55*np.clip(np.minimum(clock-start+.22,start+len(y)/R+.26-clock)*5,0,1))
for name,mix in [('Stage',music*1.65),('Centfox',music*duck[:,None]*1.4+voice[:,None])]:
 sp.run(f'ffmpeg -y -loglevel error -i vision.mp4 -f f32le -ar 48000 -ac 2 -i - -c:v copy -c:a aac -b:a 256k -movflags +faststart {name}.mp4'.split(),input=np.tanh(mix).astype('<f4').tobytes(),check=True)
