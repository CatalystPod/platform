#!/bin/sh
# PNG renders -> WebP at full and 960 px width. images.sh <python> <render dir> <out dir>
"$1" - "$2" "$3" <<'P'
import sys,glob,os
from PIL import Image
CROP={'detail-tanks':(696,180,2000,1049)}  # leaves out a window that reflects a studio light
for f in sorted(glob.glob(sys.argv[1]+'/*.png')):
    n=os.path.basename(f)[:-4]
    if n=='sheet': continue
    i=Image.open(f).convert('RGB'); i=i.crop(CROP[n]) if n in CROP and i.width==2000 else i; i.save(f'{sys.argv[2]}/{n}.webp',quality=84,method=6)
    j=i.resize((960,round(960*i.height/i.width)),Image.LANCZOS) if i.width>960 else i; j.save(f'{sys.argv[2]}/{n}-s.webp',quality=80,method=6)
P
