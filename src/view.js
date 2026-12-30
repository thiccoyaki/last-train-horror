// The picture: renders one camera, then makes it look like it came through that camera.
import * as THREE from "three";
import { CAMERAS } from "./world.js";

export function makeView(canvas, stage) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NoToneMapping;
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 260);
  const post = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { map: { value: target.texture }, time: { value: 0 }, cctv: { value: 0 }, glitch: { value: 0 }, dead: { value: 0 }, red: { value: 0 }, fade: { value: 0 }, size: { value: new THREE.Vector2(1, 1) } },
    vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: `varying vec2 u; uniform sampler2D map; uniform float time, cctv, glitch, dead, red, fade; uniform vec2 size;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14), 0., 1.); }
      vec3 glow(vec2 p){ vec3 s = vec3(0.); float a = 0.;
        for (int i = 0; i < 10; i++){ a += 2.4; float r = .004 + .0026 * float(i); vec3 c = texture2D(map, p + vec2(cos(a) * size.y / size.x, sin(a)) * r).rgb; s += clamp(c - .85, 0., 5.); }
        return min(s * .055, vec3(1.)); }
      void main(){
        vec2 p = u, c = u - .5;
        p = .5 + c * (1. + cctv * .07 * dot(c, c));
        float row = floor(p.y * 90.), g = glitch * cctv;
        float jump = step(1. - g * .4, h(vec2(row, floor(time * 17.))));
        p.x += jump * (h(vec2(row, time)) - .5) * .12 * g + cctv * .0007 * sin(p.y * 40. + time * 3.);
        float split = .0006 + .0013 * cctv + .01 * g * jump;
        vec3 col = vec3(texture2D(map, p + vec2(split, 0)).r, texture2D(map, p).g, texture2D(map, p - vec2(split, 0)).b) + glow(p);
        col = aces(col * 1.35);
        float l = dot(col, vec3(.3, .59, .11));
        col = mix(col, mix(vec3(l), col, .86) * vec3(.95, 1.04, .94) + .012, cctv);
        float n = h(u * size + fract(time * 7.) * 91.);
        col *= 1. - cctv * .09 * (.5 + .5 * sin(u.y * min(size.y, 720.) * 2.2));
        col *= 1. - cctv * .1 * smoothstep(.06, .0, abs(fract(u.y + time * .07) - .5));
        col = mix(col, vec3(n * .11 + .02 * step(.6, h(vec2(row, floor(time * 9.))))), dead * cctv);
        col = mix(col, col * vec3(1.5, .25, .2) + vec3(.16, 0., 0.) * red, red * .8);
        col *= 1. - 1.05 * dot(c, c) * (1. + .3 * cctv);
        col *= 1. - fade;
        col = pow(max(col, 0.), vec3(1. / 2.2));
        col += (n - .5) * (.035 + .04 * cctv + .2 * g) * (1. - fade);
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post);
  quad.frustumCulled = false;
  const flat = new THREE.Scene();
  flat.add(quad);
  const none = new THREE.Camera();
  const v = { renderer, camera, post: post.uniforms, yaw: 0, pitch: -0.19, shake: 0, quality: 1, w: 1, h: 1 };

  let slow = 0, fast = 0;
  v.resize = () => {
    const r = stage.getBoundingClientRect();
    v.w = Math.max(2, r.width); v.h = Math.max(2, r.height);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.6) * v.quality;
    renderer.setPixelRatio(ratio);
    renderer.setSize(v.w, v.h, false);
    target.setSize(Math.round(v.w * ratio), Math.round(v.h * ratio));
    post.uniforms.size.value.set(v.w, v.h);
  };
  new ResizeObserver(v.resize).observe(stage);
  v.resize();
  // Phones get a softer picture before they get a slow one.
  v.pace = (ms) => {
    if (v.fixed) return;
    if (ms > 27) { slow++; fast = 0; } else if (ms < 19) { fast++; slow = Math.max(0, slow - 1); }
    if (slow > 50 && v.quality > 0.45) { v.quality *= 0.85; slow = 0; v.resize(); }
    if (fast > 900 && v.quality < 1) { v.quality = Math.min(1, v.quality * 1.12); fast = 0; v.resize(); }
  };

  const look = new THREE.Vector3();
  v.aim = (view, aspect, t = 0, sway = 0) => {
    const c = CAMERAS[view];
    camera.aspect = aspect;
    // Narrow screens widen the lens so the doors and both benches stay in shot.
    const wide = Math.tan((c.fov * Math.PI) / 360) * (view === "Cockpit" ? 1.15 : view === "Platform" ? 0.62 : 1.05);
    camera.fov = Math.min(88, Math.max(c.fov, (Math.atan(wide / aspect) * 360) / Math.PI));
    camera.updateProjectionMatrix();
    camera.position.set(...c.at);
    const s = v.shake * 0.05 + sway * 0.004;
    camera.position.y += s * Math.sin(t * 37); camera.position.z += s * Math.sin(t * 29 + 1);
    if (view === "Cockpit") look.set(c.at[0] + Math.cos(v.yaw) * Math.cos(v.pitch), c.at[1] + Math.sin(v.pitch), c.at[2] + Math.sin(v.yaw) * Math.cos(v.pitch));
    else look.set(...c.to);
    camera.lookAt(look);
    camera.updateMatrixWorld();
  };
  v.draw = (scene) => {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(flat, none);
  };
  v.drawTo = (scene, screen) => { renderer.setRenderTarget(screen); renderer.render(scene, camera); renderer.setRenderTarget(null); };
  return v;
}
