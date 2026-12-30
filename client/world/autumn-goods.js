// Autumn goods, built in the same vertex-coloured batches as the spring goods.
import * as THREE from 'three';
import { Builder, blob, cyl, disc, lathe, torus } from './kit.js';
const UP = [-Math.PI / 2, 0, 0];
const build = (fn) => () => { const b = new Builder(); fn(b); return b.build({ ao: 0.12, y0: 0, y1: 0.2 }); };
const dot = (b, x, y, z, r, color, seg = 7) => b.add(disc(r, seg), color, { p: [x, y, z], r: UP });
// Flat toppings are inexpensive enough to remain legible even on a carried stack.
const ring = new THREE.RingGeometry(.025,.04,8);
const pizza = (kind, raw) => build((b) => {
  const crust = lathe([[.19,0],[.237,0],[.25,.021],[.245,.05],[.218,.062]], 12).clone();
  const pos=crust.attributes.position;
  for(let i=0;i<pos.count;i++) { const x=pos.getX(i),z=pos.getZ(i), k=1+.018*Math.sin(Math.atan2(z,x)*5); pos.setX(i,x*k);pos.setZ(i,z*k); }
  crust.computeVertexNormals();
  b.add(crust,raw?0xe8d3a8:0xb86c2a);
  dot(b,0,.052,0,.22,raw?0xf9edcf:0xf3c35d,12);
  const spots=[[-.108,-.08],[.105,-.08],[-.108,.08],[.105,.08]];
  if(kind==='Mucarela') {
    for(const [x,z] of [[-.13,-.06],[.10,-.10],[-.08,.12],[.12,.09]]) b.add(disc(1,5),raw?0xe7d3a2:0xc58b35,{p:[x,.054,z],r:UP,s:[.040,.018,1]});
    dot(b,0,.056,0,.023,0x302825,7);
  }
  if(kind==='Marguerita') {
    for(const [x,z] of spots) { dot(b,x,.054,z,.055,raw?0xe84e40:0xd73b2d,8); dot(b,x-.014,.056,z,.008,0xffe7af,4);dot(b,x+.014,.056,z,.008,0xffe7af,4); }
    for(const [x,z,a] of [[0,-.14,0],[.14,0,1.57],[0,.14,0],[-.14,0,1.57]]) b.add(disc(1,4),0x42a93c,{p:[x,.057,z],r:[UP[0],0,a],s:[.026,.055,1]});
  }
  if(kind==='Banana') for(let i=0;i<6;i++) {
    const a=i*Math.PI/3, x=Math.sin(a)*.12,z=Math.cos(a)*.12;
    b.add(disc(1,8),0xffdb48,{p:[x,.054,z],r:[UP[0],0,a],s:[.03,.075,1]});
    for(const d of [-.022,.022]) {const dx=Math.sin(a)*d,dz=Math.cos(a)*d;b.add(disc(1,4),0x9e6430,{p:[x+dx,.057,z+dz],r:[UP[0],0,a],s:[.026,.008,1]});}
  }
  if(kind==='Calabresa') {
    for(let i=0;i<6;i++){const a=i*Math.PI/3;dot(b,Math.sin(a)*.135,.054,Math.cos(a)*.135,.042,0x9f312b,7);}
    for(const [x,z] of [[0,0],[-.085,0],[.085,0],[0,.085]]) b.add(ring,0xffefff,{p:[x,.057,z],r:UP});
  }
});
const ball = (b, rx, ry, rz, col, p, w=8, h=5) => b.add(blob(rx,ry,rz,{w,h}),col,{p});
export const AUTUMN_GOODS = {
 uva: build(b => { for (const [x,y,z] of [[-.1,.071,0],[0,.071,0],[.1,.071,0],[-.05,.18,0],[.05,.18,0],[0,.27,0]]) ball(b,.071,.071,.071,0x683083,[x,y,z],5,3); b.add(disc(.09,5),0x579443,{p:[.08,.32,0],r:UP,s:[1,.5,1]}); }),
 sucoUva: build(b => { b.add(cyl(.16,.12,.27,9),0x66297c,{p:[0,.135,0]}); b.add(cyl(.125,.125,.018,9),0xd5e9e3,{p:[0,.009,0]}); b.add(torus(.15,.013,9,3),0xdceee9,{p:[0,.27,0],r:UP}); dot(b,0,.268,0,.14,0x793793,9); b.add(cyl(.012,.012,.17,5),0x64a756,{p:[.06,.32,0],r:[0,0,-.2]}); }),
 pinhao: build(b => { for (const x of [-.115,0,.115]) ball(b,.064,.105,.08,0x854520,[x,.105,0],6,4); }),
 pinhaoQuente: build(b => { b.add(cyl(.19,.045,.26,8),0xe8c493,{p:[0,.13,0]}); for(const [x,z] of [[-.09,0],[.08,0],[0,.08],[0,-.08]]) ball(b,.055,.045,.07,0x914a24,[x,.27,z],5,3); }),
 massa: build(b => { b.add(cyl(.21,.21,.035,10),0xa76a38,{p:[0,.0175,0]}); ball(b,.155,.09,.15,0xf4e1bc,[0,.125,0],10,6); dot(b,-.035,.211,0,.045,0xfff8e8,7); }),
 mussarela: build(b => { b.add(lathe([[0,0],[.12,0],[.17,.07],[.17,.17],[.105,.23],[.055,.28],[.065,.31],[.04,.34],[0,.34]],8),0xfff8de); b.add(cyl(.055,.055,.018,8),0xe2c78f,{p:[0,.29,0]}); }),
 tomate: build(b => { ball(b,.19,.16,.18,0xe3412d,[0,.16,0],10,6); for(let i=0;i<5;i++) b.add(disc(.075,3),0x518d3f,{p:[0,.317,0],r:[UP[0],0,i*Math.PI*2/5],s:[.45,1,1]}); }),
 banana: build(b => { for(const z of [-.055,.055]) b.add(torus(.12,.035,7,3,Math.PI*1.2),0xf6cd46,{p:[0,.035,z],r:UP}); }),
 calabresa: build(b => { b.add(torus(.135,.055,9,4,Math.PI*1.12),0xa33e30,{p:[0,.055,0],r:UP}); for(const x of [-.15,.15]) b.add(cyl(.015,.023,.035,4),0xd9b18a,{p:[x,.055,0],r:[0,0,Math.PI/2]}); }),
 cebola: build(b => { ball(b,.18,.16,.18,0x985795,[0,.16,0],10,6); b.add(cyl(.015,.04,.07,5),0xb2a064,{p:[0,.34,0]}); }),
 cruaMucarela: pizza('Mucarela',true), cruaMarguerita: pizza('Marguerita',true), pizzaMucarela: pizza('Mucarela',false), pizzaMarguerita: pizza('Marguerita',false),
 cruaBanana: pizza('Banana',true), pizzaBanana: pizza('Banana',false), cruaCalabresa: pizza('Calabresa',true), pizzaCalabresa: pizza('Calabresa',false),
};
