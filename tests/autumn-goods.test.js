import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const hooks = registerHooks({ resolve(id, ctx, next) { const file = id === 'three' ? 'three.min.js' : id.startsWith('three/addons/') ? id.slice(6) : null; return next(file ? new URL(`../client/vendor/${file}`, import.meta.url).href : id, ctx); } });
const [{ AUTUMN_GOODS }, { AUTUMN_PAINT }, { itemGeometry }] = await Promise.all([import('../client/world/autumn-goods.js'), import('../client/world/autumn-paint.js'), import('../client/world/items.js')]).finally(() => hooks.deregister());
const goods = ['uva','sucoUva','pinhao','pinhaoQuente','massa','mussarela','tomate','banana','calabresa','cebola','cruaMucarela','cruaMarguerita','pizzaMucarela','pizzaMarguerita','cruaBanana','pizzaBanana','cruaCalabresa','pizzaCalabresa'];
const pads = ['longTable','cart','pizzaGigante','bananaTree','smokehouse','lights','bell','goCart','vine','araucaria','tub','table','press','pot','oven','bench','bed','dairy','dough','forno'];
const models = Object.fromEntries(goods.map(id => [id,AUTUMN_GOODS[id]() ]));
const reference = itemGeometry('juice');
test('catalogue has every autumn good', () => assert.deepEqual(Object.keys(AUTUMN_GOODS).sort(),goods.toSorted()));
for (const id of goods) test(`${id} is grounded, fits and has the right attributes`, t => {
 const g=models[id], pizza=/^(pizza|crua)/.test(id), n=g.attributes.position.count, triangles=g.index.count/3;
 assert.deepEqual(Object.keys(g.attributes).sort(), Object.keys(reference.attributes).sort());
 for(const [key,a] of Object.entries(g.attributes)){ const r=reference.attributes[key];assert.equal(a.count,n);assert.equal(a.itemSize,r.itemSize);assert.equal(a.normalized,r.normalized);assert.equal(a.array.constructor,r.array.constructor);assert.ok(a.array.every(Number.isFinite)); }
 assert.ok(g.index.array.every(i=>i<n)); assert.ok(triangles>0&&triangles<=(pizza?220:160),`${triangles} triangles`);
 g.computeBoundingBox();const {min,max}=g.boundingBox, width=Math.max(max.x-min.x,max.z-min.z);
 assert.ok(Math.abs(min.y)<.012, `bottom ${min.y}`);assert.ok(pizza ? max.y<=.1 : max.y<.55,`top ${max.y}`);assert.ok(pizza ? width>=.49&&width<=.51 : width>=.28&&width<=.44,`width ${width}`);
 t.diagnostic(`${triangles} triangles`);
});
test('goods have distinct geometry or colours',()=>{for(const [i,id] of goods.entries())for(const other of goods.slice(i+1)){const a=models[id],b=models[other];assert.notEqual(JSON.stringify([Array.from(a.attributes.position.array),Array.from(a.attributes.color.array)]),JSON.stringify([Array.from(b.attributes.position.array),Array.from(b.attributes.color.array)]),`${id} / ${other}`);}});
function drawing(paint) {const log=[], note=name=>(...args)=>{assert.ok(args.flat(4).every(v=>typeof v!=='number'||Number.isFinite(v)));log.push([name,...args.filter(v=>typeof v!=='object'||Array.isArray(v))]);return {addColorStop(){}};};const g=new Proxy({}, {get:(_,k)=>note(k),set:(_,k,v)=>{if(typeof v==='string')log.push([k,v]);return true;}});const tools=Object.fromEntries(['pen','oval','poly','box','shine','heart','face'].map(k=>[k,(_, ...args)=>note(k)(...args)]));paint(g,{...tools,INK:'#4b3027'});return JSON.stringify(log);}
test('all goods, helpers and pads have distinct pictures',()=>{const ids=[...goods,'gralha','cutia','gamba','burrinho',...pads];const seen=new Map();for(const id of ids){assert.ok(AUTUMN_PAINT[id],id);const log=drawing(AUTUMN_PAINT[id]);assert.ok(log.length>10);assert.ok(!seen.has(log),`${id} / ${seen.get(log)}`);seen.set(log,id);}});
test('picture primitives stay within their field', () => {
 const within=(x,y)=>assert.ok(x>=0&&x<=128&&y>=0&&y<=128,`${x}, ${y}`);
 const g=new Proxy({}, {get:(_,name)=>(...a)=>{if(['moveTo','lineTo'].includes(name)) within(a[0],a[1]); if(name==='bezierCurveTo') for(let i=0;i<6;i+=2)within(a[i],a[i+1]);},set:()=>true});
 const tools={INK:'#4b3027', pen(){}, face(_g,x,y,s){within(x-25*s,y-10*s);within(x+25*s,y+10*s);}, oval(_g,x,y,rx,ry){within(x-rx,y-ry);within(x+rx,y+ry);}, poly(_g,points){for(const [x,y] of points)within(x,y);},box(_g,x,y,w,h){within(x,y);within(x+w,y+h);}};
 for(const paint of Object.values(AUTUMN_PAINT)) paint(g,tools);
});
