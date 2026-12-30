"""Puts the Good Hope logo and name on a finished picture.
usage: python add_logo.py picture.png result.png   (needs internet once, for the fonts)"""
import sys,os,pathlib,subprocess,tempfile
WORK=os.path.join(tempfile.gettempdir(),'good-hope-3d'); src,dst=sys.argv[1:3]
if not os.path.exists(src): src=os.path.join(WORK,'out',src)
if not os.path.exists(src): sys.exit('picture not found: '+sys.argv[1])
if os.path.exists(dst): sys.exit('already exists, choose another name: '+dst)
HEAD='''<!doctype html><meta charset=utf8><link rel=stylesheet href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display&display=block"><style>*{margin:0;box-sizing:border-box}body{width:3840px;height:2160px;overflow:hidden;position:relative;font-family:"DM Sans"}svg,img{position:absolute;left:0;top:0;width:3840px;height:2160px}.s{font-family:"DM Serif Display"}.u{font-family:"DM Sans"}</style>'''
def mark(x,y,s,a='#e8c9a5',c='#ffffff'):
    o=f'<g transform="translate({x},{y}) scale({s})">'
    for i in range(7):
        t=i*13; w0=15+i*4.2
        o+=f'<path d="M{-w0},{t+5+i*1.5} L0,{t} V{t+8.5} L{-w0-1.6},{t+13.5+i*1.5}Z" fill="{a}"/><path d="M{w0},{t+5+i*1.5} L0,{t} V{t+8.5} L{w0+1.6},{t+13.5+i*1.5}Z" fill="{c}"/>'
    return o+f'<path d="M-52,92 C-86,112 -40,134 6,132 C62,130 92,108 52,92 C76,108 44,122 4,123 C-40,124 -70,110 -52,92Z" fill="{a}"/></g>'
html=(HEAD+f'<img src="{pathlib.Path(src).resolve().as_uri()}">'+'''<svg viewBox="0 0 3840 2160"><defs><radialGradient id=g gradientUnits=userSpaceOnUse cx=0 cy=0 r=1 gradientTransform="translate(3840 -160) scale(2500 1500)"><stop offset=0.000 stop-color="#14201a" stop-opacity=0.600 /><stop offset=0.083 stop-color="#14201a" stop-opacity=0.588 /><stop offset=0.167 stop-color="#14201a" stop-opacity=0.556 /><stop offset=0.250 stop-color="#14201a" stop-opacity=0.506 /><stop offset=0.333 stop-color="#14201a" stop-opacity=0.444 /><stop offset=0.417 stop-color="#14201a" stop-opacity=0.374 /><stop offset=0.500 stop-color="#14201a" stop-opacity=0.300 /><stop offset=0.583 stop-color="#14201a" stop-opacity=0.226 /><stop offset=0.667 stop-color="#14201a" stop-opacity=0.156 /><stop offset=0.750 stop-color="#14201a" stop-opacity=0.094 /><stop offset=0.833 stop-color="#14201a" stop-opacity=0.044 /><stop offset=0.917 stop-color="#14201a" stop-opacity=0.012 /><stop offset=1.000 stop-color="#14201a" stop-opacity=0.000 /></radialGradient></defs>
<rect width=3840 height=2160 fill="url(#g)"/>'''+mark(3390,92,1.65)+'''
<g text-anchor=middle><text class=s x=3390 y=458 font-size=150 fill="#fff">Good Hope</text>
<text class=u x=3397 y=554 font-size=48 font-weight=600 letter-spacing=14 fill="#e8c9a5">LUXURY FLATS</text>
<text class=u x=3390 y=620 font-size=36 letter-spacing=2 fill="#fff" fill-opacity=.9>Own your own dream</text></g></svg><script>document.fonts.load('150px "DM Serif Display"').then(()=>document.fonts.ready).then(()=>document.title='fonts '+document.fonts.size)</script>''')
page=os.path.join(WORK,'logo.html'); open(page,'w',encoding='utf8').write(html)
subprocess.run([r'C:\Program Files\Google\Chrome\Application\chrome.exe','--headless','--disable-gpu','--hide-scrollbars','--allow-file-access-from-files','--user-data-dir='+os.path.join(WORK,'proflogo'),'--window-size=3840,2160','--timeout=20000','--screenshot='+os.path.abspath(dst),pathlib.Path(page).as_uri()],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
print('saved' if os.path.exists(dst) else 'FAILED',dst)
