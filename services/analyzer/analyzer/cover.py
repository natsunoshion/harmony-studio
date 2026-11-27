"""Recover cover artwork from embedded audio metadata without uploading audio."""
import base64,json,subprocess,urllib.request,urllib.parse
from pathlib import Path

def extract_cover(source: Path):
    info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(source)]))
    for stream in info.get('streams',[]):
        if stream.get('disposition',{}).get('attached_pic'):
            image=subprocess.check_output(['ffmpeg','-v','error','-i',str(source),'-map',f"0:{stream['index']}",'-frames:v','1','-f','image2pipe','-vcodec','png','-'])
            return 'data:image/png;base64,'+base64.b64encode(image).decode()
    comment=info.get('format',{}).get('tags',{}).get('comment','')
    if not comment.startswith("163 key(Don't modify):"):return None
    decoded=subprocess.run(['openssl','enc','-d','-aes-128-ecb','-K','2331346c6a6b5f215c5d2630553c2728'],input=base64.b64decode(comment.split(':',1)[1]),capture_output=True,check=True).stdout
    metadata=json.loads(decoded.decode().removeprefix('music:'))
    url=metadata.get('albumPic','').replace('http:','https:')
    parsed=urllib.parse.urlparse(url)
    if parsed.scheme!='https' or not (parsed.hostname or '').endswith('.music.126.net'):return None
    with urllib.request.urlopen(url,timeout=10) as response:
        image=response.read(8*1024*1024+1)
        if len(image)>8*1024*1024:raise ValueError('封面图片过大')
        mime=response.headers.get_content_type()
    if image.startswith(b'\xff\xd8\xff'):mime='image/jpeg'
    elif image.startswith(b'\x89PNG\r\n\x1a\n'):mime='image/png'
    elif image[:4]==b'RIFF' and image[8:12]==b'WEBP':mime='image/webp'
    else:return None
    return f'data:{mime};base64,'+base64.b64encode(image).decode()
