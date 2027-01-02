# 설치 화면 플러그인(tidyui.dll) 만들기: python build/setupui/make.py <나갈 폴더>
# installer.nsi 와 tidyui.c 에 나오는 글자만 담은 글꼴을 함께 넣는다. 문구를 바꾸면 다시 만들어야 새 글자가 보인다. 필요한 것: pip install ziglang fonttools brotli
import os, subprocess, sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(os.path.dirname(here)); out = os.path.abspath(sys.argv[1]); os.makedirs(out, exist_ok=True)
text = ''.join(map(chr, range(32, 127))) + '·'
for name in (os.path.join(root, 'build', 'installer.nsi'), os.path.join(here, 'tidyui.c')):
    with open(name, encoding='utf-8-sig') as f: text += f.read()
code = ''
for name, weight in (('regular', 430), ('bold', 640)):
    font = instancer.instantiateVariableFont(TTFont(os.path.join(root, 'app', 'ui', 'vendor', 'PretendardVariable.woff2')), {'wght': weight})
    have = font.getBestCmap(); lack = sorted({c for c in text if ord(c) >= 32 and ord(c) not in have}); assert not lack, f'글꼴에 없는 글자: {lack}'
    cut = subset.Subsetter(subset.Options(layout_features=['kern'], name_IDs=[1, 2, 4, 6], notdef_outline=True)); cut.populate(unicodes={ord(c) for c in text if ord(c) >= 32}); cut.subset(font)
    for r in font['name'].names: r.string = 'Regular' if r.nameID == 2 else f'NaviSetup{name}'  # PC에 깔린 글꼴과 이름이 겹치지 않게
    font['OS/2'].usWeightClass, font['OS/2'].fsSelection, font['head'].macStyle, font.flavor = 400, 0x40, 0, None
    path = os.path.join(out, name + '.ttf'); font.save(path)
    with open(path, 'rb') as f: data = f.read()
    code += f"const unsigned char font_{name}[] = {{{','.join(map(str, data))}}};\nconst int font_{name}_size = {len(data)};\n"
with open(os.path.join(out, 'fonts.c'), 'w') as f: f.write(code)
subprocess.run([sys.executable, '-m', 'ziglang', 'cc', '-target', 'x86-windows-gnu', '-O2', '-s', '-shared', '-w', os.path.join(here, 'tidyui.c'), os.path.join(out, 'fonts.c'), '-lgdiplus', '-lgdi32', '-luser32', '-o', os.path.join(out, 'tidyui.dll')], check=True)
print('tidyui.dll', os.path.getsize(os.path.join(out, 'tidyui.dll')))
