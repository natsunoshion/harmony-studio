"""Portable project archive: editable JSON and original audio, with no external paths."""
import io
import json
import re
import zipfile

AUDIO = re.compile(r'audio/original\.(mp3|wav|flac|m4a)')
LIMIT = 512 * 1024 * 1024

def pack_project(folder):
    project = json.loads((folder / 'project.json').read_text())
    audio = project['meta']['audioFile']
    if not AUDIO.fullmatch(audio):
        raise ValueError('工程音频路径无效')
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr('project.json', json.dumps(project, ensure_ascii=False, indent=2))
        archive.write(folder / audio, audio)
    stream.seek(0)
    return stream

def unpack_project(file):
    with zipfile.ZipFile(file) as archive:
        entries = archive.infolist()
        if len(entries) != 2 or sum(e.file_size for e in entries) > LIMIT:
            raise ValueError('工程包内容或大小无效')
        project = json.loads(archive.read('project.json'))
        if project.get('version') != 1:
            raise ValueError('不支持此工程版本')
        for field in ['grid', 'meta', 'videoSettings']:
            if not isinstance(project.get(field), dict):
                raise ValueError('工程配置不完整')
        for field in ['chords', 'keyRegions', 'sections', 'annotations']:
            if not isinstance(project.get(field), list):
                raise ValueError('工程配置不完整')
        audio = project['meta'].get('audioFile', '')
        if not AUDIO.fullmatch(audio) or sorted(e.filename for e in entries) != sorted(['project.json', audio]):
            raise ValueError('工程音频路径无效')
        return project, archive.read(audio)
