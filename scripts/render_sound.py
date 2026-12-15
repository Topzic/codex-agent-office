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

def render(r):
    global model
    if r['source']=='stable':
        if model is None:
            from stable_audio_3 import StableAudioModel
            model = StableAudioModel.from_pretrained('small-sfx')
        audio = model.generate(prompt=r['prompt'],duration=r['duration'],seed=r['seed'])
        samples = audio[0].float().cpu().numpy()
        if np.any(np.abs(samples)>=1):
            raise ValueError('Generation clipped. Retry with another seed.')
        x = signal.resample_poly(samples.mean(axis=0), rate, model.model_config['sample_rate'])
    elif r['source']=='synth':
        x = synth(r)
    else:
        x, sr = sf.read(bank/(r['source']+'.wav'))
        assert sr==rate and x.ndim==1 and len(x)<=rate*5
        if 'step' in r:
            onset = [.08,.51,.911,1.33,1.725,2.14,2.547,3.01][r['step']]
            start = round(onset*rate)
            x = x[start:start+round(.31*rate)]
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
