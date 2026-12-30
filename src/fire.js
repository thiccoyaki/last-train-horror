// The cleansing fire: a few hundred flame sprites pouring out of the ceiling nozzles.
import * as THREE from "three";
const N = 420;
export function makeFire(scene) {
  const g = new THREE.BufferGeometry(), seed = new Float32Array(N * 4), pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    pos.set([Math.random() * 11.4 - 5.7, 0, Math.random() * 2.3 - 1.15], i * 3);
  }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, power: { value: 0 }, tall: { value: 600 } },
    vertexShader: `attribute vec4 seed; uniform float time, power, tall; varying float life; varying vec4 s;
      void main(){ s = seed; life = fract(time * (.7 + seed.x * .8) + seed.y);
        vec3 p = position; p.y = life * 2.3 * (.5 + .6 * seed.z); p.x += .3 * sin(time * 3. + seed.w * 40.) * life; p.z += .16 * cos(time * 4. + seed.x * 40.) * life;
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        gl_PointSize = tall * (.8 + 1.1 * seed.w) * power * sin(3.14 * min(1., life * 1.1 + .12)) / max(.5, -mv.z); }`,
    fragmentShader: `uniform float time, power; varying float life; varying vec4 s;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.98,78.23))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1)),f.x),f.y); }
      void main(){ vec2 p = gl_PointCoord - .5; p.y += .1; float k = n(gl_PointCoord * 4. + vec2(s.x * 50., time * 4.));
        float a = smoothstep(.44, .0, length(p * vec2(2.1 - p.y * 1.6, 1.)) + k * .3); vec3 c = mix(vec3(3.2,1.5,.35), vec3(1.5,.16,.02), clamp(life * 1.3 + k * .4 - .2, 0., 1.));
        gl_FragColor = vec4(c * a * power * .5, a * power * .5); }`,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  return { points, uniforms: m.uniforms };
}
