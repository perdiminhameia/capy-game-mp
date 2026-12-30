// Autumn goods, built in the same vertex-coloured batches as the spring goods.
import { Builder, blob, cyl, disc, lathe, torus } from './kit.js';
const UP = [-Math.PI / 2, 0, 0];
const build = (fn) => () => { const b = new Builder(); fn(b); return b.build({ ao: 0.12, y0: 0, y1: 0.2 }); };
const dot = (b, x, y, z, r, color, seg = 7) => b.add(disc(r, seg), color, { p: [x, y, z], r: UP });
const pizza = (kind, raw) => build((b) => {
  b.add(cyl(0.25, 0.25, 0.045, 16), raw ? 0xe9d4a7 : 0xb76d29, { p: [0, 0.0225, 0] });
  dot(b, 0, 0.046, 0, 0.218, raw ? 0xf8edcf : 0xf5ca68, 16);
  const spots = [[-0.105,-0.075],[0.08,-0.095],[-0.095,0.095],[0.085,0.085],[0,0]];
  if (kind === 'Mucarela') for (const [x,z] of spots) dot(b,x,0.048,z,0.037,raw ? 0xfff9e7 : 0xffe79d,6);
  if (kind === 'Marguerita') for (const [i,[x,z]] of spots.entries()) { dot(b,x,0.049,z,0.048,raw ? 0xe96d5b : 0xd94330,8); if (i < 3) dot(b,x+0.02,0.051,z+0.01,0.019,0x438d39,5); }
  if (kind === 'Banana') for (const [x,z] of spots) { dot(b,x,0.049,z,0.048,raw ? 0xffefad : 0xfbe187,8); dot(b,x,0.051,z,0.012,0x9c6634,5); }
  if (kind === 'Calabresa') for (const [x,z] of spots) { dot(b,x,0.049,z,0.047,raw ? 0xda8a7c : 0xa83d2c,8); dot(b,x,0.052,z,0.027,0xd5a8d4,7); dot(b,x,0.054,z,0.018,raw ? 0xda8a7c : 0xa83d2c,7); }
});
const ball = (b, rx, ry, rz, col, p, w=8, h=5) => b.add(blob(rx,ry,rz,{w,h}),col,{p});
export const AUTUMN_GOODS = {
 uva: build(b => { for (const [x,y,z] of [[-.1,.071,0],[0,.071,0],[.1,.071,0],[-.05,.18,0],[.05,.18,0],[0,.27,0]]) ball(b,.071,.071,.071,0x683083,[x,y,z],5,3); b.add(disc(.09,5),0x579443,{p:[.08,.32,0],r:UP,s:[1,.5,1]}); }),
 sucoUva: build(b => { b.add(cyl(.16,.12,.27,9),0x66297c,{p:[0,.135,0]}); dot(b,0,.271,0,.145,0x793793,9); b.add(cyl(.012,.012,.17,5),0xf1d38a,{p:[.06,.32,0],r:[0,0,-.2]}); }),
 pinhao: build(b => { for (const x of [-.115,0,.115]) ball(b,.064,.105,.08,0x854520,[x,.105,0],6,4); }),
 pinhaoQuente: build(b => { b.add(cyl(.19,.045,.26,8),0xe8c493,{p:[0,.13,0]}); for(const [x,z] of [[-.09,0],[.08,0],[0,.08],[0,-.08]]) ball(b,.055,.045,.07,0x914a24,[x,.27,z],5,3); }),
 massa: build(b => { b.add(cyl(.21,.21,.035,10),0xa76a38,{p:[0,.0175,0]}); ball(b,.155,.09,.15,0xf4e1bc,[0,.125,0]); }),
 mussarela: build(b => { ball(b,.19,.14,.17,0xfff8de,[0,.14,0]); }),
 tomate: build(b => { ball(b,.19,.16,.18,0xe3412d,[0,.16,0]); for(let i=0;i<5;i++) b.add(disc(.075,3),0x518d3f,{p:[0,.317,0],r:[UP[0],0,i*Math.PI*2/5],s:[.45,1,1]}); }),
 banana: build(b => { b.add(torus(.14,.045,9,4,Math.PI*1.15),0xf6cd46,{p:[0,.045,0],r:UP}); }),
 calabresa: build(b => { ball(b,.195,.07,.075,0xa33e30,[0,.07,0],8,5); }),
 cebola: build(b => { ball(b,.18,.16,.18,0x985795,[0,.16,0]); b.add(cyl(.015,.04,.07,5),0xb2a064,{p:[0,.34,0]}); }),
 cruaMucarela: pizza('Mucarela',true), cruaMarguerita: pizza('Marguerita',true), pizzaMucarela: pizza('Mucarela',false), pizzaMarguerita: pizza('Marguerita',false),
 cruaBanana: pizza('Banana',true), pizzaBanana: pizza('Banana',false), cruaCalabresa: pizza('Calabresa',true), pizzaCalabresa: pizza('Calabresa',false),
};
