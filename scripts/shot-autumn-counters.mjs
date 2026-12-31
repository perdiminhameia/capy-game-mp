// Render the real counter meshes using the game's shader, light and camera.
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launch } from './pw.mjs';
import { serve } from './shot-world.mjs';
const out = fileURLToPath(new URL('../tests/out/', import.meta.url));
const engine = process.argv[2] || 'webkit', site = await serve(); let browser;
try {
 browser = await launch(engine); const page = await browser.newPage({ viewport: { width: 800, height: 900 } }); const errors = [];
 page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
 const url = `${site.url}/autumn-counters-art.html`;
 await page.route(url, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/vendor/three.min.js","three/addons/":"/vendor/addons/"}}</script><style>body{background:#fff1dd;font:14px system-ui} article{display:inline-grid; margin:6px;text-align:center}canvas{background:#f8e6cb}</style>' }));
 await page.goto(url); await page.evaluate(async () => {
  const THREE = await import('three'), { Batch } = await import('/world/kit.js'), { makeLook } = await import('/world/shading.js'), { AUTUMN_COUNTERS, COUNTER_SLOTS, OVEN_SPOTS } = await import('/world/autumn-counters.js'), { BEACH_GOODS } = await import('/world/beach-goods.js'), { AUTUMN_GOODS } = await import('/world/autumn-goods.js'), { inSlot, outSlot } = await import('/world/stations.js');
  const renderer = new THREE.WebGLRenderer({ antialias:true, alpha:true, preserveDrawingBuffer:true }); renderer.setSize(320,320); renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), look = makeLook(), sun = new THREE.DirectionalLight(0xffe9cb,2.45); sun.position.set(-2.1,4.1,2); sun.castShadow = true; scene.add(sun,new THREE.HemisphereLight(0xfdf6ee,0xa3ae8c,2.05));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.ShadowMaterial({opacity:0.17,color:0x745533})); ground.rotation.x=-Math.PI/2; ground.position.y=-0.004; ground.receiveShadow=true; scene.add(ground);
  const camera = new THREE.PerspectiveCamera(36,1,0.1,120), pitch=52*Math.PI/180, dist=5.2; camera.position.set(0,0.7+Math.sin(pitch)*dist,Math.cos(pitch)*dist); camera.lookAt(0,0.7,0);
  const section=document.createElement('section'); section.id='counters'; document.body.append(section);
  for (const [id,[make,rig]] of Object.entries(AUTUMN_COUNTERS)) { camera.position.set(0,(id === 'smokehouse' ? 1 : .7)+Math.sin(pitch)*(id === 'smokehouse' ? 6.1 : dist),Math.cos(pitch)*(id === 'smokehouse' ? 6.1 : dist)); camera.lookAt(0,id === 'smokehouse' ? 1 : .7,0); const g=make(), b=new Batch(scene,g,look,1,{rig}), good=id === 'smokehouse' ? AUTUMN_GOODS.calabresa() : BEACH_GOODS[id === 'dairy' ? 'queijo' : id === 'bed' ? 'coco' : id === 'oven' ? 'biscoito' : 'aguaCoco'](), samples=new Batch(scene,good,look,12,{cast:false}); b.begin(); b.push(0,0,0); if(rig)b.anim(0,0,0,0); b.end(); samples.begin(); const slots=COUNTER_SLOTS[id] || (id === 'oven' ? [...OVEN_SPOTS.in,...OVEN_SPOTS.out] : ['press','pot'].includes(id) ? [0,1,2,3].flatMap(k => [inSlot(k,[],id),outSlot(k,[],id)]) : []); for(const [x,y,z] of slots) samples.push(x,y,z,0,0,0,['press','pot'].includes(id) ? .74 : 1); samples.end(); renderer.render(scene,camera); const a=document.createElement('article'); for(const size of [240,160]) { const c=document.createElement('canvas'); c.width=size;c.height=size;c.getContext('2d').drawImage(renderer.domElement,0,0,size,size); a.append(c); } a.append(document.createTextNode(id));section.append(a);scene.remove(b.mesh,samples.mesh);g.dispose();good.dispose(); }
 });
 await mkdir(out,{recursive:true}); const file=`${out}autumn-counters-${engine}.png`; await page.locator('#counters').screenshot({path:file,timeout:30000}); console.log(file); if(errors.length) throw Error(errors.join('\n'));
} finally { await browser?.close(); await site.close(); }
