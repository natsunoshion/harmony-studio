import asyncio
import json
import os
import shutil
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Literal
import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field

ROOT = Path(os.environ.get("HARMONY_PROJECTS_DIR", str(Path.home() / "Music/HarmonyStudio")))
app = FastAPI(title="Harmony Studio Analyzer")
app.add_middleware(CORSMiddleware, allow_origins=["http://127.0.0.1:1420", "http://localhost:1420", "tauri://localhost", "http://tauri.localhost"], allow_methods=["GET", "POST", "PUT"], allow_headers=["Content-Type"])
jobs: dict[str, list[dict]] = {}
running: set[str] = set()
lock = threading.Lock()

def folder(id: str) -> Path:
    try:
        uuid.UUID(id)
    except ValueError:
        raise HTTPException(400, "Invalid project ID")
    p = ROOT / id
    if not p.is_dir():
        raise HTTPException(404, "Project not found")
    return p

def atomic(path: Path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False))
    temp.replace(path)

@app.get("/health")
def health():
    return {"status": "ok", "milestone": "M2a"}

@app.get("/projects")
def projects():
    if not ROOT.exists():
        return []
    return [json.loads(p.read_text()) for p in sorted(ROOT.glob("*/project.json"), key=lambda p: p.stat().st_mtime, reverse=True)]

@app.post("/projects/import")
def import_audio(file: UploadFile):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in {".mp3", ".wav", ".flac", ".m4a"}:
        raise HTTPException(400, "Unsupported audio format")
    id = str(uuid.uuid4())
    p = ROOT / id
    (p / "audio").mkdir(parents=True)
    (p / "cache").mkdir()
    try:
        original = p / f"audio/original{ext}"
        with original.open("wb") as out:
            shutil.copyfileobj(file.file, out)
        decoded = p / "cache/playback.wav"
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(original), "-ar", "44100", "-ac", "2", str(decoded)], check=True, capture_output=True)
        duration = sf.info(decoded).duration
        if duration <= 0:
            raise ValueError("Audio is empty")
        beats = np.arange(0, duration, .5).tolist()
        if len(beats) < 2:
            beats = [0, duration]
        project = {"id": id, "version": 1, "meta": {"title": Path(file.filename).stem, "durationSec": duration, "audioFile": f"audio/original{ext}"}, "grid": {"beats": beats, "downbeats": beats[::4], "beatsPerBar": 4, "bpm": 120}, "keyRegions": [{"id": str(uuid.uuid4()), "start": 0, "tonic": "C", "mode": "major"}], "sections": [], "chords": [], "annotations": [], "videoSettings": {"layout": "standard"}}
        try:
            from .cover import extract_cover
            cover=extract_cover(original)
            if cover:project['videoSettings']['coverImage']=cover
        except Exception:
            pass  # Artwork lookup must not prevent local audio import.
        atomic(p / "project.json", project)
        make_peaks(id)
        return project
    except Exception as exc:
        shutil.rmtree(p)
        raise HTTPException(422, f"Cannot decode audio: {exc}")

@app.get("/projects/{id}/export")
def export_project(id: str):
    from .project_archive import pack_project
    return StreamingResponse(pack_project(folder(id)), media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{id}.harmony"'})

@app.post("/projects/open")
def open_project_archive(file: UploadFile):
    from .project_archive import unpack_project
    p = None
    try:
        project, data = unpack_project(file.file)
        id = str(uuid.uuid4())
        p = ROOT / id
        (p / "audio").mkdir(parents=True)
        (p / "cache").mkdir()
        original = p / project["meta"]["audioFile"]
        original.write_bytes(data)
        subprocess.run(["ffmpeg", "-v", "error", "-i", str(original), "-ar", "44100", "-ac", "2", str(p / "cache/playback.wav")], check=True, capture_output=True)
        duration = sf.info(p / "cache/playback.wav").duration
        if abs(duration - project["meta"]["durationSec"]) > .1:
            raise ValueError("音频时长与工程不一致")
        project["id"] = id
        atomic(p / "project.json", project)
        make_peaks(id)
        return project
    except Exception as exc:
        if p and p.exists():
            shutil.rmtree(p)
        raise HTTPException(422, f"无法打开工程：{exc}")

@app.get("/projects/{id}")
def get_project(id: str):
    return json.loads((folder(id) / "project.json").read_text())

@app.put("/projects/{id}")
def save_project(id: str, project: dict):
    p = folder(id)
    if project.get("id") != id or project.get("version") != 1:
        raise HTTPException(400, "Invalid project")
    previous = json.loads((p / "project.json").read_text())
    if project.get("meta", {}).get("audioFile") != previous["meta"]["audioFile"]:
        raise HTTPException(400, "Audio path cannot be changed")
    atomic(p / "project.json", project)
    return {"saved": True}

@app.get("/projects/{id}/audio")
def audio(id: str):
    return FileResponse(folder(id) / "cache/playback.wav", media_type="audio/wav")

@app.post("/projects/{id}/peaks")
def make_peaks(id: str):
    p = folder(id)
    cached = p / "cache/peaks.json"
    if cached.exists():
        return json.loads(cached.read_text())
    signal, sr = sf.read(p / "cache/playback.wav", always_2d=True)
    mono = signal.mean(axis=1)
    levels = []
    for size in [256, 1024, 4096, 16384]:
        padded = np.pad(mono, (0, (-len(mono)) % size)).reshape(-1, size)
        levels.append({"samplesPerPeak": size, "min": padded.min(axis=1).round(4).tolist(), "max": padded.max(axis=1).round(4).tolist()})
    result = {"sampleRate": sr, "levels": levels}
    atomic(cached, result)
    return result

class AnalysisRequest(BaseModel):
    steps: list[Literal["beats"]] = Field(default_factory=lambda: ["beats"])

def beat_job(id: str):
    events = jobs[id]
    try:
        p = folder(id)
        cached = p / "cache/beats.json"
        events.append({"step": "beats", "progress": .05, "status": "running", "message": "Loading Beat This model"})
        if cached.exists():
            grid = json.loads(cached.read_text())
        else:
            import torch
            from beat_this.inference import File2Beats
            device = "mps" if torch.backends.mps.is_available() else "cpu"
            events.append({"step": "beats", "progress": .2, "status": "running", "message": "Detecting beats and downbeats"})
            try:
                model = File2Beats(checkpoint_path="final0", device=device, dbn=False)
                beats, downbeats = model(str(p / "cache/playback.wav"))
            except Exception:
                if device == "cpu":
                    raise
                model = File2Beats(checkpoint_path="final0", device="cpu", dbn=False)
                beats, downbeats = model(str(p / "cache/playback.wav"))
            duration = sf.info(p / "cache/playback.wav").duration
            beats = np.asarray(beats)
            beats = beats[(beats >= 0) & (beats < duration)]
            if len(beats) < 2:
                raise ValueError("No reliable beat grid detected. Set a manual BPM.")
            downbeats = [float(beats[np.argmin(abs(beats - d))]) for d in downbeats if 0 <= d < duration]
            grid = {"beats": beats.tolist(), "downbeats": sorted(set(downbeats)), "beatsPerBar": 4, "bpm": round(float(60 / np.median(np.diff(beats))), 2)}
            atomic(cached, grid)
        events.append({"step": "beats", "progress": 1, "status": "complete", "partialResult": grid})
    except Exception as exc:
        events.append({"step": "beats", "progress": 0, "status": "error", "message": str(exc)})
    finally:
        with lock:
            running.discard(id)

@app.post("/projects/{id}/analyze")
def analyze(id: str, request: AnalysisRequest):
    folder(id)
    with lock:
        if id in running:
            raise HTTPException(409, "Analysis already running")
        running.add(id)
        jobs[id] = []
    threading.Thread(target=beat_job, args=(id,), daemon=True).start()
    return {"started": True}

@app.get("/projects/{id}/events")
def events(id: str):
    folder(id)
    async def stream():
        index = 0
        while True:
            current = jobs.get(id, [])
            while index < len(current):
                event = current[index]
                index += 1
                yield f"data: {json.dumps(event)}\n\n"
                if event["status"] in {"complete", "error"}:
                    return
            yield ": heartbeat\n\n"
            await asyncio.sleep(.5)
    return StreamingResponse(stream(), media_type="text/event-stream")


@app.get("/projects/{id}/energy")
def get_energy(id: str):
    p = folder(id) / "cache/energy.json"
    if not p.exists():
        raise HTTPException(404, "Energy not computed")
    return json.loads(p.read_text())


@app.post("/projects/{id}/energy")
def energy(id: str):
    from .energy import compute_energy
    p = folder(id)
    cached = p / "cache/energy.json"
    if cached.exists():
        result = json.loads(cached.read_text())
        if result.get("spectrumVersion") == 1:
            return result
    result = compute_energy(p / "cache/playback.wav")
    atomic(cached, result)
    return result

@app.post("/projects/{id}/score")
def import_score(id: str, file: UploadFile):
    folder(id)
    if not (file.filename or '').lower().endswith('.pdf'):
        raise HTTPException(400, '请选择 PDF 乐谱')
    from .score import extract_score
    try:
        data=file.file.read(20*1024*1024+1)
        if len(data)>20*1024*1024:raise ValueError('PDF 最大 20 MB')
        return extract_score(data)
    except Exception as exc:
        raise HTTPException(422, f'无法处理乐谱：{exc}')
