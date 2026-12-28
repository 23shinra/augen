import { useEffect, useRef } from "react";

/**
 * Портрет, который рождается из шума, как в нейросети: сначала глаза, от них резкость расходится к краям.
 * Держится, растворяется и собирается снова в другом свете. Под холстом остаётся обычный <img>.
 */
const VERTEX = `#version 300 es
in vec2 a;
out vec2 v;
void main() { v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v;
out vec4 color;
uniform sampler2D photo;
uniform vec2 size;
uniform float time, born, seed, before, after;

const vec2 EYES = vec2(0.578, 0.39);

// Целочисленный хеш: у дробного на больших числах проступает клетка
uvec3 mixed(uvec3 n) {
  n = n * 1664525u + 1013904223u;
  n.x += n.y * n.z; n.y += n.z * n.x; n.z += n.x * n.y;
  n ^= n >> 16u;
  n.x += n.y * n.z; n.y += n.z * n.x; n.z += n.x * n.y;
  return n;
}
vec3 hash3(vec2 p) { return vec3(mixed(uvec3(ivec3(floor(p), 7)))) / 4294967295.0; }
float hash(vec2 p) { return hash3(p).x; }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 noise3(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash3(i), hash3(i + vec2(1, 0)), f.x), mix(hash3(i + vec2(0, 1)), hash3(i + vec2(1, 1)), f.x), f.y);
}

/* Крупный пиксель уровня level с мягкими краями */
vec3 coarse(vec2 uv, float level) {
  vec2 cells = max(size / exp2(level), vec2(1.0));
  vec2 p = uv * cells + 0.5, i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return textureLod(photo, (i + f - 0.5) / cells, level).rgb;
}
vec3 picture(vec2 uv, float level) {
  if (level < 0.02) return texture(photo, uv).rgb;
  return mix(coarse(uv, floor(level)), coarse(uv, floor(level) + 1.0), smoothstep(0.0, 1.0, fract(level)));
}

/* Цвет меняет только синяя подсветка, кожа остаётся собой */
vec3 light(vec3 c, float angle) {
  float gel = smoothstep(0.0, 0.3, c.b - c.r);
  float a = angle * gel, s = sin(a), k = cos(a);
  vec3 axis = vec3(0.57735);
  return c * k + cross(axis, c) * s + axis * dot(axis, c) * (1.0 - k);
}

void main() {
  vec2 uv = vec2(v.x, 1.0 - v.y);
  // Живая камера: едва заметно дышит
  uv = (uv - EYES) * (0.988 + 0.010 * sin(time * 0.45)) + EYES + vec2(sin(time * 0.31), cos(time * 0.27)) * 0.0022;

  // Очередь точки: у глаз раньше, граница неровная и у каждого рождения своя
  float far = length((uv - EYES) * vec2(1.0, 1.2));
  float turn = far * 0.95 + (noise(uv * 7.0 + seed * 13.0) - 0.5) * 0.34 + (hash(floor(uv * vec2(40.0, 50.0)) + seed * 53.0) - 0.5) * 0.10;
  float q = clamp((born * 1.62 - 0.06 - turn) / 0.42, 0.0, 1.0);
  float soft = q * q * (3.0 - 2.0 * q);

  vec3 c = picture(uv, (1.0 - soft) * 6.6);

  // Шум перерисовывается шагами, как при настоящей генерации
  float beat = time * 9.0, step0 = floor(beat), blend = smoothstep(0.25, 1.0, fract(beat));
  vec2 grid = uv * vec2(64.0, 80.0);
  vec3 wild = mix(noise3(grid + step0 * 17.0), noise3(grid + (step0 + 1.0) * 17.0), blend) - 0.5;
  vec3 fine = hash3(floor(gl_FragCoord.xy / 2.0) + step0 * 31.0) - 0.5;
  // Шум почти в тон кадру, цвета в нём чуть-чуть
  wild = mix(vec3(wild.g), wild, 0.38);
  fine = mix(vec3(fine.g), fine, 0.3);
  float raw = 1.0 - soft;
  c = mix(c, vec3(0.44, 0.42, 0.66), raw * raw * 0.35);
  c += (wild * 0.62 + fine * 0.26) * pow(raw, 1.25);

  c = light(c, mix(before, after, soft));

  // Кромка, где кадр проявляется прямо сейчас
  float edge = smoothstep(0.0, 0.5, q) * smoothstep(1.0, 0.5, q);
  vec2 tile = floor(uv * vec2(40.0, 50.0));
  c += edge * (0.04 + 0.11 * step(0.88, hash(tile + step0 * 71.0))) * vec3(0.85, 0.9, 1.0);

  // По готовому кадру медленно проходит свет
  float sweep = exp(-pow((uv.x + uv.y * 0.35 - 0.1 - 1.5 * fract(time * 0.075)) * 3.2, 2.0));
  c += c * sweep * 0.13 * soft;
  c += (hash(gl_FragCoord.xy + floor(time * 30.0) * 13.0) - 0.5) * 0.014;
  color = vec4(c, 1.0);
}`;

const BIRTH = 5.2;
const HOLD = 4.4;
const FADE = 1.9;
/** Повороты цвета подсветки: родной синий, розовый, бирюзовый. */
const LIGHTS = [0, 0.62, -0.6];

const smooth = (value: number) => {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
};

/** calm — насколько кадр уже закреплён, 0…1. При 1 он дособирается и больше не рассыпается. */
export function BornPhoto({ src, calm }: { src: string; calm: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const aimRef = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const calmRef = useRef(calm);
  calmRef.current = calm;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;

    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn("BornPhoto", gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const place = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const uniforms = { size: at("size"), time: at("time"), born: at("born"), seed: at("seed"), before: at("before"), after: at("after") };
    const texture = gl.createTexture();

    let frame = 0;
    let last = 0;
    let clock = 0;
    let part = 0;
    let round = 0;
    let floor = calmRef.current;
    let final = 0;
    let shown = -1;

    const resize = () => {
      const sharp = window.innerWidth <= 860 ? 2 : 1.5;
      const scale = Math.min(window.devicePixelRatio || 1, sharp, 1300 / Math.max(1, canvas.clientWidth));
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 15) return;
      const delta = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock += delta;
      part += delta;
      if (part > BIRTH + HOLD + FADE) {
        part = 0;
        round += 1;
      }
      const goal = calmRef.current;
      const done = goal >= 1;
      floor += ((done ? floor : goal * 0.8) - floor) * (1 - Math.exp(-delta * 2.4));
      final += ((done ? 1 : 0) - final) * (1 - Math.exp(-delta * 5));

      const wave = part < BIRTH ? smooth(part / BIRTH) : part < BIRTH + HOLD ? 1 : 1 - smooth((part - BIRTH - HOLD) / FADE);
      let born = floor + (1 - floor) * wave;
      born += (1 - born) * final;
      const from = LIGHTS[(round + LIGHTS.length - 1) % LIGHTS.length];
      const to = LIGHTS[round % LIGHTS.length];
      // В первом рождении прежнего света нет. Дальше новый приходит вместе с резкостью
      const start = round === 0 ? to : from;
      gl.uniform1f(uniforms.time, clock);
      gl.uniform1f(uniforms.born, born);
      gl.uniform1f(uniforms.seed, round % 97);
      gl.uniform1f(uniforms.before, part < BIRTH ? start : to);
      gl.uniform1f(uniforms.after, start + (to - start) * smooth(part / (BIRTH * 0.3)));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (canvas.dataset.live === undefined) canvas.dataset.live = "";

      const aim = aimRef.current;
      const near = smooth(born * 1.9);
      if (aim) {
        aim.style.transform = `scale(${1 + (1 - near) * (window.innerWidth <= 860 ? 0.2 : 0.5)})`;
        aim.style.opacity = String(0.6 + near * 0.4);
      }
      const percent = Math.round(born * 100);
      if (percent !== shown && countRef.current) {
        shown = percent;
        countRef.current.textContent = `${percent}%`;
      }
    };
    const onLost = () => {
      cancelAnimationFrame(frame);
      delete canvas.dataset.live;
    };

    const image = new Image();
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform2f(uniforms.size, image.naturalWidth, image.naturalHeight);
      resize();
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    image.src = src;

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.addEventListener("webglcontextlost", onLost);
    return () => {
      image.onload = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [src]);

  return (
    <>
      <canvas ref={ref} className="born" aria-hidden />
      <div ref={aimRef} className="login-aim" aria-hidden>
        <svg viewBox="0 0 100 44" preserveAspectRatio="none" fill="none" stroke="#fff">
          <path d="M0 11V0H9M91 0h9v11M100 33v11h-9M9 44H0V33" />
        </svg>
        <span ref={countRef} />
      </div>
    </>
  );
}
