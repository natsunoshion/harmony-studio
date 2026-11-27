"""Run the pinned official SheetSage2 model locally on a selected 30-second clip."""
from pathlib import Path
import json,os,subprocess,time,platform,builtins,argparse
os.environ.setdefault('PYTORCH_ENABLE_MPS_FALLBACK','1')
import torch
from transformers import AutoModel
ROOT=Path(__file__).resolve().parents[1]
CACHE=ROOT/'.cache/sheetsage2'
parser=argparse.ArgumentParser()
parser.add_argument('--audio')
parser.add_argument('--full',action='store_true')
parser.add_argument('--out',default='docs/experiments/sheetsage2')
args=parser.parse_args()
OUT=ROOT/args.out
OUT.mkdir(parents=True,exist_ok=True)
log=(OUT/'inference.log').open('w',buffering=1)
def print(*args,**kwargs):
 builtins.print(*args,**kwargs)
 builtins.print(*args,file=log,flush=True)
source=Path(args.audio) if args.audio else next(p for p in (Path.home()/'Downloads').glob('40mP*instrumental*.mp3'))
clip=OUT/('audio-full.wav' if args.full else ('audio-30s.wav' if args.audio else 'karakuri-30s.wav'))
if not clip.exists():
 subprocess.run(['ffmpeg','-v','error','-nostdin','-i',str(source),* ([] if args.full else ['-t','30']),'-ac','2','-ar','48000','-y',str(clip)],check=True)
torch.set_num_threads(6)
device='mps' if torch.backends.mps.is_available() else 'cpu'
print(json.dumps({'stage':'loading','device':device,'torch':torch.__version__}),flush=True)
started=time.monotonic()
model=AutoModel.from_pretrained(str(CACHE/'model'),base_model_path=str(CACHE/'encoder'),trust_remote_code=True,local_files_only=True,torch_dtype=torch.float32,attn_implementation='sdpa').eval().to(device)
loaded=time.monotonic();print(json.dumps({'stage':'loaded','seconds':loaded-started}),flush=True)
def progress(event):print(json.dumps(event),flush=True)
with torch.inference_mode():
 result=model.transcribe(str(clip),output_dir=str(OUT/'prediction'),dtype='fp32',preset='default',prompts=('timestamp','downbeat_meter','structure','key','chord_full'),progress=progress)
if device=='mps':torch.mps.synchronize()
report={'model':'m-a-p/SheetSage2','revision':(CACHE/'model/revision.txt').read_text().strip(),'encoder_revision':model.config.base_model_revision,'device':device,'torch':torch.__version__,'platform':platform.platform(),'source':source.name,'start_sec':0,'duration_sec':float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nw=1:nk=1',str(clip)])),'load_seconds':loaded-started,'inference_seconds':time.monotonic()-loaded,'prompts':['timestamp','downbeat_meter','structure','key','chord_full'],'preset':'default','dtype':'float32','manual_correction':False}
(OUT/'run.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print(json.dumps(report,ensure_ascii=False),flush=True)
