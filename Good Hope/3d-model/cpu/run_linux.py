"""Local render runner: serves rt/ on 127.0.0.1, opens a headless Chrome page (Linux, no graphics card needed), saves what it posts, stops it when done.
usage: python run.py page.html?query [timeout_s] [port]"""
import sys,os,subprocess,threading,time,http.server,urllib.parse,tempfile
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); RT=os.path.join(ROOT,'rt'); WORK=os.environ.get('GH_WORK','/tmp/good-hope-3d'); OUT=os.path.join(WORK,'out'); os.makedirs(OUT,exist_ok=True)
page=sys.argv[1]; tmo=float(sys.argv[2]) if len(sys.argv)>2 else 60; port=int(sys.argv[3]) if len(sys.argv)>3 else 5321
done=threading.Event(); t0=time.time()
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a,directory=RT,**k)
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.js':'text/javascript','.mjs':'text/javascript','.wgsl':'text/plain'}
    def log_message(s,*a): pass
    def end_headers(s): s.send_header('Cache-Control','no-store'); super().end_headers()
    def do_GET(s):
        u=urllib.parse.urlparse(s.path)
        if u.path.startswith('/out/'):
            p=os.path.join(OUT,os.path.basename(u.path))
            if not os.path.exists(p): s.send_error(404); return
            s.send_response(200); s.send_header('Content-Length',str(os.path.getsize(p))); s.end_headers()
            with open(p,'rb') as f:
                while (b:=f.read(1<<20)): s.wfile.write(b)
            return
        super().do_GET()
    def do_POST(s):
        u=urllib.parse.urlparse(s.path); q=urllib.parse.parse_qs(u.query); n=int(s.headers.get('Content-Length',0)); 
        if u.path=='/save':
            nm=os.path.basename(q['name'][0]); left=n
            with open(os.path.join(OUT,nm),'ab' if q.get('append') else 'wb') as f:
                while left>0:
                    b=s.rfile.read(min(left,1<<20)); left-=len(b); f.write(b)
        else:
            b=s.rfile.read(n).decode('utf8','replace')
            if u.path=='/log': print(f'[{time.time()-t0:6.1f}s] {b}',flush=True)
            if u.path=='/done': print(f'[{time.time()-t0:6.1f}s] DONE {b}',flush=True); done.set()
        s.send_response(200); s.send_header('Content-Length','0'); s.end_headers()
srv=http.server.ThreadingHTTPServer(('127.0.0.1',port),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
prof=os.path.join(WORK,f'prof{port}')
p=subprocess.Popen(['/opt/pw-browsers/chromium','--no-sandbox','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader','--use-angle=swiftshader','--headless=new','--enable-unsafe-webgpu','--force_high_performance_gpu','--no-first-run','--no-default-browser-check','--disable-extensions','--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-gpu-watchdog','--enable-dawn-features=disable_robustness','--js-flags=--max-old-space-size=6000',f'--user-data-dir={prof}','--window-size=800,600',f'http://127.0.0.1:{port}/{page}'],stdout=subprocess.DEVNULL,stderr=open(os.path.join(WORK,f'chrome{port}.log'),'w'))
ok=done.wait(tmo)
if not ok: print('TIMEOUT',tmo)
p.kill()
srv.shutdown(); print('Files are in',OUT); sys.exit(0 if ok else 1)
