from analyzer.score import score_systems

def test_grand_staff_systems_and_double_barlines():
    paths=[]
    for top in [100,250]:
        for base in [top,top+45]:
            for line in range(5):
                y=base+line*4
                paths.append(f'<path stroke="black" d="M 30 {y} L 570 {y} "/>')
        for x in [30,165,300,435,568,570]:
            paths.append(f'<path stroke="black" d="M {x} {top} L {x} {top+61} "/>')
    svg='<svg viewBox="0 0 600 800">'+''.join(paths)+'</svg>'
    aspect,systems=score_systems(svg)
    assert aspect==.75
    assert len(systems)==2
    assert [s['bars'] for s in systems]==[4,4]
    assert systems[0]['bottom']<systems[1]['top']
    assert systems[0]['anchorY'] == 130.5 / 800 * 100
    assert systems[1]['anchorY'] == 280.5 / 800 * 100
    assert systems[0]['anchorX'] == systems[1]['anchorX']

def test_image_only_pdf_page_keeps_whole_page():
    _,systems=score_systems('<svg viewBox="0 0 600 800"><image width="600" height="800"/></svg>')
    assert systems==[{'top':0,'bottom':100,'bars':4}]


def test_transformed_staff_positions():
    paths=[]
    for base in [100,145]:
        for line in range(5):
            y=base+line*4
            paths.append(f'<path stroke="black" d="M 630 {y} L 1170 {y} " transform="matrix(1,0,0,1,-600,0)"/>')
    paths.append('<path stroke="black" d="M 630 100 L 630 161 " transform="matrix(1,0,0,1,-600,0)"/>')
    _,systems=score_systems('<svg viewBox="0 0 600 800">'+''.join(paths)+'</svg>')
    assert len(systems)==1
    assert 0 <= systems[0]['left'] < 10
    assert 90 < systems[0]['right'] <= 100


def test_slur_crossing_midpoint_is_not_cropped():
    paths=[]
    for top in [100,250]:
        for base in [top,top+45]:
            for line in range(5):
                y=base+line*4
                paths.append(f'<path stroke="black" d="M 30 {y} L 570 {y} "/>')
        paths.append(f'<path stroke="black" d="M 30 {top} L 30 {top+61} "/>')
    paths.append('<path d="M 60 240 C 160 195 450 200 550 241 L 550 242 C 450 201 160 196 60 241 Z"/>')
    _,systems=score_systems('<svg viewBox="0 0 600 800">'+''.join(paths)+'</svg>')
    assert systems[1]['anchorY'] == 280.5 / 800 * 100
    assert systems[1]['top']*8 <= 190
    assert systems[0]['bottom']*8 < 190
