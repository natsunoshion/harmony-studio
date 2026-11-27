"""Extract vector score pages and grand-staff systems without rasterizing notation."""
import base64
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
import xml.etree.ElementTree as ET

LINE = re.compile(r'M\s+([\d.+-]+)\s+([\d.+-]+)\s+L\s+([\d.+-]+)\s+([\d.+-]+)\s*')

def transformed_points(element, points):
    match=re.fullmatch(r'matrix\(([^)]+)\)',element.get('transform',''))
    if not match:return points
    a,b,c,d,e,f=map(float,re.split(r'[,\s]+',match[1].strip()))
    return [(a*x+c*y+e,b*x+d*y+f) for x,y in points]

def score_systems(svg: str):
    root = ET.fromstring(svg)
    _, _, width, height = map(float, root.attrib['viewBox'].split())
    lines = []
    for element in root.iter():
        match = LINE.fullmatch(element.get('d', ''))
        if match and element.get('stroke'):
            x,y,xx,yy=map(float, match.groups())
            first,last=transformed_points(element,[(x,y),(xx,yy)])
            lines.append((*first,*last))
    ys = sorted(set(round(y, 2) for x, y, xx, yy in lines if abs(y-yy) < .1 and abs(xx-x) > width*.45))
    staffs = []
    i = 0
    while i+4 < len(ys):
        group = ys[i:i+5]
        gaps = [b-a for a,b in zip(group,group[1:])]
        if max(gaps)-min(gaps) < .2 and 1 < min(gaps) < 12:
            staffs.append((group[0],group[-1]));i += 5
        else:i += 1
    systems = []
    i = 0
    while i < len(staffs):
        top,bottom = staffs[i]
        # Paired staves connected by a continuous barline form a piano system.
        if i+1 < len(staffs):
            next_bottom = staffs[i+1][1]
            connected = any(abs(x-xx)<.2 and min(y,yy)<=top+1 and max(y,yy)>=next_bottom-1 for x,y,xx,yy in lines)
            if connected:bottom=next_bottom;i+=1
        xs=sorted(x for x,y,xx,yy in lines if abs(x-xx)<.2 and min(y,yy)<=top+1 and max(y,yy)>=bottom-1)
        unique=[]
        for x in xs:
            if not unique or x-unique[-1]>3:unique.append(x)
        systems.append({'top':top,'bottom':bottom,'bars':max(1,len(unique)-1)})
        i+=1
    # Native path bounds let us trim empty paper without losing slurs/ledger lines.
    ink=[]
    slurs=[]
    for element in root.iter():
        d=element.get('d','')
        if not d or re.search(r'[AHVahv]',d):continue
        values=list(map(float,re.findall(r'-?\d+(?:\.\d+)?',d)))
        if len(values)<4 or len(values)%2:continue
        points=transformed_points(element,list(zip(values[::2],values[1::2])))
        xx,yy=zip(*points)
        box=(min(xx),min(yy),max(xx),max(yy))
        ink.append(box)
        # Long curved paths belong to the system where their endpoint starts.
        # Control points can extend above the midpoint between two systems.
        if 'C' in d and box[2]-box[0]>width*.2:
            slurs.append((box,points[0][1]))
    horizontal=[(min(x,xx),max(x,xx)) for x,y,xx,yy in lines if abs(y-yy)<.1 and abs(xx-x)>width*.45]
    left=max(0,min((a for a,b in horizontal),default=0)-14)/width*100
    right=min(width,max((b for a,b in horizontal),default=width)+6)/width*100
    bounds=[]
    for i,system in enumerate(systems):
        upper=(systems[i-1]['bottom']+system['top'])/2+1 if i else 0
        lower=(system['bottom']+systems[i+1]['top'])/2-1 if i+1<len(systems) else height
        upper=max(upper,system['top']-70)
        lower=min(lower,system['bottom']+27)
        row_ink=[b for b in ink if b[1]>=upper and b[3]<=lower]
        top=max(upper,min((b[1] for b in row_ink),default=system['top'])-5)
        bottom=min(lower,max((b[3] for b in row_ink),default=system['bottom'])+5)
        for box,anchor in slurs:
            if upper<=anchor<=lower:
                top=min(top,max(0,box[1]-5))
                bottom=max(bottom,min(height,box[3]+5))
        staff_left=min((x for x,y,xx,yy in lines if abs(y-yy)<.1 and abs(xx-x)>width*.45 and system['top']-.2<=y<=system['bottom']+.2),default=left*width/100+14)
        braces=[b for b in ink if b[0]>=staff_left-20 and b[2]<=staff_left+1 and abs(b[1]-system['top'])<4 and abs(b[3]-system['bottom'])<4]
        anchor_x=min((b[0] for b in braces),default=staff_left-8)
        anchor_y=(system['top']+system['bottom'])/2
        bounds.append({'anchorX':anchor_x/width*100,'anchorY':anchor_y/height*100,'top':top/height*100,'bottom':bottom/height*100,'left':left,'right':right,'bars':system['bars']})
    return width/height, bounds or [{'top':0,'bottom':100,'bars':4}]

def _find_bin(name: str) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    for prefix in ("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"):
        candidate = Path(prefix) / name
        if candidate.is_file():
            return str(candidate)
    return None

def extract_score(data: bytes):
    pdftocairo = _find_bin('pdftocairo')
    pdfinfo = _find_bin('pdfinfo')
    if not pdftocairo or not pdfinfo:
        raise ValueError('PDF 导入需要 Poppler（pdftocairo、pdfinfo）')
    with tempfile.TemporaryDirectory(prefix='harmony-score-') as temp:
        folder=Path(temp);source=folder/'score.pdf';source.write_bytes(data)
        info=subprocess.run([pdfinfo,str(source)],capture_output=True,text=True,check=True,timeout=20).stdout
        count=int(re.search(r'^Pages:\s+(\d+)',info,re.M)[1])
        if count>32:raise ValueError('请分批导入，每次最多 32 页')
        sheets=[];segments=[]
        for page in range(1,count+1):
            target=folder/f'page-{page}.svg'
            subprocess.run([pdftocairo,'-f',str(page),'-l',str(page),'-svg',str(source),str(target)],check=True,capture_output=True,timeout=30)
            svg=target.read_text();aspect,systems=score_systems(svg)
            sheet_id=f'pdf-{page}'
            sheets.append({'id':sheet_id,'image':'data:image/svg+xml;base64,'+base64.b64encode(svg.encode()).decode(),'aspect':aspect})
            segments.extend({'sheetId':sheet_id,**system} for system in systems)
        return {'sheets':sheets,'segments':segments}
