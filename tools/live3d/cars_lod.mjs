import { LIVE, WEB } from './live_paths.mjs';
import { MeshoptSimplifier as S } from 'meshoptimizer'; import fs from 'node:fs'; await S.ready;
// node cars_lod.mjs: three levels of detail, the two simpler ones from a plain half of the car and its mirror image; node cars_lod.mjs near: the cars for close views and their windows, thinned out
const NEAR=process.argv[2]==='near', IN=NEAR?'cars_near_src':'cars_src', OUT=NEAR?'cars_near':'cars_lod';
const D=LIVE+'raw/', J=JSON.parse(fs.readFileSync(D+IN+'.json')), B=fs.readFileSync(D+IN+'.bin'), AB=B.buffer.slice(B.byteOffset,B.byteOffset+B.length);
const BODY=+(process.argv[3]??21000), INSIDE=3400, LOD=[[9000,.02]], FAR=[[780,.014],[330,.04]], out={}, bin=[]; let at=0; const put=a=>{const r=[at,a.length]; bin.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength)); at+=a.byteLength; return r;};
/** The points on the borders between two colours (and on open edges) that must stay, so that no border moves by more than `off` metres. */
function pins(pos,lab,idx,off){ const ids=new Map(), at=Array.from(lab,(_,i)=>{const k=[0,1,2].map(q=>Math.round(pos[i*3+q]*2e4)).join(); if(!ids.has(k)) ids.set(k,ids.size); return ids.get(k);}), P=[], edges=new Map(), next=new Map(), keep=new Set(), lock=new Uint8Array(lab.length);
 at.forEach((a,i)=>{P[a]??=[pos[i*3],pos[i*3+1],pos[i*3+2]];}); for(let t=0;t<idx.length;t+=3) for(let e=0;e<3;e++){const a=at[idx[t+e]],b=at[idx[t+(e+1)%3]],k=a<b?a+'_'+b:b+'_'+a; (edges.get(k)??edges.set(k,[]).get(k)).push(lab[idx[t]]);}
 for(const [k,l] of edges) if(l.length!==2||l[0]!==l[1]){const [a,b]=k.split('_').map(Number); for(const [p,q] of [[a,b],[b,a]]) (next.get(p)??next.set(p,[]).get(p)).push(q);}
 for(const [a,n] of next) if(n.length!==2) keep.add(a);
 const done=new Set(), line=(c)=>{ if(c.length<3) return; const A=P[c[0]],B=P[c.at(-1)],d=B.map((v,q)=>v-A[q]),l=d.reduce((s,v)=>s+v*v,0); let far=-1,best=off; for(let i=1;i+1<c.length;i++){const p=P[c[i]],s=l<1e-9?0:Math.max(0,Math.min(1,p.reduce((w,v,q)=>w+(v-A[q])*d[q],0)/l)),h=Math.hypot(...p.map((v,q)=>v-A[q]-d[q]*s)); if(h>best){best=h;far=i;}} if(far>0){keep.add(c[far]); line(c.slice(0,far+1)); line(c.slice(far));} };
 const walk=(a,b)=>{const c=[a]; while(true){done.add(c.at(-1)+'_'+b); done.add(b+'_'+c.at(-1)); c.push(b); if(keep.has(b)||b===a) return c; const n=next.get(b).find(q=>q!==c.at(-2)); b=n;}};
 for(const a of [...keep]) for(const b of next.get(a)) if(!done.has(a+'_'+b)) line(walk(a,b));
 for(const [a,n] of next) if(!keep.has(a)&&!done.has(a+'_'+n[0])){ const c=walk(a,n[0]); let far=0,best=0; c.forEach((q,i)=>{const h=Math.hypot(...P[q].map((v,w)=>v-P[a][w])); if(h>best){best=h;far=i;}}); keep.add(a); keep.add(c[far]); line(c.slice(0,far+1)); line(c.slice(far)); } // closed lines: the lamps, the panes
 at.forEach((a,i)=>{if(keep.has(a)) lock[i]=1;}); return {lock,count:keep.size}; }
/** A level of detail from half a car: simplified between the pinned borders, mirrored, and with what stands apart from the body (wheels, mirrors). */
function plain(body,more,tris,off){ const {lock,count}=pins(body.pos,body.lab,body.idx,off), [o,e]=S.simplifyWithAttributes(body.idx,body.pos,3,body.nor,3,[.35,.35,.35],lock,tris*3,1,[]), P=[],N=[],L=[],I=[];
 for(const [g,f] of [[body,o],[more,more.idx]]){ const to=new Map(); for(const s of [1,-1]) for(let t=0;t<f.length;t+=3) for(const q of s>0?[0,1,2]:[0,2,1]){ const i=f[t+q], flat=Math.abs(g.pos[i*3+1])<1e-5, k=flat?i:i*s-(s<0?1:0); if(!to.has(k)){to.set(k,L.length); P.push(g.pos[i*3],g.pos[i*3+1]*s,g.pos[i*3+2]); N.push(g.nor[i*3],g.nor[i*3+1]*(flat?0:s),g.nor[i*3+2]); L.push(g.lab[i]);} I.push(to.get(k)); } }
 return {n:L.length,pos:new Float32Array(P),nor:new Float32Array(N),lab:new Uint32Array(L),idx:new Uint32Array(I),e,count}; }
for (const [k,m] of Object.entries(J)) { if(k.includes('|')) continue; const F=(q,T=Float32Array)=>new T(AB,m[q][0],m[q][1]); const pos=F('pos'),nor=F('nor'),lab=F('lab',Uint32Array); let idx=F('idx',Uint32Array); const n=m.n;
 (NEAR?[k.endsWith('G')?[1400,.01]:[BODY,.01]]:LOD).forEach(([tris,err],l)=>{ const at2=new Float32Array(n*3); for(let i=0;i<n*3;i++) at2[i]=nor[i];
  let src=idx.filter((_,i)=>lab[idx[i-(i%3)]]<100);
  let [o,e]=S.simplifyWithAttributes(src,pos,3,at2,3,[.35,.35,.35],null,tris*3,err,['Prune']); if(o.length/3>tris*1.15){ const r=S.simplifyWithAttributes(o,pos,3,at2,3,[.12,.12,.12],null,tris*3,1,['Prune','Permissive']); o=r[0]; e=r[1]; }
  if(NEAR&&!k.endsWith('G')){ const room=i=>[18,19,21].includes(lab[i]), part=(want,n,e)=>S.simplifyWithAttributes(idx.filter((_,i)=>room(idx[i-(i%3)])===want),pos,3,at2,3,[.35,.35,.35],null,n*3,e,['Prune'])[0]; o=new Uint32Array([...part(false,tris,.01),...part(true,INSIDE,.02)]); } // seats and lining are only seen through glass
  const [map,c]=S.compactMesh(o), P=new Float32Array(c*3),N=new Float32Array(c*3),L=new Uint32Array(c); for(let i=0;i<map.length;i++) if(map[i]!==0xffffffff){const j=map[i]; P.set(pos.subarray(i*3,i*3+3),j*3); N.set(nor.subarray(i*3,i*3+3),j*3); L[j]=lab[i]%100;}
  const cnt={}; for(let i=0;i<o.length;i+=3) cnt[L[o[i]]]=(cnt[L[o[i]]]||0)+1; console.log(k,'LOD',l,'tris',o.length/3,'verts',c,'err',e.toFixed(4),JSON.stringify(cnt));
  out[NEAR?k:k+l]={n:c,pos:put(P),nor:put(N),lab:put(L),idx:put(new Uint32Array(o))}; });
 if(!NEAR) FAR.forEach(([tris,off],i)=>{ const part=q=>{const w=J[`${k}|${q}`],G=(c,T=Float32Array)=>new T(AB,w[c][0],w[c][1]); return {pos:G('pos'),nor:G('nor'),lab:G('lab',Uint32Array),idx:G('idx',Uint32Array)};}, g=plain(part('body'),part(`l${i+1}`),tris,off), cnt={}; for(let t=0;t<g.idx.length;t+=3) cnt[g.lab[g.idx[t]]]=(cnt[g.lab[g.idx[t]]]||0)+1;
  console.log(k,'LOD',i+1,'tris',g.idx.length/3,'verts',g.n,'pins',g.count,'err',g.e.toFixed(4),JSON.stringify(cnt)); out[k+(i+1)]={n:g.n,pos:put(g.pos),nor:put(g.nor),lab:put(g.lab),idx:put(g.idx)}; }); }
fs.writeFileSync(D+OUT+'.bin',Buffer.concat(bin)); fs.writeFileSync(D+OUT+'.json',JSON.stringify(out));
