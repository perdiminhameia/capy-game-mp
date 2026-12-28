// Materials. Everything solid shares one softly lit, vertex-coloured look; `rigged` adds the bones of kit.js,
// so an animal with moving legs, arms, head and eyes is still a single instance of a single draw call.
import * as THREE from 'three';

const RIG = /* glsl */`
attribute vec4 aRig; attribute vec4 iAnim; attribute vec2 iMisc; uniform float uTime;
mat3 rigX(float a) { float s = sin(a), c = cos(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 rigY(float a) { float s = sin(a), c = cos(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rigZ(float a) { float s = sin(a), c = cos(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void rig(inout vec3 p, inout vec3 n) {
  float b = aRig.x; if (b < .5) return;
  vec3 v = aRig.yzw; mat3 R; float s = sin(iAnim.x);
  // a negative walk is sitting: both legs stretched forward, by that much
  if (b < 2.5) R = rigX(iAnim.y < 0. ? iAnim.y * 1.45 : (b < 1.5 ? s : -s) * .75 * iAnim.y);
  else if (b < 4.5) { float d = b < 3.5 ? 1. : -1.; R = rigX(mix(-d * s * .6 * iAnim.y, -2.75, iAnim.z)) * rigZ(d * .12 * (1. - iAnim.z)); }
  else if (b > 15.5) {
    vec2 span = p.xz - v.xz;
    p.xz -= span * iMisc.y * .53; p.y += length(span) * iMisc.y * .38;
    p.x += sin(uTime * 1.4 + instanceMatrix[3].z) * span.y * .029;
    return;
  }
  else if (b > 13.5) R = rigZ((b < 14.5 ? 1. : -1.) * s * .72 * iAnim.y);
  else if (b < 5.5 || b > 11.5) {
    if (b > 12.5) p = v + (p - v) * step(.5, iMisc.x);
    else if (b > 11.5) { if (iMisc.x > .5) p = v; else p.y = v.y + (p.y - v.y) * (1. - iMisc.x * 1.9); }
    v = vec3(0., .85, 0.); R = rigY(iMisc.y) * rigX(iAnim.w) * rigZ(s * .05 * iAnim.y);
  }
  else if (b < 6.5) R = rigY(sin(uTime * 3. + iAnim.x) * .35);
  else if (b < 7.5) R = rigX(-abs(s) * .25 * iAnim.y);
  else if (b < 8.5) R = rigY(iAnim.x);
  else if (b < 9.5) R = rigX(iAnim.x);
  else if (b < 10.5) { p.y += sin(iAnim.x) * .07 * iAnim.y; return; }
  else { float h = max(0., p.y - v.y); vec4 o = instanceMatrix[3];
    p.x += sin(uTime * 1.2 + o.x + o.z + p.x * .4 + p.z * .3) * .03 * h; p.z += sin(uTime * .9 + p.x * .5 + o.z) * .02 * h; return; }
  p = v + R * (p - v); n = R * n;
}`;

export function makeLook() {
  const time = { value: 0 };
  const lit = (rigged) => {
    const m = new THREE.MeshLambertMaterial({ vertexColors: true });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aTint;' + (rigged ? RIG : ''))
        .replace('#include <color_vertex>', 'vColor = vec4(color * mix(vec3(1.), instanceColor.rgb, aTint), 1.);')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal; vec3 rigP = position;' + (rigged ? 'rig(rigP, objectNormal);' : ''))
        .replace('#include <begin_vertex>', 'vec3 transformed = rigP;');
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
        float rim = 1. - saturate(dot(normal, normalize(vViewPosition)));
        outgoingLight += diffuseColor.rgb * vec3(1., .86, .68) * rim * rim * rim * .55;
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => (rigged ? 'rigged' : 'plain');
    return m;
  };
  const riggedDepth = new THREE.MeshDepthMaterial();
  riggedDepth.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RIG)
      .replace('#include <begin_vertex>', 'vec3 transformed = position; vec3 rigN = vec3(0., 1., 0.); rig(transformed, rigN);');
  };
  riggedDepth.customProgramCacheKey = () => 'riggedDepth';
  // dusk: 0 by day, 1 at sunset, for the water that paints its own light
  return { time, dusk: { value: 0 }, plain: lit(false), rigged: lit(true), riggedDepth };
}

const colors = `#include <colorspace_fragment>`;

export const waterMaterial = (time) => new THREE.ShaderMaterial({
  uniforms: { uTime: time }, transparent: true, depthWrite: false,
  vertexShader: `varying vec2 vP; varying vec2 vW;
    void main() { vP = position.xz; vec4 w = instanceMatrix * vec4(position, 1.); vW = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform float uTime; varying vec2 vP; varying vec2 vW;
    float ring(vec2 c) { float d = length(vP - c); return smoothstep(.75, 1., sin(d * 11. - uTime * 2.2)) * smoothstep(1.15, .45, d) * smoothstep(.3, .5, d); }
    void main() {
      vec2 q = abs(vP) - vec2(1.15, .45); float edge = 1. - (length(max(q, 0.)) + min(max(q.x, q.y), 0.)) / 1.;
      vec2 p = vW * 2.1; float t = uTime * .55;
      p += .55 * vec2(sin(p.y * 1.3 + t), cos(p.x * 1.1 - t * 1.2));
      float c = abs(sin(p.x + sin(p.y * 1.4 + t))) * abs(sin(p.y * 1.1 + cos(p.x * 1.2 - t)));
      float lines = smoothstep(.16, .04, c);
      float foam = smoothstep(.17 + .05 * sin(vW.x * 5. + uTime * 1.3) * sin(vW.y * 4. - uTime), .05, edge);
      vec3 col = mix(vec3(.36, .78, .76), vec3(.10, .50, .58), smoothstep(0., .9, edge));
      col += lines * vec3(.16, .2, .18);
      col = mix(col, vec3(.93, 1., .97), clamp(foam * .85 + (ring(vec2(-1.5, 0.)) + ring(vec2(0., -.5)) + ring(vec2(1.5, 0.))) * .24, 0., 1.));
      gl_FragColor = vec4(col, .84 + foam * .1);
      ${colors}
    }`,
});

// Soft puffs that rise, spread and fade, entirely in the shader. iSeed: x, y, z, random.
export const steamMaterial = (time) => new THREE.ShaderMaterial({
  uniforms: { uTime: time }, transparent: true, depthWrite: false,
  vertexShader: `attribute vec4 iSeed; uniform float uTime; varying vec2 vUv; varying float vA;
    void main() {
      float t = fract(uTime * (.12 + iSeed.w * .06) + iSeed.w * 7.31);
      vec3 p = iSeed.xyz + vec3(sin(uTime * .6 + iSeed.w * 40.) * .25 * t, t * 1.7, 0.);
      vec4 m = viewMatrix * vec4(p, 1.); m.xy += position.xy * (.55 + t * 1.25);
      vUv = position.xy; vA = smoothstep(0., .22, t) * (1. - t); gl_Position = projectionMatrix * m;
    }`,
  fragmentShader: `varying vec2 vUv; varying float vA;
    void main() { float d = 1. - length(vUv) * 2.; if (d <= 0.) discard; gl_FragColor = vec4(1., .99, .96, d * d * (3. - 2. * d) * vA * .6); }`,
});

export const petalMaterial = (time) => new THREE.ShaderMaterial({
  uniforms: { uTime: time, uAt: { value: new THREE.Vector3() } }, side: THREE.DoubleSide,
  vertexShader: `attribute vec4 iSeed; uniform float uTime; uniform vec3 uAt; varying float vS;
    void main() {
      vec3 box = vec3(22., 7., 32.);
      vec3 p = iSeed.xyz * box + vec3(uTime * (.5 + iSeed.w * .35), -uTime * (.45 + iSeed.w * .3), uTime * .22);
      p.x += sin(uTime * 1.1 + iSeed.w * 30.) * .5;
      vec3 lo = vec3(uAt.x - 11., 0., uAt.z - 19.); p = lo + mod(p - lo, box);
      float a = uTime * (1.2 + iSeed.w) + iSeed.w * 20., s = sin(a), c = cos(a);
      vec3 q = vec3(position.x * c, position.x * s * .8, position.y); q.yz = mat2(.8, .6, -.6, .8) * q.yz;
      vS = iSeed.w; gl_Position = projectionMatrix * viewMatrix * vec4(p + q * .3 * smoothstep(0., .6, p.y) , 1.);
    }`,
  fragmentShader: `varying float vS;
void main() { gl_FragColor = vec4(mix(vec3(.95, .52, .62), vec3(1., .76, .8), vS), 1.);
${colors}
}`,
});
