import { useEffect, useRef } from "react";

/**
 * Живой пейзаж. Глубина берётся из яркости снимка: чем темнее хребет, тем он ближе.
 * По ней слои сдвигаются за курсором и прокруткой, а туман проходит между хребтами.
 * Подходит только для снимков с воздушной перспективой. Под холстом остаётся обычный <img>.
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
uniform vec2 cover;
uniform vec2 focus;
uniform vec2 pointer;
uniform float time, scroll, busy;

float hash(vec2 p) { p = fract(p * vec2(127.34, 311.71)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < 4; i++) { sum += amp * noise(p); p = p * 2.03 + 17.1; amp *= 0.5; }
  return sum;
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

void main() {
  // Координаты снимка как у object-fit: cover, с запасом на сдвиг
  vec2 uv = vec2(v.x, 1.0 - v.y);
  uv = (uv - 0.5) * 0.94 * cover + 0.5 + focus * (1.0 - cover);
  float near = 1.0 - smoothstep(0.16, 0.72, luma(textureLod(photo, uv, 4.0).rgb));
  vec2 shift = pointer * vec2(0.011, 0.005) * cover * (near + 0.12);
  shift.y += scroll * 0.05 * cover.y * (near - 0.35);
  uv += shift;

  vec3 base = texture(photo, uv).rgb;
  float light = luma(base);
  float y = uv.y;

  // Дальний туман закрыт ближними хребтами, ближний стелется по долине
  float wide = cover.x / cover.y;
  vec2 q = vec2(uv.x * wide, uv.y) * vec2(3.2, 11.0);
  float warp = fbm(q * 0.6 + time * 0.02);
  float far = fbm(q + vec2(-time * 0.055, warp * 1.4));
  float close = fbm(q * vec2(0.62, 0.7) + vec2(-time * 0.1, warp * 2.0 + 9.0));
  far = smoothstep(0.42, 0.82, far + busy * 0.22) * smoothstep(0.38, 0.5, y) * (1.0 - smoothstep(0.66, 0.78, y)) * smoothstep(0.22, 0.42, light);
  close = smoothstep(0.46, 0.86, close + busy * 0.26) * smoothstep(0.5, 0.66, y) * (1.0 - smoothstep(0.8, 1.02, y));
  vec3 mist = mix(vec3(0.93, 0.82, 0.72), vec3(0.62, 0.68, 0.66), smoothstep(0.42, 0.74, y));
  vec3 c = mix(base, mist, far * 0.62);
  c = mix(c, mist, close * (0.4 + busy * 0.25));

  // Солнце за горизонтом медленно дышит
  float breath = 0.5 + 0.5 * sin(time * 0.22);
  float glow = exp(-pow((y - 0.36) * 6.0, 2.0)) * exp(-pow((v.x - 0.68 - 0.06 * sin(time * 0.07)) * 1.7, 2.0));
  c += vec3(0.13, 0.065, 0.02) * glow * (0.35 + breath);
  c += (hash(gl_FragCoord.xy + fract(time)) - 0.5) * 0.012;
  color = vec4(c, 1.0);
}`;

const FOCUS: [number, number] = [0, -0.04];

export function LivingPhoto({ src, busy }: { src: string; busy: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;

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
      console.warn("LivingPhoto", gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, "a");
    gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const uniforms = {
      cover: at("cover"),
      focus: at("focus"),
      pointer: at("pointer"),
      time: at("time"),
      scroll: at("scroll"),
      busy: at("busy"),
    };
    const texture = gl.createTexture();

    let frame = 0;
    let ratio = 0;
    let last = 0;
    let clock = 12;
    const target = { x: 0, y: 0 };
    const eased = { x: 0, y: 0, busy: 0 };

    const resize = () => {
      // Телефону — вдвое чётче, большому окну — экономнее: число пикселей примерно одно
      const sharp = canvas.clientWidth <= 860 ? 2 : 1.5;
      const scale = Math.min(window.devicePixelRatio || 1, sharp, 1800 / Math.max(1, canvas.clientWidth));
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      // Пока экран прокручен или вкладка скрыта, видеокарту не занимаем
      const scroll = window.scrollY / Math.max(1, canvas.clientHeight);
      if (scroll > 1 || now - last < 15) return;
      const delta = Math.min(0.05, (now - last) / 1000);
      last = now;
      clock += delta;
      const ease = 1 - Math.exp(-delta * 3);
      eased.x += (target.x - eased.x) * ease;
      eased.y += (target.y - eased.y) * ease;
      eased.busy += ((busyRef.current ? 1 : 0) - eased.busy) * ease * 0.5;
      const view = canvas.width / canvas.height;
      gl.uniform2f(uniforms.cover, Math.min(1, view / ratio), Math.min(1, ratio / view));
      gl.uniform2f(uniforms.focus, ...FOCUS);
      gl.uniform2f(uniforms.pointer, eased.x, eased.y);
      gl.uniform1f(uniforms.time, clock);
      gl.uniform1f(uniforms.scroll, Math.max(0, scroll));
      gl.uniform1f(uniforms.busy, eased.busy);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      canvas.dataset.live = "";
    };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      target.x = (event.clientX / window.innerWidth) * 2 - 1;
      target.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    const onLost = () => {
      cancelAnimationFrame(frame);
      delete canvas.dataset.live;
    };

    const image = new Image();
    image.onload = () => {
      ratio = image.naturalWidth / image.naturalHeight;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      resize();
      frame = requestAnimationFrame(draw);
    };
    image.src = src;

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("pointermove", onPointer, { passive: true });
    canvas.addEventListener("webglcontextlost", onLost);
    return () => {
      image.onload = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.deleteTexture(texture);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [src]);

  return <canvas ref={ref} className="living" aria-hidden />;
}
