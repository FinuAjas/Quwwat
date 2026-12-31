// raw/people_src -> raw/people_lod : three nested levels of detail per body (each level uses vertices of the finer one)
import { LIVE, WEB } from './live_paths.mjs';
import { MeshoptSimplifier as S } from 'meshoptimizer'; import fs from 'node:fs'; await S.ready; S.useExperimentalFeatures=true;
const D=LIVE+'raw/', J=JSON.parse(fs.readFileSync(D+'people_src.json')), B=fs.readFileSync(D+'people_src.bin'), AB=B.buffer.slice(B.byteOffset,B.byteOffset+B.length);
const out={}, parts=[]; let at=0; const put=(a)=>{ const r=[at,a.length]; parts.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength)); at+=a.byteLength; return r; };
for(const [k,m] of Object.entries(J)){ const F=(q,T=Float32Array)=>new T(AB,q[0],q[1]), pos=F(m.pos), nor=F(m.nor), kind=F(m.kind,Uint32Array), idx=F(m.idx,Uint32Array), c=F(m.outfits[0].col), n=m.n, W=7, at_=new Float32Array(n*W);
 const small=/^(k_|boy|girl|s_boy)/.test(k), T=k.startsWith('d_')?[3000,900,200]:small?[5200,1500,360]:[7600,2200,460];
 for(let i=0;i<n;i++){ at_.set([nor[i*3],nor[i*3+1],nor[i*3+2],Math.sqrt(c[i*3]),Math.sqrt(c[i*3+1]),Math.sqrt(c[i*3+2]),kind[i]===0?1:0],i*W); }
 let cur=idx; const L=[]; const w=[[.10,.10,.10,.55,.55,.55,.3],[.08,.08,.08,.4,.4,.4,.3],[.03,.03,.03,.25,.25,.25,.1]];
 for(let l=0;l<3;l++){ let [o,e]=S.simplifyWithAttributes(cur,pos,3,at_,W,w[l],null,Math.min(T[l]*3,cur.length),1,l<1?[]:['Prune']); if(o.length>T[l]*3*1.25){ const q=S.simplifySloppy(o,pos,3,null,T[l]*3,1); o=q[0]; } L.push(o); cur=o; }
 [m.eyes0,m.eyes1].forEach((q,l)=>{ const e=F(q,Uint32Array), o=new Uint32Array(L[l].length+e.length); o.set(L[l]); o.set(e,L[l].length); L[l]=o; }); // the eyes stay as they are
 // order the vertices so each level's are at the front
 const map=new Int32Array(n).fill(-1), order=[]; const cnt=[]; for(const l of [2,1,0]){ for(const i of L[l]) if(map[i]<0){ map[i]=order.length; order.push(i); } cnt[l]=order.length; }
 const pick=(a,s)=>{ const r=new Float32Array(order.length*s); order.forEach((i,j)=>{ for(let q=0;q<s;q++) r[j*s+q]=a[i*s+q]; }); return r; };
 out[k]={verts:cnt,pos:put(pick(pos,3)),nor:put(pick(nor,3)),kind:put(Uint32Array.from(order,i=>kind[i])),idx:L.map(l=>put(Uint32Array.from(l,i=>map[i]))),outfits:m.outfits.map(o=>({name:o.name,col:put(pick(F(o.col),3))}))};
 console.log(k,'tris',idx.length/3,'->',L.map(l=>l.length/3).join(' '),'verts',cnt.join(' ')); }
fs.writeFileSync(D+'people_lod.bin',Buffer.concat(parts)); fs.writeFileSync(D+'people_lod.json',JSON.stringify(out));
