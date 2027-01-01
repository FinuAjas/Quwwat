// raw/people_src -> raw/people_lod : three nested levels of detail per body (each level uses vertices of the finer one)
// node people_lod.mjs [source] [target] [triangles of the three levels: 12000,2600,700]   (without: the people of Mountain Courtyard; children get three quarters)
// Errors in the face count FACE times (its colours and the hair around it 4 times), fading out around it: eyes, nose and mouth keep their shape while the clothes get simpler.
import { LIVE, WEB } from './live_paths.mjs';
import { MeshoptSimplifier as S } from 'meshoptimizer'; import fs from 'node:fs'; await S.ready; S.useExperimentalFeatures=true;
const [,,SOURCE=LIVE+'raw/people_src',TARGET=LIVE+'raw/people_lod',COUNTS]=process.argv, J=JSON.parse(fs.readFileSync(SOURCE+'.json')), B=fs.readFileSync(SOURCE+'.bin'), AB=B.buffer.slice(B.byteOffset,B.byteOffset+B.length);
const FACE=10, HAIR=4, COLOUR=4;
/** Skin under the hair steps 8 mm inwards, so that it cannot come through once both are simplified (above the ears: `above`). */
function tuck(pos,nor,kind,n,above){ const cell=.012, G=new Map(), key=(x,y,z)=>(Math.floor(x/cell)+500)*1e6+(Math.floor(y/cell)+500)*1e3+Math.floor(z/cell);
 for(let i=0;i<n;i++) if(kind[i]===1){ const q=key(pos[i*3],pos[i*3+1],pos[i*3+2]); (G.get(q)??G.set(q,[]).get(q)).push(i); }
 const hair=(x,y,z,a,b,c)=>{ for(let u=-1;u<2;u++) for(let v=-1;v<2;v++) for(let w=-1;w<2;w++) for(const j of G.get(key(x+u*cell,y+v*cell,z+w*cell))??[]){ const dx=pos[j*3]-x,dy=pos[j*3+1]-y,dz=pos[j*3+2]-z,h=dx*a+dy*b+dz*c; if(h>-.001&&h<.02&&dx*dx+dy*dy+dz*dz-h*h<.0045**2) return true; } return false; };
 for(let i=0;i<n;i++) if(kind[i]===0&&pos[i*3+2]>above){ const a=nor[i*3],b=nor[i*3+1],c=nor[i*3+2]; if(hair(pos[i*3],pos[i*3+1],pos[i*3+2],a,b,c)){ pos[i*3]-=a*.008; pos[i*3+1]-=b*.008; pos[i*3+2]-=c*.008; } } }
/** The skin's colours: mean with the neighbours, `times` times. A beard is even then, not speckled. */
function soften(c,idx,kind,n,times){ for(let r=0;r<times;r++){ const q=new Float32Array(n*3), w=new Float32Array(n);
 for(let t=0;t<idx.length;t++){ const i=idx[t], o=idx[t%3===2?t-2:t+1]; if(kind[i]||kind[o]) continue; for(let k=0;k<3;k++){ q[i*3+k]+=c[o*3+k]; q[o*3+k]+=c[i*3+k]; } w[i]++; w[o]++; }
 for(let i=0;i<n;i++) if(w[i]) for(let k=0;k<3;k++) c[i*3+k]=(c[i*3+k]*w[i]*.5+q[i*3+k])/(w[i]*1.5); } }
const out={}, parts=[]; let at=0; const put=(a)=>{ const r=[at,a.length]; parts.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength)); at+=a.byteLength; return r; };
for(const [k,m] of Object.entries(J)){ const F=(q,T=Float32Array)=>new T(AB,q[0],q[1]), pos=F(m.pos), nor=F(m.nor), kind=F(m.kind,Uint32Array), idx=F(m.idx,Uint32Array), c=F(m.outfits[0].col), n=m.n, W=10, at_=new Float32Array(n*W);
 const small=/^(k_|boy|girl|s_boy)/.test(k), T=COUNTS?COUNTS.split(',').map(t=>Math.round(t*(small?.75:1))):k.startsWith('d_')?[3000,900,200]:small?[6300,1700,360]:[8700,2400,460];
 const eyes=F(m.eyes0,Uint32Array), E=[0,0,0]; for(const i of eyes) for(let q=0;q<3;q++) E[q]+=pos[i*3+q]/eyes.length; E[2]-=.03; // middle of the face
 let lo=1e9, hi=-1e9; for(let i=0;i<n;i++){ lo=Math.min(lo,pos[i*3+2]); hi=Math.max(hi,pos[i*3+2]); }
 if(eyes.length){ tuck(pos,nor,kind,n,E[2]+.062); m.outfits.forEach(o=>soften(F(o.col),idx,kind,n,3)); }
 for(let i=0;i<n;i++){ const p=[0,1,2].map(q=>pos[i*3+q]-E[q]), near=eyes.length&&kind[i]<2?Math.max(0,Math.min(1,(.15-Math.hypot(...p))/.05)):0, f=near*near*(3-2*near), s=1+((kind[i]?HAIR:FACE)-1)*f, sc=1+(COLOUR-1)*f;
  at_.set([nor[i*3]*s,nor[i*3+1]*s,nor[i*3+2]*s,Math.sqrt(c[i*3])*sc,Math.sqrt(c[i*3+1])*sc,Math.sqrt(c[i*3+2])*sc,kind[i]===0?1:0,...p.map(q=>q/(hi-lo)*(s-1))],i*W); }
 let cur=idx; const L=[]; const w=[[.10,.10,.10,.55,.55,.55,.3,1,1,1],[.08,.08,.08,.4,.4,.4,.3,1,1,1],[.03,.03,.03,.25,.25,.25,.1,1,1,1]];
 for(let l=0;l<3;l++){ let [o,e]=S.simplifyWithAttributes(cur,pos,3,at_,W,w[l],null,Math.min(T[l]*3,cur.length),1,l<1?[]:['Prune']); if(o.length>T[l]*3*1.25){ const q=S.simplifySloppy(o,pos,3,null,T[l]*3,1); o=q[0]; } L.push(o); cur=o; }
 [m.eyes0,m.eyes1].forEach((q,l)=>{ const e=F(q,Uint32Array), o=new Uint32Array(L[l].length+e.length); o.set(L[l]); o.set(e,L[l].length); L[l]=o; }); // the eyes stay as they are
 // order the vertices so each level's are at the front
 const map=new Int32Array(n).fill(-1), order=[]; const cnt=[]; for(const l of [2,1,0]){ for(const i of L[l]) if(map[i]<0){ map[i]=order.length; order.push(i); } cnt[l]=order.length; }
 const pick=(a,s)=>{ const r=new Float32Array(order.length*s); order.forEach((i,j)=>{ for(let q=0;q<s;q++) r[j*s+q]=a[i*s+q]; }); return r; };
 out[k]={lift:m.lift??0,verts:cnt,pos:put(pick(pos,3)),nor:put(pick(nor,3)),kind:put(Uint32Array.from(order,i=>kind[i])),from:put(Uint32Array.from(order)),idx:L.map(l=>put(Uint32Array.from(l,i=>map[i]))),outfits:m.outfits.map(o=>({name:o.name,col:put(pick(F(o.col),3))}))};
 console.log(k,'tris',idx.length/3,'->',L.map(l=>l.length/3).join(' '),'verts',cnt.join(' ')); }
fs.writeFileSync(TARGET+'.bin',Buffer.concat(parts)); fs.writeFileSync(TARGET+'.json',JSON.stringify(out));
