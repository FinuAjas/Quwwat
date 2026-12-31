// egret: 17,800 -> about 1,500 triangles that fit all three wing poses. Out: public/live3d/birds.bin = [vertices n, triangles m] u32, then int16 x 9 per vertex (mid, bend, lift; metres / 16000 ...), u8 x 3 colour (square root), padding, u16 indices
import { LIVE, WEB } from './live_paths.mjs';
import fs from 'node:fs'; import { MeshoptSimplifier as S } from 'meshoptimizer'; await S.ready;
const D=LIVE+'raw/', J=JSON.parse(fs.readFileSync(D+'birds.json')), B=fs.readFileSync(D+'birds.bin'), AB=B.buffer.slice(B.byteOffset,B.byteOffset+B.length), f=(k)=>new Float32Array(AB,J[k][0],J[k][1]);
const mid=f('mid'),up=f('up'),down=f('down'),col=f('col'),idx=new Uint32Array(AB,J.idx[0],J.idx[1]),n=mid.length/3, at=new Float32Array(n*9);
for(let i=0;i<n;i++) for(let k=0;k<3;k++){ at[i*9+k]=up[i*3+k]-mid[i*3+k]; at[i*9+3+k]=down[i*3+k]-mid[i*3+k]; at[i*9+6+k]=col[i*3+k]*.05; }
const [weld]=[S.generatePositionRemap?.(mid,3)]; const T=+process.argv[2]*3;
const [out,err]=S.simplifyWithAttributes(idx,mid,3,at,9,[1,1,1,1,1,1,1,1,1],null,T,.08,['ErrorAbsolute','Permissive']); let cur=out; if(cur.length>T*1.15){ const [o2]=S.simplifySloppy(cur,mid,3,null,T,.08); cur=o2; }
const [map,count]=S.compactMesh(cur), pick=new Uint32Array(count); for(let i=0;i<n;i++) if(map[i]!==0xffffffff) pick[map[i]]=i;
const U=16000, P=new Int16Array(count*9), C=new Uint8Array(count*3); let mx=0;
for(let j=0;j<count;j++){ const i=pick[j]; for(let k=0;k<3;k++){ const m=mid[i*3+k],a=(up[i*3+k]-down[i*3+k])/2,b=(up[i*3+k]+down[i*3+k])/2-m; [m,a,b].forEach((q,w)=>{ mx=Math.max(mx,Math.abs(q)); P[j*9+w*3+k]=Math.round(q*U); }); C[j*3+k]=Math.round(Math.sqrt(Math.min(1,col[i*3+k]))*255); } }
const head=Buffer.from(new Uint32Array([count,cur.length/3]).buffer), pad=Buffer.alloc((4-(count*21)%4)%4), I=Buffer.from(new Uint16Array(cur).buffer);
const o=WEB+'birds.bin'; fs.writeFileSync(o,Buffer.concat([head,Buffer.from(P.buffer),Buffer.from(C.buffer),pad,I])); console.log('egret',idx.length/3,'->',cur.length/3,'vertices',count,'max',mx.toFixed(2),'error',err,(fs.statSync(o).size>>10)+' KB');
