from pathlib import Path
from fastapi.testclient import TestClient
import importlib
module = importlib.import_module("analyzer.app")


def test_import_peaks_save_and_audio(tmp_path, monkeypatch):
    monkeypatch.setattr(module, "ROOT", tmp_path)
    client = TestClient(module.app)
    fixture = Path(__file__).resolve().parents[2] / ".cache/fixtures/Harmony Study.wav"
    with fixture.open("rb") as f:
        r = client.post("/projects/import", files={"file": ("study.wav", f, "audio/wav")})
    assert r.status_code == 200
    project = r.json()
    id = project["id"]
    assert project["meta"]["durationSec"] == 32
    peaks = client.post(f"/projects/{id}/peaks").json()
    assert len(peaks["levels"]) == 4
    assert len(peaks["levels"][0]["min"]) > 0
    assert client.get(f"/projects/{id}/audio", headers={"Range": "bytes=0-99"}).status_code == 206
    project["meta"]["title"] = "Edited"
    assert client.put(f"/projects/{id}", json=project).status_code == 200
    assert client.get(f"/projects/{id}").json()["meta"]["title"] == "Edited"
    assert client.get("/projects/not-a-uuid").status_code == 400
    project["meta"]["audioFile"] = "../../secret"
    assert client.put(f"/projects/{id}", json=project).status_code == 400


def test_portable_project_roundtrip_and_unsafe_archive(tmp_path, monkeypatch):
    import io, json, zipfile
    monkeypatch.setattr(module, 'ROOT', tmp_path)
    client=TestClient(module.app)
    fixture=Path(__file__).resolve().parents[2]/'.cache/fixtures/Harmony Study.wav'
    with fixture.open('rb') as audio:
        p=client.post('/projects/import',files={'file':('study.wav',audio,'audio/wav')}).json()
    p['chords']=[{'id':'manual','start':1,'end':4,'symbol':'Fmaj7','source':'manual'}]
    p['annotations']=[{'id':'note','start':1,'end':4,'kind':'custom','text':'转调后的主和弦','source':'manual','targetChordId':'manual'}]
    p['videoSettings']['scoreCues']=[{'id':'row','sheetId':'page','start':3,'top':10,'bottom':20}]
    client.put(f"/projects/{p['id']}",json=p)
    package=client.get(f"/projects/{p['id']}/export")
    assert package.status_code==200
    result=client.post('/projects/open',files={'file':('study.harmony',package.content,'application/zip')})
    assert result.status_code==200, result.text
    restored=result.json()
    assert restored['id']!=p['id']
    assert {**restored,'id':p['id']}==p
    assert (tmp_path/restored['id']/restored['meta']['audioFile']).read_bytes()==fixture.read_bytes()
    malicious=io.BytesIO()
    p['meta']['audioFile']='../escape.wav'
    with zipfile.ZipFile(malicious,'w') as z:
        z.writestr('project.json',json.dumps(p));z.writestr('../escape.wav',b'bad')
    count=len(list(tmp_path.iterdir()))
    assert client.post('/projects/open',files={'file':('bad.harmony',malicious.getvalue(),'application/zip')}).status_code==422
    assert len(list(tmp_path.iterdir()))==count
