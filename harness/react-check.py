# new takes only: state, level, lost-block test, words (whole pass with times, 26 s windows on levelled sound)
import json,os,subprocess,re,numpy as np,torch
from transformers import pipeline
R=os.path.expanduser('~/Movies/yt/ai-plays-snake/react/takes/'); V=os.path.expanduser('~/Movies/yt/ai-plays-snake/voice-ru/')
d=json.load(open(R+'state.json')); new=[]
for k in d:
    for t in d[k]:
        o=f"{V}{k}_{t['file']}.json"; print(k,t['file'],'from %.1f dur %.1f'%(t['offset'],t['dur']),'RESET' if t.get('reset') else '','' if os.path.exists(o) else 'NEW')
        if not t.get('reset') and not os.path.exists(o): new.append((k,t,o))
op=[f for _,_,fs in os.walk(R+'.open') for f in fs]; print('open now:',op)
p=pipeline('automatic-speech-recognition',model='openai/whisper-large-v3-turbo',torch_dtype=torch.float32,device='mps') if new else None
def dec(f,af,sr): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-af',af,'-ac','1','-ar',str(sr),'-f','f32le','-'],capture_output=True).stdout,dtype='float32')
for k,t,o in new:
    f=R+k+'/'+t['file']; a=dec(f,'anull',48000); dd=np.abs(np.diff(a)); w=2400; loc=np.sqrt(np.convolve(dd**2,np.ones(w)/w,'same'))+1e-6; j=np.where((dd>6*loc)&(dd>.0015))[0]+1
    s=[np.bincount(j%b,minlength=b).max()/max(1,len(j)) for b in (128,512)]
    e=subprocess.run(['ffmpeg','-nostdin','-hide_banner','-i',f,'-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr; lv=re.findall(r'  (?:I|Peak): +(-?[\d.]+)',e)[-2:]
    print('\n##',k,t['file'],'LUFS, peak',lv,'lost-block share %.2f %.2f (bad is over .15)'%tuple(s),'clipped',int((abs(a)>.99).sum()))
    b=dec(f,'highpass=f=80,loudnorm=I=-18',16000); W=[]
    for s0 in range(0,max(1,int(len(b)/16000)-4),22):
        c=b[s0*16000:(s0+28)*16000]
        for x in p({'raw':c.copy(),'sampling_rate':16000},return_timestamps='word',generate_kwargs=dict(language='russian',task='transcribe'))['chunks']:
            W.append((s0+x['timestamp'][0],x['text'].strip(),s0))
    out=[x for x in W if x[0]<x[2]+25 or x[2]+28>=len(b)/16000]; out=[x for i,x in enumerate(out) if x[2]==0 or x[0]>=x[2]+3]
    json.dump(out,open(o,'w'),ensure_ascii=False); print(' '.join('%s[%.0f]'%(x[1],x[0]+t['offset']) for x in out))
