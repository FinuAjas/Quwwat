// boulders (rocks_smooth.py) -> three levels of detail each: out/rocks.bin + rocks.json  (position int16, direction int8, colour, openness)
import { LIVE, WEB } from './live_paths.mjs';
import fs from 'fs'; import { MeshoptSimplifier as S } from 'meshoptimizer'; await S.ready;
const D=LIVE, raw=fs.readFileSync(D+'raw/rocks_smooth.bin'), ab=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length), meta=JSON.parse(fs.readFileSync(D+'raw/rocks_smooth.json')); const out=[], parts=[]; let at=0;
// steps per metre: as fine as the widest rock allows, 16 bits hold +-32767 of them
let reach=0; for(const m of meta){ const f=new Float32Array(ab,m.at,m.nv*10); for(let i=0;i<m.nv;i++) for(let k=0;k<3;k++) reach=Math.max(reach,Math.abs(f[i*10+k])); } const unit=Math.floor(32000/reach/100)*100; console.log('widest',reach.toFixed(2),'m, unit',unit);
const add=(a)=>{ const b=Buffer.from(a.buffer,a.byteOffset,a.byteLength), pad=(4-(at%4))%4; if(pad){parts.push(Buffer.alloc(pad)); at+=pad} const o=at; parts.push(b); at+=b.length; return o };
for (const m of meta) {
  const f=new Float32Array(ab,m.at,m.nv*10), idx=new Uint32Array(ab,m.at+m.nv*40,m.nt*3), pos=new Float32Array(m.nv*3), att=new Float32Array(m.nv*7);
  for (let i=0;i<m.nv;i++){ for(let k=0;k<3;k++){pos[i*3+k]=f[i*10+k]; att[i*7+k]=f[i*10+3+k]; att[i*7+3+k]=f[i*10+6+k]*2;} att[i*7+6]=f[i*10+9]; }
  const levels=[];
  for (const n of [2600,900,200]) {
    const [ix]=S.simplifyWithAttributes(idx,pos,3,att,7,[.35,.35,.35,.5,.5,.5,.35],null,n*3,1e9,[]);
    const map=new Map(), id=[]; for (const v of ix){ if(!map.has(v)) map.set(v,map.size); id.push(map.get(v)); } const nv=map.size, P=new Int16Array(nv*3), N=new Int8Array(nv*4), C=new Uint8Array(nv*4);
    // colour of a point: mean over the dense points nearest to it
    const keys=[...map.keys()], sum=new Float32Array(nv*5), cell=n>2000?.05:n>500?.10:.22, grid=new Map(), gk=(x,y,z)=>`${Math.floor(x/cell)},${Math.floor(y/cell)},${Math.floor(z/cell)}`;
    keys.forEach((v,j)=>{ const k=gk(pos[v*3],pos[v*3+1],pos[v*3+2]); (grid.get(k)??grid.set(k,[]).get(k)).push(j) });
    for (let i=0;i<m.nv;i++){ const x=pos[i*3],y=pos[i*3+1],z=pos[i*3+2]; let b=-1,bd=1e9; const X=Math.floor(x/cell),Y=Math.floor(y/cell),Z=Math.floor(z/cell); for(let a=-1;a<2;a++)for(let c=-1;c<2;c++)for(let d=-1;d<2;d++)for(const j of grid.get(`${X+a},${Y+c},${Z+d}`)??[]){const v=keys[j],e=(pos[v*3]-x)**2+(pos[v*3+1]-y)**2+(pos[v*3+2]-z)**2; if(e<bd){bd=e;b=j}} if(b<0)continue; for(let k=0;k<3;k++)sum[b*5+k]+=f[i*10+6+k]; sum[b*5+3]+=f[i*10+9]; sum[b*5+4]++; }
    keys.forEach((v,j)=>{ const s=sum[j*5+4]; for(let k=0;k<3;k++){P[j*3+k]=Math.round(pos[v*3+k]*unit); N[j*4+k]=Math.round(f[v*10+3+k]*127); C[j*4+k]=Math.round(Math.sqrt(Math.min(1,(s?sum[j*5+k]/s:f[v*10+6+k])/.6))*255)} C[j*4+3]=Math.round(Math.min(1,s?sum[j*5+3]/s:f[v*10+9])*255) });
    levels.push({n:nv,pos:add(P),dir:add(N),colour:add(C),index:[add(new Uint16Array(id)),id.length]});
  }
  out.push({name:m.name,H:+m.H.toFixed(3),levels}); console.log(m.name,levels.map(l=>[l.n,l.index[1]/3].join('/')).join(' '));
}
fs.writeFileSync(D+'out/rocks.bin',Buffer.concat(parts)); fs.writeFileSync(D+'out/rocks.json',JSON.stringify({unit,colour:.6,rocks:out})); console.log('KB',at>>10);
