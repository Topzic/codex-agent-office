"""One offline batch. Only the host chooses the input and output directories."""
import json, sys, subprocess
from pathlib import Path
import numpy as np
import scipy.signal as signal
import soundfile as sf
import imageio_ffmpeg

rate = 48000
bank, output = map(Path, sys.argv[1:])
batch = json.load(sys.stdin)
model = None
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

def synth(r):
    rng = np.random.default_rng(r['seed'])
    t = np.arange(rate * 2) / rate
    x = np.zeros_like(t)
    for j, hz in enumerate(r['notes']):
        u = np.maximum(0, t - j * r['spacing'])
        phase = 2*np.pi*hz*(u + .003*(1-np.exp(-36*u)))
        env = np.minimum(u/.009, 1)*np.exp(-r['decay']*u)
        x += .84**j * env * (np.sin(phase)+.19*np.sin(2.01*phase)+.06*rng.normal(size=len(u)))
    return x[:int(rate * min(2, (len(r['notes'])-1)*r['spacing']+5/r['decay']))]

# Game vocal gestures: start time, length, pitch contour in Hz and breath level.
gestures = ["rumble","huff-pair","warning","bark","snarl","huff","snort-grunt","snort-pair","inquiry","grunt","squeal","double-grunt"]
phrases = [
[(0,.95,[88,79,62,53],.47)],
[(0,.33,[100,77,66],1.4),(.38,.72,[106,85,67,48],.47)],
[(0,.7,[92,123,84,62,55],.59)],
[(0,.45,[105,160,128,84,58],.88)],
[(0,.55,[65,77,96,132,99],.52)],
[(0,.36,[113,90,60],1.6)],
[(0,.31,[146,111,87],1.25),(.29,.46,[153,110,79],.25)],
[(0,.31,[105,143,107],1.1),(.37,.48,[169,130,89],.94)],
[(0,.33,[101,121,181,155],.26),(.36,.2,[170,209,170],1.5)],
[(0,.42,[159,138,108,70],.38)],
[(0,.48,[134,152,211,369,305],.31)],
[(0,.18,[143,121,84],.46),(.205,.225,[161,135,89],.44)]]

def creature(r):
    rng = np.random.default_rng(r['seed'])
    index = gestures.index(r['gesture'])
    chest = index < 6

    def band(x, low, high):
        return signal.sosfilt(signal.butter(2, [low, high], fs=rate, btype='bandpass', output='sos'), x)

    def norm(x):
        return x / max(1e-7, x.std())

    # Offset into the original reel so each cue is reproducible on its own.
    for i, phrase in enumerate(phrases[:index]):
        for _, duration, _, _ in phrase:
            rng.normal(size=round(rate * duration) * (5 if i < 6 else 6))

    def call(duration, contour, air, part):
        n = round(duration * rate)
        u = np.arange(n) / rate / duration
        def noise(lo, hi):
            return norm(band(rng.normal(size=n), lo, hi))
        pitch = np.interp(u, np.linspace(0, 1, len(contour)), contour)
        pitch *= 1 + .062 * noise(8, 40) + .037 * noise(45, 240)
        ph = np.cumsum(pitch) * 2 * np.pi / rate
        pulse = np.exp(3.4 * (np.cos(ph)-1)) * (1 + .36*np.sin(.51*ph) + .2*noise(40,100))
        wind = noise(180,3800)
        x = norm(pulse) + (.22 + .11*np.cos(ph))*wind
        form = [(140,360),(450,730),(900,1350)] if chest else [(310,570),(780,1120),(1450,1960)]
        y = .62*norm(band(x,65,1800)) + sum(v*norm(band(x,a,b)) for v,(a,b) in zip([.89,.42,.21],form))
        y = norm(y) + air*r['breath']*norm(band(wind,*form[1]) + .38*wind)*(1+.36*np.sin(.45*ph))
        if chest and r.get('textures'):
            bed, sr = sf.read(bank/(r['textures'][part]+'.wav'))
            if sr != rate or bed.shape != (n,):
                raise ValueError('Invalid texture')
            y += bed * 16 * r['textureMix']
        elif not chest:
            y += .48*noise(1000,3900)*np.exp(-8*u)*np.sin(.55*ph)
        env = np.interp(u,[0,.055,.22,.56,.8,1],[0,.74,1,.75,.53,0])*(1+.12*noise(4,23))
        return norm(np.tanh(y*.38)*env)*.085

    phrase = phrases[index]
    y = np.zeros(round(rate * max(at+d for at,d,_,_ in phrase)))
    for part, (at, duration, contour, air) in enumerate(phrase):
        start = round(rate*at)
        v = call(duration, contour, air, part)
        y[start:start+len(v)] += v
    y = norm(band(y,55,4200 if chest else 6000))*.072
    return y*np.minimum(1,np.arange(len(y))[::-1]/800)

def render(r):
    global model
    if r['source']=='stable':
        if model is None:
            from stable_audio_3 import StableAudioModel
            model = StableAudioModel.from_pretrained('small-sfx')
        for attempt in range(5):
            # Decode in floating point before the model wrapper clamps its output.
            import torch
            with torch.inference_mode():
                latent = model.generate(prompt=r['prompt'],duration=r['duration'],seed=(r['seed']+attempt)%2147483647,return_latents=True)
                decoder = model.model.pretransform
                audio = decoder.decode(latent.to(next(decoder.parameters()).dtype),chunked=False)
                samples = audio[0,:,:int(model.model.sample_rate*r['duration'])].float().cpu().numpy()
            if np.isfinite(samples).all() and np.std(samples)>.0001:
                samples *= min(1., .90/np.max(np.abs(samples)))
                break
        else:
            raise ValueError('Generation clipped. Retry with another seed.')
        if attempt:
            (output/(str(i)+'.seed')).write_text(str((r['seed']+attempt)%2147483647))
        x = signal.resample_poly(samples.mean(axis=0), rate, model.model_config['sample_rate'])
    elif r['source']=='creature':
        x = creature(r)
    elif r['source']=='synth':
        x = synth(r)
    else:
        x, sr = sf.read(bank/(r['source']+'.wav'))
        assert sr==rate and x.ndim==1 and len(x)<=rate*5
        if 'step' in r:
            onset = [.08,.51,.911,1.33,1.725,2.14,2.547,3.01][r['step']]
            start = round(onset*rate)
            x = x[start:start+round(.31*rate)]
    if r.get('trim'):
        length=round(rate*r['trim'])
        energy=np.convolve((x[:len(x)//480*480].reshape(-1,480)**2).mean(axis=1),np.ones(3),mode='same')
        onset=max(0,int(np.argmax(energy>energy.max()*.012))-2)*480
        x=x[min(onset,max(0,len(x)-length)):][:length]
    if r['pitch']!=0:
        x = signal.resample_poly(x, 1000, round(1000*2**(r['pitch']/12)))
    if r['cutoff']:
        x = signal.sosfilt(signal.butter(3,[55,r['cutoff']],btype='bandpass',fs=rate,output='sos'),x)
    if not np.isfinite(x).all() or np.std(x)<.00001:
        raise ValueError('Empty audio. Choose another recipe.')
    if r['source'] in ('stable','synth'):
        x *= min(.064/np.std(x), .77/np.max(abs(x)))
    x *= 10**(r['gain']/20)
    if np.max(abs(x))>.91:
        x *= .91/np.max(abs(x))
    fade = np.arange(len(x))/rate
    if r['source'] in ('stable','synth') or r['pitch'] or r['cutoff']:
        x *= np.minimum(1,fade/.004)*np.minimum(1,fade[::-1]/.035)
    return x

for i,recipe in enumerate(batch):
    samples = render(recipe)
    path = output/(str(i)+'.wav')
    subprocess.run([ffmpeg,'-nostdin','-loglevel','error','-f','f32le','-ar','48000','-ac','1','-i','pipe:0','-c:a','pcm_s24le',str(path)],input=samples.astype('<f4').tobytes(),check=True)
    check,sr = sf.read(path)
    if sr!=rate or check.ndim!=1 or np.max(abs(check))>.92 or np.std(check)<.00001:
        raise ValueError('Invalid WAV output')
