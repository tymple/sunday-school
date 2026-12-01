"""Report size, transparency and visible bounds for every master asset (read-only)."""
import sys, os
from PIL import Image
root = sys.argv[1]
for dp, _, fs in sorted(os.walk(root)):
    for f in sorted(fs):
        if f.startswith('.'): continue
        p = os.path.join(dp, f)
        try: im = Image.open(p)
        except Exception as e: print(p, 'ERR', e); continue
        im = im.convert('RGBA'); a = im.getchannel('A')
        w, h = im.size; hist = a.histogram(); n = w*h
        clear = hist[0]/n; opaque = hist[255]/n
        corners = [a.getpixel(c) for c in [(0,0),(w-1,0),(0,h-1),(w-1,h-1)]]
        print(f"{os.path.relpath(p, root):70s} {w}x{h} clear={clear:.0%} opaque={opaque:.0%} corners={corners} bbox={a.point(lambda v: 255 if v>16 else 0).getbbox()}")
