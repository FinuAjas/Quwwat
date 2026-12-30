// CPU path tracer: same materials, light and camera maths as rt/*.wgsl, on Embree.
// usage: pt scene_dir out_prefix W H x0 y0 w h spp [seconds]
#include <embree4/rtcore.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <vector>
#include <string>
#include <thread>
#include <atomic>
#include <chrono>
#include <algorithm>
#include <xmmintrin.h>
#include <pmmintrin.h>
using u32=uint32_t; using namespace std; typedef float f;
struct V{f x,y,z; V():x(0),y(0),z(0){} explicit V(f a):x(a),y(a),z(a){} V(f a,f b,f c):x(a),y(b),z(c){} };
#define OP(o) static inline V operator o(V a,V b){return V(a.x o b.x,a.y o b.y,a.z o b.z);} static inline V operator o(V a,f b){return V(a.x o b,a.y o b,a.z o b);} static inline V operator o(f a,V b){return V(a o b.x,a o b.y,a o b.z);}
OP(+) OP(-) OP(*) OP(/)
static inline V& operator+=(V&a,V b){a=a+b;return a;} static inline V& operator*=(V&a,V b){a=a*b;return a;} static inline V& operator*=(V&a,f b){a=a*b;return a;} static inline V& operator/=(V&a,f b){a=a/b;return a;} static inline V operator-(V a){return V(-a.x,-a.y,-a.z);}
static inline f dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static inline V cross(V a,V b){return V(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);} static inline V norm(V a){return a/sqrtf(max(dot(a,a),1e-30f));}
static inline f sat(f x){return min(max(x,0.f),1.f);} static inline f mix(f a,f b,f t){return a+(b-a)*t;} static inline V mix(V a,V b,f t){return a+(b-a)*t;} static inline f mx3(V a){return max(a.x,max(a.y,a.z));}
static inline f sst(f a,f b,f x){f t=sat((x-a)/(b-a));return t*t*(3-2*t);} static inline f lum(V c){return .2126f*c.x+.7152f*c.y+.0722f*c.z;} static inline f fr(f x){return x-floorf(x);} static inline f sq(f x){return x*x;}
static const f PI=3.14159265359f; static const u32 NONE=~0u; static const f RZ0=10.3f,RZ1=17.3f;
static inline u32 pcg(u32 v){u32 s=v*747796405u+2891336453u,w=((s>>((s>>28)+4))^s)*277803737u;return(w>>22)^w;}
static inline u32 hc(u32 a,u32 b){return pcg(a^(b+0x9e3779b9u+(a<<6)+(a>>2)));}
static inline u32 h3(int x,int y,int z){u32 v=((u32)x*0x8da6b343u)^((u32)y*0xd8163841u)^((u32)z*0xcb1ab31fu);v=(v^(v>>16))*0x7feb352du;v=(v^(v>>15))*0x846ca68bu;return v^(v>>16);}
static inline f u2f(u32 x){return(f)(x>>8)*(1.f/16777216.f);} static inline f r3(int x,int y,int z){return u2f(h3(x,y,z));} static inline f r3f(V p){return r3((int)floorf(p.x),(int)floorf(p.y),(int)floorf(p.z));}
static inline f vnoise(V p){int x=(int)floorf(p.x),y=(int)floorf(p.y),z=(int)floorf(p.z);auto q=[](f t){return t*t*t*(t*(t*6-15)+10);};f a=q(p.x-x),b=q(p.y-y),c=q(p.z-z);
 f h[8];for(int k=0;k<8;k++)h[k]=r3(x+(k&1),y+((k>>1)&1),z+(k>>2));
 return mix(mix(mix(h[0],h[1],a),mix(h[2],h[3],a),b),mix(mix(h[4],h[5],a),mix(h[6],h[7],a),b),c);}
static f fbm(V p,int o){f s=0,a=.5f,n=0;for(int i=0;i<o;i++){s+=a*vnoise(p);n+=a;a*=.5f;p=p*2.03f+V(17.3f,9.1f,5.7f);}return s/n;}
static inline u32 rev(u32 x){x=__builtin_bswap32(x);x=((x>>4)&0x0f0f0f0f)|((x&0x0f0f0f0f)<<4);x=((x>>2)&0x33333333)|((x&0x33333333)<<2);return((x>>1)&0x55555555)|((x&0x55555555)<<1);}
static inline u32 lk(u32 v,u32 s){v+=s;v^=v*0x6c50b47cu;v^=v*0xb82f1e52u;v^=v*0xc7afe638u;v^=v*0x8d22f6e6u;return v;}
static inline u32 owen(u32 x,u32 s){return rev(lk(rev(x),s));} static inline u32 sobol1(u32 i){u32 y=0,c=0x80000000u;while(i){if(i&1)y^=c;c^=c>>1;i>>=1;}return y;}
struct Rng{u32 s,i,d; void n(f&a,f&b){u32 q=hc(s,d++);u32 k=owen(i,q);a=u2f(owen(rev(k),hc(q,1)));b=u2f(owen(sobol1(k),hc(q,2)));}};
struct B3{V a,b,c; V operator*(V v)const{return a*v.x+b*v.y+c*v.z;}};
static inline B3 basis(V n){f s=n.z>=0?1.f:-1.f,a=-1/(s+n.z),b=n.x*n.y*a;return{V(1+s*n.x*n.x*a,s*b,-s*n.x),V(b,s+n.y*n.y*a,-n.y),n};}
struct Mat{f base[3],rough,spec;u32 kind,pat;f emis,trans[3],bump;}; struct Mesh{u32 nt;vector<f> geo;vector<u32> att;RTCScene sc;}; struct Inst{f m[12];f tint[3],seed;u32 mesh;};
struct Par{f pos[3],focal,R[3],cx,U[3],cy,F[3],fog,sunDir[3],sunCos,sunE[3],clampB,clampPx,lamp;f maxB,envW,envH,bgW,bgH;};
static vector<Mat> mats;static vector<Mesh> meshes;static vector<Inst> insts;static Par P;static vector<f> env,bg;static RTCScene top;static V sunDir,sunE,hazeV,cR,cU,cF,cP;
template<class T>static vector<T> rd(const string&p){FILE*h=fopen(p.c_str(),"rb");if(!h){fprintf(stderr,"missing %s\n",p.c_str());exit(1);}fseek(h,0,2);long n=ftell(h);rewind(h);vector<T> v(n/sizeof(T));if(fread(v.data(),1,n,h)!=(size_t)n)exit(1);fclose(h);return v;}
static inline V v3(const f*p){return V(p[0],p[1],p[2]);}
static V bil(const vector<f>&t,int W,int H,f x,f y,bool wrap){x-=.5f;y-=.5f;int a=(int)floorf(x),b=(int)floorf(y);f u=x-a,v=y-b;auto g=[&](int i,int j){i=wrap?((i%W)+W)%W:min(max(i,0),W-1);j=min(max(j,0),H-1);return v3(&t[(size_t)(j*W+i)*4]);};return mix(mix(g(a,b),g(a+1,b),u),mix(g(a,b+1),g(a+1,b+1),u),v);}
static V envL(V d){return bil(env,(int)P.envW,(int)P.envH,(atan2f(d.z,d.x)/(2*PI)+.5f)*P.envW,acosf(min(max(d.y,-1.f),1.f))/PI*P.envH,true);}
struct Hit{f t,u,v;u32 tri,inst;};
static Hit trace(V o,V d){RTCRayHit r;r.ray={o.x,o.y,o.z,0,d.x,d.y,d.z,0,1e7f,~0u,0,0};r.hit.geomID=NONE;r.hit.instID[0]=NONE;rtcIntersect1(top,&r);Hit h;h.t=r.ray.tfar;h.u=r.hit.u;h.v=r.hit.v;h.tri=r.hit.geomID==NONE?NONE:r.hit.primID;h.inst=r.hit.instID[0];return h;}
struct Ctx{RTCRayQueryContext c;V vis;};
static void filt(const RTCFilterFunctionNArguments*a){auto*c=(Ctx*)a->context;auto*h=(RTCHit*)a->hit;const Inst&I=insts[h->instID[0]];const f*g=&meshes[I.mesh].geo[(size_t)h->primID*12];u32 m;memcpy(&m,g+3,4);if(mats[m].kind==2){c->vis*=v3(mats[m].trans);a->valid[0]=0;}}
static V shadow(V o,V d){Ctx c;rtcInitRayQueryContext(&c.c);c.vis=V(1);RTCOccludedArguments A;rtcInitOccludedArguments(&A);A.context=&c.c;A.filter=filt;A.flags=(RTCRayQueryFlags)(RTC_RAY_QUERY_FLAG_INCOHERENT|RTC_RAY_QUERY_FLAG_INVOKE_ARGUMENT_FILTER);RTCRay r={o.x,o.y,o.z,0,d.x,d.y,d.z,0,1e7f,~0u,0,0};rtcOccluded1(top,&r,&A);return r.tfar<0?V(0):c.vis;}
static inline V unpN(u32 u){f a=(u&65535)/65535.f*2-1,b=(u>>16)/65535.f*2-1,y=1-fabsf(a)-fabsf(b);if(y<0){f t=a;a=(1-fabsf(b))*(a>=0?1:-1);b=(1-fabsf(t))*(b>=0?1:-1);}return norm(V(a,y,b));}
static inline f half(u32 h){f s=(h&0x8000)?-1.f:1.f;int e=(h>>10)&31,m=h&1023;if(!e)return s*m*5.9604645e-8f;return s*ldexpf(1+m/1024.f,e-15);}
static inline V nW(const f*m,V n){return norm(V(m[0]*n.x+m[4]*n.y+m[8]*n.z,m[1]*n.x+m[5]*n.y+m[9]*n.z,m[2]*n.x+m[6]*n.y+m[10]*n.z));}
struct Surf{V p,ng,ns,base,f0,trans,emis;f rough;u32 kind;bool lamp;};
static inline V bumpN(V n,V g){return norm(n-(g-dot(g,n)*n));}
static V gradV(V p){f e=.08f,c=vnoise(p);return V(vnoise(p+V(e,0,0))-c,vnoise(p+V(0,e,0))-c,vnoise(p+V(0,0,e))-c)/e;}
static f crack(f x,f y){f ix=floorf(x),iy=floorf(y),d1=9,d2=9;for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){int a=(int)ix+i,b=(int)iy+j;f dx=a+r3(a,b,7)-x,dy=b+r3(a,b,16)-y,d=dx*dx+dy*dy;if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}return sqrtf(d2)-sqrtf(d1);}
struct Q4{f x,y,z,w;};
static Q4 blocks(f x,f y,f sx,f sy,f sh){f r=floorf(y/sy);f qx=x+sh*sx*r,c=floorf(qx/sx);qx-=c*sx;f qy=y-r*sy;return{min(min(qx,sx-qx),min(qy,sy-qy)),r3((int)c,(int)r,3),qx/sx,qy/sy};}
static Q4 herring(f x,f y,f w){f gx=x/w,gy=y/w,ix=floorf(gx),iy=floorf(gy),fx=gx-ix,fy=gy-iy;int k=(((int)ix-(int)iy)%4+4)%4;bool h=true;f qx=fx,qy=fy;if(k==1){qx=fx+1;ix-=1;}else if(k==2){h=false;qy=fy+1;iy-=1;}else if(k==3)h=false;f sx=h?2:1,sy=h?1:2;return{min(min(qx,sx-qx),min(qy,sy-qy))*w,r3((int)ix,(int)iy,h?5:11),qx/sx,qy/sy};}
static Surf surface(const Hit&h,V ro,V rdv){Surf s;const Inst&I=insts[h.inst];const Mesh&M=meshes[I.mesh];const f*G=&M.geo[(size_t)h.tri*12];const u32*A=&M.att[(size_t)h.tri*8];u32 mi;memcpy(&mi,G+3,4);const Mat&m=mats[mi];
 V e1=v3(G+4),e2=v3(G+8),po=v3(G)+e1*h.u+e2*h.v,p=ro+rdv*h.t;f w=1-h.u-h.v;V ng=nW(I.m,cross(e1,e2));if(dot(ng,rdv)>=0)ng=-ng;
 V ns=nW(I.m,unpN(A[0])*w+unpN(A[1])*h.u+unpN(A[2])*h.v);if(dot(ns,ng)<0)ns=-ns;if(dot(ns,rdv)>-.02f)ns=norm(ns-rdv*(dot(ns,rdv)+.03f));
 f ux=half(A[3]&65535)*w+half(A[4]&65535)*h.u+half(A[5]&65535)*h.v,uy=half(A[3]>>16)*w+half(A[4]>>16)*h.u+half(A[5]>>16)*h.v;u32 c8=A[6];V col((c8&255)/255.f,((c8>>8)&255)/255.f,((c8>>16)&255)/255.f);f ca=(c8>>24)/255.f;V tint=v3(I.tint);f seed=I.seed;V mb=v3(m.base);
 s.p=p;s.ng=ng;s.ns=ns;s.kind=m.kind;s.base=mb*col*tint;s.rough=m.rough;s.f0=V(m.spec);s.trans=v3(m.trans);s.emis=V(0);s.lamp=m.pat==22;f ax=fabsf(ng.x),ay=fabsf(ng.y);
 switch(m.pat){
 case 1:{f big=fbm(p*V(.45f,.3f,.45f),3)-.5f,mid=fbm(p*V(2.3f,1.6f,2.3f)+V(40),3)-.5f,st=fbm(p*V(7,.35f,7)+V(9),3);f d=1+.07f*big+.05f*mid;
  if(ay<.5f){d*=1-.05f*sst(.5f,.8f,st);f sp=sat(1-(p.y-.05f)/.55f);if(sp>0){f q=sp*sp*(.5f+.8f*fbm(p*5.f,3));s.base=mix(s.base,s.base*V(.62f,.55f,.46f),q*.55f);}}
  if(ng.y>.5f)d*=.86f+.12f*fbm(p*1.7f,4);s.base*=d;s.ns=bumpN(ns,gradV(p*1.1f)*.0085f+gradV(p*7.f+V(3))*.010f+gradV(p*55.f)*.05f*m.bump);break;}
 case 2:{f qx=ax>.5f?p.z:p.x;Q4 b=blocks(qx,p.y,.235f,.078f,.5f);f mo=1-sst(.0035f,.0075f,b.x),v=b.y;int k=(int)(v*9999.f);f hue=r3(k,4,1);V c=mb*(.72f+.5f*v)*mix(V(1),V(1,.72f,.62f),hue*.55f);c*=.92f+.16f*fbm(p*24.f,3);c*=1+.10f*(fbm(p*.5f,3)-.5f);
  s.base=mix(c,V(.105f,.040f,.032f),mo);f tx=(r3(k,7,2)-.5f)*.05f,ty=(r3(k,8,5)-.5f)*.05f,ed=1-sst(.004f,.011f,b.x),ey=(b.w>.5f?1.f:-1.f)*ed*.35f*(b.x+.0005f>=min(b.w,1-b.w)*.078f?1.f:0.f);V tg=ax>.5f?V(0,0,1):V(1,0,0);s.ns=norm(ns+tg*tx+V(0,ty+ey,0));s.rough=mix(.8f,.95f,mo);break;}
 case 3:{f ix=floorf(ux),iy=floorf(uy),fx=ux-ix,fy=uy-iy;f a=r3((int)ix,(int)iy,1)-.5f,b=r3((int)ix,(int)iy,2)-.5f,v=r3((int)ix,(int)iy,3);V wv=gradV(V((ax>.5f?p.z:p.x)*1.5f,p.y*1.5f,3))*.0022f;f tx=a*.009f+(fx-.5f)*.010f+wv.x,ty=b*.009f+(fy-.5f)*.010f+wv.y;V tg=ax>.5f?V(0,0,1):V(1,0,0);s.ns=norm(ns+tg*tx+V(0,ty,0));s.base*=.8f+.4f*v;s.f0=V(.17f,.25f,.40f)*(.92f+.16f*v);s.rough=.02f;break;}
 case 4:{f big=fbm(V(p.x*.22f,0,p.z*.6f),4),agg=r3f(p*140.f),ag2=vnoise(p*60.f),mid=fbm(p*2.6f,4);V c=mb*(.74f+.42f*big)*(.86f+.28f*mid);c*=.72f+.34f*agg+.24f*ag2;
  f z=(p.z-RZ0)/(RZ1-RZ0),l=fr(z*2),wh=expf(-sq((l-.27f)/.09f))+expf(-sq((l-.73f)/.09f));c*=1+.20f*wh*(.6f+.8f*mid)-.20f*expf(-sq((l-.5f)/.11f))*(.3f+1.2f*big);
  f we=.02f*vnoise(V(p.x*3,0,p.z*3)),p1=max(fabsf(p.x-17.4f+we)-.42f,fabsf(p.z-12.6f)-2.6f),p2=max(fabsf(p.x+6.8f)-1.5f,fabsf(p.z-15.9f+we)-.75f),p3=max(fabsf(p.x-40)-2.2f,fabsf(p.z-12.1f+we)-.8f),pd=min(p1,min(p2,p3));c=mix(c,c*.70f,1-sst(-.01f,.01f,pd));c*=1-.35f*expf(-sq(pd/.025f));
  f cr=crack(p.x*.16f+.5f*fbm(p*1.1f,3),p.z*.42f+.5f*fbm(p*1.1f+V(31),3)),cm=(1-sst(0,.006f,cr))*sst(.50f,.60f,fbm(p*.13f+V(3),2));c*=1-.55f*cm;
  f ed=min(p.z-RZ0,RZ1-p.z),du=expf(-max(ed,0.f)/.32f)*(.35f+.9f*fbm(p*1.9f+V(8),4));c=mix(c,V(.30f,.235f,.165f)*(.8f+.4f*agg),sat(du)*.75f);
  f pm=0,cz=fabsf(p.z-.5f*(RZ0+RZ1));if(cz<.06f&&fr(p.x/6)<.5f)pm=1;if(fabsf(ed-.28f)<.05f)pm=1;if(pm>0){pm*=sst(.30f,.52f,fbm(p*7.f,4)+.10f)*(.72f+.28f*agg);c=mix(c,V(.62f,.60f,.55f),pm*.85f);}
  s.base=c;s.rough=mix(.78f,.62f,wh*.4f);s.ns=bumpN(ns,gradV(p*70.f)*.10f+gradV(p*160.f)*.10f+gradV(p*.8f)*.006f);break;}
 case 5:{Q4 b=blocks(p.x,p.z,.6f,.6f,0);f j=1-sst(.003f,.009f,b.x);V c=mb*(.86f+.26f*b.y)*(.82f+.34f*fbm(p*2.2f,4))*(.88f+.24f*r3f(p*120.f));c*=1-.25f*sst(.55f,.75f,fbm(p*.7f+V(5),3));s.base=mix(c,V(.07f,.075f,.05f),j*.85f);s.ns=norm(bumpN(ns,gradV(p*45.f)*.05f)+V(b.y-.5f,0,r3((int)(b.y*9999.f),2,2)-.5f)*.012f);break;}
 case 6:{Q4 b=herring(p.x,p.z,.105f);f j=1-sst(.0015f,.006f,b.x),v=b.y;int k=(int)(v*9999.f);V c=v>=.72f?V(.30f,.135f,.095f):mb;c*=.80f+.38f*r3(k,1,9);c*=.80f+.36f*fbm(p*1.4f,4);c*=.88f+.24f*r3f(p*130.f);s.base=mix(c,V(.075f,.07f,.05f),j*.85f);s.ns=norm(bumpN(ns,gradV(p*50.f)*.05f)+V(v-.5f,0,r3(k,2,2)-.5f)*.025f);break;}
 case 7:{f a=fbm(p*.35f,4),b=fbm(p*3.1f,4),e=sst(.42f,.62f,fbm(p*V(.5f,.5f,.9f)+V(21),4));V gr=mb*(.65f+.7f*b)*(.8f+.4f*a),so=V(.20f,.13f,.078f)*(.6f+.7f*b)*(.8f+.3f*r3f(p*90.f));s.base=mix(gr,so,e*m.bump);s.ns=bumpN(ns,gradV(p*9.f)*.12f+gradV(p*30.f)*.10f);break;}
 case 8:{f gr=fbm(V(ux*1.6f,uy*42,seed*7+ca*13),4),fi=vnoise(V(ux*9,uy*260,2));s.base*=(.66f+.62f*gr)*(.86f+.28f*fi);s.ns=bumpN(ns,gradV(p*40.f)*.012f);break;}
 case 9:{f q=.80f+.20f*vnoise(V(p.x*26+p.z*26,p.y*.4f,1)),v=.62f+.38f*sst(0,1,uy);s.emis=s.base*(m.emis*P.lamp*q*v);s.base*=.8f;break;}
 case 10:{s.trans=v3(m.trans)*col*tint;f mr=1-sst(0,.05f,fabsf(ux-.5f));s.base*=1+.25f*mr;s.ns=norm(ns+(V(vnoise(p*60.f),vnoise(p*60.f+V(7)),vnoise(p*60.f+V(19)))-V(.5f))*.22f);break;}
 case 11:{f b=fbm(po*V(14,2.6f,14),4),ri=fbm(po*V(30,5,30)+V(9),3);s.base*=(.45f+b)*(.7f+.55f*ri);s.ns=bumpN(ns,gradV(po*V(26,5,26))*.30f);f mo=sst(.55f,.75f,fbm(po*2.2f+V(5),3));s.base=mix(s.base,V(.16f,.18f,.10f),mo*.35f);break;}
 case 12:{s.ns=norm(ns+gradV(p*1.7f+V(ca*50))*.0035f);break;}
 case 13:{f b=fbm(p*1.3f,4),q=fbm(p*14.f,3);s.base*=(.74f+.5f*b)*(.86f+.28f*q);if(ay<.5f)s.base*=1-.22f*sst(.5f,.75f,fbm(p*V(5,.4f,5),3));s.ns=bumpN(ns,gradV(p*30.f)*.04f);break;}
 case 14:{Q4 b=blocks(p.x,p.z,.6f,.6f,0);f j=1-sst(.001f,.004f,b.x);s.base=mix(s.base*(.94f+.12f*b.y),s.base*.45f,j);s.rough=mix(.16f,.6f,j);break;}
 case 16:{f r=fr(po.y*9+.35f*vnoise(po*V(9,1.5f,9)));s.base*=(.62f+.5f*sst(0,.25f,r))*(.65f+.7f*fbm(po*V(12,5,12),4));s.ns=norm(ns+V(0,(.5f-r)*.45f,0));break;}
 case 17:{s.emis=s.base*(m.emis*P.lamp*(.35f+.65f*sst(0,1,uy))*(.55f+.45f*ux));break;}
 case 18:{f a=fbm(p*1.1f,4),t=fbm(p*26.f,3);s.base*=(.82f+.34f*a)*(.88f+.24f*t);if(ay<.5f){s.base*=1-.18f*sst(.48f,.75f,fbm(p*V(9,.6f,9),3));f sp=sat(1-p.y/.4f);s.base=mix(s.base,V(.24f,.18f,.12f),sp*sp*.5f*fbm(p*4.f,3));}s.ns=bumpN(ns,gradV(p*26.f)*.16f+gradV(p*60.f)*.12f);break;}
 case 20:{s.base*=.86f+.28f*vnoise(p*38.f);s.ns=bumpN(ns,gradV(p*18.f)*.10f);break;}
 case 21:{s.base*=.8f+.4f*fbm(p*8.f,3);break;}
 case 23:{ // rectangular stone paving, laid in courses, with wide open joints (as in the site photos)
  Q4 b=blocks(p.x,p.z,.62f,.31f,.5f);f wob=.004f*vnoise(p*9.f);f j=1-sst(.004f,.012f,b.x-wob);int k=(int)(b.y*9999.f);V c=mix(mb,mb*V(1.10f,.98f,.84f),r3(k,5,5));c*=.78f+.40f*r3(k,1,9);c*=.74f+.44f*fbm(p*1.1f,4);c*=.86f+.26f*r3f(p*110.f);c*=.88f+.24f*fbm(p*11.f,3);s.base=mix(c,V(.060f,.058f,.040f),j*.9f);s.ns=norm(bumpN(ns,gradV(p*14.f)*.06f+gradV(p*50.f)*.06f)+V(b.y-.5f,0,r3(k,2,2)-.5f)*.035f);break;}
 }
 if(m.kind==3){s.f0=s.base;s.base=V(0);s.kind=0;} if(m.kind!=1&&m.kind!=2)s.trans=V(0); if(m.pat!=9&&m.pat!=17&&m.emis>0)s.emis=s.base*m.emis;
 if(dot(s.ns,rdv)>-.01f)s.ns=norm(s.ns-rdv*(dot(s.ns,rdv)+.02f)); s.base=V(min(max(s.base.x,0.f),.95f),min(max(s.base.y,0.f),.95f),min(max(s.base.z,0.f),.95f));return s;}
static inline V schlick(V f0,f c){f k=1-sat(c),k2=k*k;return f0+(V(max(1.f,f0.x),max(1.f,f0.y),max(1.f,f0.z))-f0)*(k2*k2*k);}
static inline f ggxD(f a,f nh){f a2=a*a,k=nh*nh*(a2-1)+1;return a2/(PI*k*k);} static inline f g1(f a,f c){f a2=a*a;return 2*c/(c+sqrtf(a2+(1-a2)*c*c));}
static V vndf(V v,f a,f x,f y){V vh=norm(V(a*v.x,a*v.y,v.z));f l=vh.x*vh.x+vh.y*vh.y;V t1=l>0?V(-vh.y,vh.x,0)/sqrtf(l):V(1,0,0),t2=cross(vh,t1);f r=sqrtf(x),ph=2*PI*y,p1=r*cosf(ph),p2=r*sinf(ph),s=.5f*(1+vh.z);p2=(1-s)*sqrtf(max(0.f,1-p1*p1))+s*p2;V nh=p1*t1+p2*t2+sqrtf(max(0.f,1-p1*p1-p2*p2))*vh;return norm(V(a*nh.x,a*nh.y,max(0.f,nh.z)));}
static V cosDir(V n,f x,f y){f r=sqrtf(x),p=2*PI*y;return norm(basis(n)*V(r*cosf(p),r*sinf(p),sqrtf(max(0.f,1-x))));}
static V sunS(f x,f y){f c=1-x*(1-P.sunCos),s=sqrtf(max(0.f,1-c*c)),p=2*PI*y;return norm(basis(sunDir)*V(s*cosf(p),s*sinf(p),c));}
static inline V clampL(V c,f m){f l=mx3(c);if(l>m)return c*(m/l);if(!(l>=0))return V(0);return c;}
struct Res{V L,alb,nrm;f z;};
static Res path(V ro,V rdv,V sky0,Rng&R){V thr(1),L;bool spec=true,rough=false,first=true,seen=false;u32 b=0,ps=0;Res res;res.z=0;res.alb=V(1);f CL=P.clampB;u32 MB=(u32)P.maxB;
 for(;;){Hit h=trace(ro,rdv);
  if(h.tri==NONE){V e;if(!b&&!ps)e=sky0;else{e=envL(rdv);if(spec&&!rough&&dot(rdv,sunDir)>P.sunCos)e+=sunE/(2*PI*(1-P.sunCos));}L+=b>0?clampL(thr*e,CL):thr*e;break;}
  Surf s=surface(h,ro,rdv);
  if(first){f T=expf(-P.fog*h.t);L+=thr*hazeV*(1-T);thr*=T;res.z=h.t;first=false;}
  if(!seen&&s.kind!=2){res.alb=s.base+s.f0;res.nrm=s.ns;seen=true;}
  if(s.lamp&&rough)s.emis=V(0);L+=b>0?clampL(thr*s.emis,CL):thr*s.emis;V Vv=-rdv;
  if(s.kind==2){f c=fabsf(dot(s.ns,Vv)),k=schlick(s.f0,c).x,F=min(.95f,2*k/(1+k)),x,y;R.n(x,y);
   if(x<F){if(!seen){res.nrm=s.ns;seen=true;}rdv=rdv-2*dot(rdv,s.ns)*s.ns;if(dot(rdv,s.ng)<0)rdv=rdv-2*dot(rdv,s.ng)*s.ng;ro=s.p+s.ng*2e-3f;spec=true;if(++b>=MB)break;}else{thr*=s.trans;ro=s.p-s.ng*2e-3f;if(++ps>10)break;}continue;}
  f NV=max(dot(s.ns,Vv),1e-3f),a=max(s.rough*s.rough,4e-4f);V F=schlick(s.f0,NV);f lF=lum(F);V kd=(1-lF)*s.base,kt=(1-lF)*s.trans;f wS=lF,wD=lum(kd),wT=lum(kt),wA=max(wS+wD+wT,1e-6f);
  f x,y;R.n(x,y);V sd=sunS(x,y);f nl=dot(s.ns,sd),gl=dot(s.ng,sd);V q,o=s.ng;
  if(nl>0&&gl>0){q=kd/PI;if(s.rough>.06f){V H=norm(Vv+sd);f nh=dot(s.ns,H);q+=schlick(s.f0,dot(Vv,H))*(ggxD(a,nh)*g1(a,NV)*g1(a,nl)/(4*NV*nl));}q*=nl;}else if(gl<0&&wT>0){q=kt/PI*fabsf(nl);o=-s.ng;}
  if(mx3(q)>0){V vis=shadow(s.p+o*2e-3f,sd);V c=thr*q*sunE*vis;L+=b>0?clampL(c,CL):c;}
  if(++b>=MB)break;f q1,q2,u1,u2;R.n(q1,q2);R.n(u1,u2);f pS=wS/wA,pD=wD/wA;
  if(q1<pS){B3 B=basis(s.ns);V v(dot(B.a,Vv),dot(B.b,Vv),dot(B.c,Vv)),H=B*vndf(v,a,u1,u2);rdv=2*dot(Vv,H)*H-Vv;f n2=dot(s.ns,rdv);if(n2<=0||dot(rdv,s.ng)<=0)break;thr*=schlick(s.f0,dot(Vv,H))*(g1(a,n2)/pS);spec=s.rough<=.06f;ro=s.p+s.ng*2e-3f;}
  else if(q1<pS+pD){rdv=cosDir(s.ns,u1,u2);if(dot(rdv,s.ng)<=0)break;thr*=kd/pD;spec=false;rough=true;ro=s.p+s.ng*2e-3f;}
  else{rdv=cosDir(-s.ns,u1,u2);if(dot(rdv,s.ng)>=0)break;thr*=kt/max(wT/wA,1e-6f);spec=false;rough=true;ro=s.p-s.ng*2e-3f;}
  if(b>1){f m=min(.95f,1.3f*mx3(thr));if(q2>m)break;thr/=m;}
 }res.L=L;return res;}
int main(int c,char**v){string D=string(v[1])+"/",O=v[2];int W=atoi(v[3]),H=atoi(v[4]),x0=atoi(v[5]),y0=atoi(v[6]),w=atoi(v[7]),h=atoi(v[8]),spp=atoi(v[9]);double lim=c>10?atof(v[10]):1e9;auto now=[]{return chrono::duration<double>(chrono::steady_clock::now().time_since_epoch()).count();};double t0=now();
 auto pp=rd<f>(D+"params.bin");memcpy(&P,pp.data(),sizeof P);mats=rd<Mat>(D+"mats.bin");env=rd<f>(D+"env.bin");bg=rd<f>(D+"bg.bin");sunDir=v3(P.sunDir);sunE=v3(P.sunE);cP=v3(P.pos);cR=v3(P.R);cU=v3(P.U);cF=v3(P.F);for(int i=0;i<11;i++){f a=(i-5)*.26f;hazeV+=envL(norm(cF*cosf(a)+cR*sinf(a)+V(0,.07f,0)));}hazeV=hazeV/11;
 RTCDevice dev=rtcNewDevice("threads=4");FILE*q=fopen((D+"meshes.txt").c_str(),"r");char nm[512];u32 nn,nt;while(fscanf(q,"%500s %u %u",nm,&nn,&nt)==3){auto raw=rd<u32>(string(nm));Mesh m;m.nt=nt;const u32*g=raw.data()+(size_t)nn*16;m.geo.resize((size_t)nt*12);memcpy(m.geo.data(),g,(size_t)nt*48);m.att.assign(g+(size_t)nt*12,g+(size_t)nt*20);
  m.sc=rtcNewScene(dev);RTCGeometry ge=rtcNewGeometry(dev,RTC_GEOMETRY_TYPE_TRIANGLE);f*vb=(f*)rtcSetNewGeometryBuffer(ge,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,12,(size_t)nt*3);u32*ib=(u32*)rtcSetNewGeometryBuffer(ge,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,12,nt);for(size_t i=0;i<nt;i++){const f*a=&m.geo[i*12];for(int k=0;k<3;k++){vb[i*9+k]=a[k];vb[i*9+3+k]=a[k]+a[4+k];vb[i*9+6+k]=a[k]+a[8+k];ib[i*3+k]=(u32)(i*3+k);}}
  rtcCommitGeometry(ge);rtcAttachGeometry(m.sc,ge);rtcReleaseGeometry(ge);rtcCommitScene(m.sc);meshes.push_back(move(m));}fclose(q);
 // instances: 12 floats object->world, 12 world->object, tint3, seed, mesh id
 auto in=rd<f>(D+"insts.bin");size_t ni=in.size()/29;insts.resize(ni);top=rtcNewScene(dev);for(size_t i=0;i<ni;i++){const f*a=&in[i*29];Inst&I=insts[i];memcpy(I.m,a+12,48);memcpy(I.tint,a+24,12);I.seed=a[27];I.mesh=(u32)a[28];RTCGeometry ge=rtcNewGeometry(dev,RTC_GEOMETRY_TYPE_INSTANCE);rtcSetGeometryInstancedScene(ge,meshes[I.mesh].sc);rtcSetGeometryTransform(ge,0,RTC_FORMAT_FLOAT3X4_ROW_MAJOR,a);rtcCommitGeometry(ge);rtcAttachGeometryByID(top,ge,(u32)i);rtcReleaseGeometry(ge);}rtcCommitScene(top);
 fprintf(stderr,"scene %zu instances, ready %.1fs\n",ni,now()-t0);t0=now();
 vector<f> acc((size_t)w*h*4),alb((size_t)w*h*3),nrm((size_t)w*h*3);const int T=32;int tx=(w+T-1)/T,ty=(h+T-1)/T,done=0;f bs=P.bgW/W;
 for(;done<spp;){int n=min(4,spp-done);atomic<int> nx{0};vector<thread> th;for(int k=0;k<4;k++)th.emplace_back([&]{_MM_SET_FLUSH_ZERO_MODE(_MM_FLUSH_ZERO_ON);_MM_SET_DENORMALS_ZERO_MODE(_MM_DENORMALS_ZERO_ON);for(int t;(t=nx++)<tx*ty;){int X=t%tx*T,Y=t/tx*T;for(int y=Y;y<min(h,Y+T);y++)for(int x=X;x<min(w,X+T);x++){int px=x+x0,py=y+y0;size_t i=(size_t)y*w+x;V sky0=bil(bg,(int)P.bgW,(int)P.bgH,(px+.5f)*bs,(py+.5f)*bs,false);
   for(int s=0;s<n;s++){Rng R{hc(pcg(py*W+px),1),(u32)(done+s),0};f a,b;R.n(a,b);f r=min(1.6f,.46f*sqrtf(-2*logf(max(1e-6f,1-a))));f qx=px+.5f+r*cosf(2*PI*b),qy=py+.5f+r*sinf(2*PI*b);V d=norm(cF*P.focal+cR*(qx-P.cx)+cU*(P.cy-qy));Res e=path(cP,d,sky0,R);V l=clampL(e.L,P.clampPx);acc[i*4]+=l.x;acc[i*4+1]+=l.y;acc[i*4+2]+=l.z;acc[i*4+3]+=1;alb[i*3]+=e.alb.x;alb[i*3+1]+=e.alb.y;alb[i*3+2]+=e.alb.z;nrm[i*3]+=e.nrm.x;nrm[i*3+1]+=e.nrm.y;nrm[i*3+2]+=e.nrm.z;}}}});for(auto&t:th)t.join();done+=n;fprintf(stderr,"%d spp %.0fs\n",done,now()-t0);if(now()-t0>lim)break;}
 for(size_t i=0;i<(size_t)w*h;i++)for(int k=0;k<3;k++){alb[i*3+k]/=done;nrm[i*3+k]/=done;}
 auto wr=[&](const char*e,vector<f>&a){FILE*o=fopen((O+e).c_str(),"wb");fwrite(a.data(),4,a.size(),o);fclose(o);};wr("_acc.bin",acc);wr("_alb.bin",alb);wr("_nrm.bin",nrm);return 0;}
