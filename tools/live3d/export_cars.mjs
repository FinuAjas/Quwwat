// public/live3d/cars.glb: three car bodies, three levels of detail each; with `near`: cars-near.glb, one for close views each (kind + N) and its windows (kind + G). Vertex attribute _part = (material number, own shading, 0, 0)
import { LIVE, WEB } from './live_paths.mjs';
import { NodeIO, Document } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'; import { reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer'; import fs from 'node:fs'; await MeshoptEncoder.ready;
const NEAR=process.argv[3]==='near', SRC=NEAR?'cars_near':'cars_lod', D=LIVE+'raw/', J=JSON.parse(fs.readFileSync(D+SRC+'.json')), B=fs.readFileSync(D+SRC+'.bin'), AB=B.buffer.slice(B.byteOffset,B.byteOffset+B.length), AO=JSON.parse(fs.readFileSync(D+(NEAR?'cars_near_ao.json':'cars_ao.json')));
const doc=new Document(), buf=doc.createBuffer(), scene=doc.createScene(); const acc=(a,t,n=false)=>doc.createAccessor().setBuffer(buf).setArray(a).setType(t).setNormalized(n);
for (const [k,m] of Object.entries(J)) { const F=(q,T=Float32Array)=>new T(AB,m[q][0],m[q][1]), p=F('pos'), n=F('nor'), l=F('lab',Uint32Array), P=new Float32Array(p.length), N=new Float32Array(p.length), S=new Uint8Array(m.n*4);
 for(let i=0;i<m.n;i++){ // car frame: x forward, y left, z up  ->  three.js: z forward, x left, y up
  P.set([p[i*3+1],p[i*3+2],p[i*3]],i*3); N.set([n[i*3+1],n[i*3+2],n[i*3]],i*3); S.set([l[i],Math.round(Math.min(1,AO[k]?.[i]??1)*255),0,0],i*4); }
 const prim=doc.createPrimitive().setIndices(acc(new Uint16Array(F('idx',Uint32Array)),'SCALAR')).setAttribute('POSITION',acc(P,'VEC3')).setAttribute('NORMAL',acc(N,'VEC3')).setAttribute('_PART',acc(S,'VEC4'));
 scene.addChild(doc.createNode(k).setMesh(doc.createMesh(k).addPrimitive(prim))); }
await doc.transform(reorder({encoder:MeshoptEncoder,target:'size'}),quantize({quantizePosition:14,quantizeNormal:10,pattern:/^(POSITION|NORMAL)$/})); doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.FILTER});
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder}); await io.write(process.argv[2],doc); console.log(process.argv[2].split('/').pop(),(fs.statSync(process.argv[2]).size/1024).toFixed(0),'KB');
