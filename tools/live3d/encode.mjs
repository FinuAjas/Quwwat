// packs a container (json with {o,n,s,t} entries + bin) with meshoptimizer's codecs. usage: encode.mjs <in without extension> <out without extension>
import { LIVE, WEB } from './live_paths.mjs';
import fs from 'node:fs'; import { MeshoptEncoder as E } from 'meshoptimizer'; await E.ready;
const [,,src,dst]=process.argv, J=JSON.parse(fs.readFileSync(src+'.json')), B=fs.readFileSync(src+'.bin'), parts=[]; let at=0, raw=0;
const walk=(v)=>{ if(Array.isArray(v)) return v.map(walk); if(v&&typeof v==='object'){ if('o' in v&&'t' in v){ const a=new Uint8Array(B.buffer,B.byteOffset+v.o,v.n*v.s).slice(); raw+=a.length; const e=v.t==='v'?E.encodeVertexBufferLevel(a,v.n,v.s,3,0):E.encodeIndexBuffer(a,v.n,v.s); const r=[at,e.length,v.n,v.s,v.t==='v'?0:1]; parts.push(Buffer.from(e)); at+=e.length; return r; } return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,walk(x)])); } return v; };
const O=walk(J); fs.writeFileSync(dst+'.bin',Buffer.concat(parts)); fs.writeFileSync(dst+'.json',JSON.stringify(O)); console.log(dst.split('/').pop(),'raw KB',raw>>10,'packed KB',at>>10,'json KB',fs.statSync(dst+'.json').size>>10);
