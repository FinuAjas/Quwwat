import { LIVE, WEB } from './live_paths.mjs';
import { MeshoptSimplifier as S } from 'meshoptimizer'; import fs from 'node:fs'; await S.ready;
const D=LIVE+'raw/', J=JSON.parse(fs.readFileSync(D+'cars_src.json')), B=fs.readFileSync(D+'cars_src.bin'), AB=B.buffer.slice(B.byteOffset,B.byteOffset+B.length);
const LOD=[[9000,.02],[2600,.05],[620,.12]], out={}, bin=[]; let at=0; const put=a=>{const r=[at,a.length]; bin.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength)); at+=a.byteLength; return r;};
for (const [k,m] of Object.entries(J)) { const F=(q,T=Float32Array)=>new T(AB,m[q][0],m[q][1]); const pos=F('pos'),nor=F('nor'),lab=F('lab',Uint32Array); let idx=F('idx',Uint32Array); const n=m.n;
 LOD.forEach(([tris,err],l)=>{ const at2=new Float32Array(n*3); for(let i=0;i<n*3;i++) at2[i]=nor[i];
  // shut lines and small trim vanish first at a distance
  let src=idx.filter((_,i)=>{const a=lab[idx[i-(i%3)]]; return l===2?a!==8&&a!==9&&a!==17&&a!==20&&a!==16&&a<100:a<100;});
  let [o,e]=S.simplifyWithAttributes(src,pos,3,at2,3,[.35,.35,.35],null,tris*3,err,['Prune']); if(o.length/3>tris*1.15){ const r=S.simplifyWithAttributes(o,pos,3,at2,3,[.12,.12,.12],null,tris*3,1,['Prune','Permissive']); o=r[0]; e=r[1]; }
  if(l===2) o=new Uint32Array([...o,...idx.filter((_,i)=>lab[idx[i-(i%3)]]>=100)]); // plain wheels
  const [map,c]=S.compactMesh(o), P=new Float32Array(c*3),N=new Float32Array(c*3),L=new Uint32Array(c); for(let i=0;i<n;i++) if(map[i]!==0xffffffff){const j=map[i]; P.set(pos.subarray(i*3,i*3+3),j*3); N.set(nor.subarray(i*3,i*3+3),j*3); L[j]=lab[i]%100;}
  const cnt={}; for(let i=0;i<o.length;i+=3) cnt[L[o[i]]]=(cnt[L[o[i]]]||0)+1; console.log(k,'LOD',l,'tris',o.length/3,'verts',c,'err',e.toFixed(4),JSON.stringify(cnt));
  out[k+l]={n:c,pos:put(P),nor:put(N),lab:put(L),idx:put(new Uint32Array(o))}; }); }
fs.writeFileSync(D+'cars_lod.bin',Buffer.concat(bin)); fs.writeFileSync(D+'cars_lod.json',JSON.stringify(out));
