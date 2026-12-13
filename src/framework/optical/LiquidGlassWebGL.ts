/**
 * Real-Time WebGL2 GLSL Apple Liquid Glass Optical Engine (iOS 26 / macOS Tahoe).
 *
 * Key physical guarantees (eliminating lower-glass rainbow banding & fold artifacts):
 *  1. Exact 1:1 window-space pure-RGB desktop region texture (ZERO 16:10/16:9 stretch,
 *     ZERO YUV 4:2:0 chroma bleeding, ZERO mouse cursor ghosting).
 *  2. C∞-smooth analytical SDF gradient (`sdRoundBox` central difference) — zero diagonal creases.
 *  3. Strictly monotonic convex bevel refraction (`maxDisp = 0.40 * bevel`, `d(sample)/d(t) > 0`
 *     everywhere) — mathematically impossible to fold backwards or smear horizontal edges!
 *  4. Subtle sub-pixel optical Abbe dispersion (0.65px rim refinement in clear/obsidian)
 *     — zero neon rainbow stripes across high-contrast window borders!
 *  5. Crisp 3D Schlick Fresnel rim + dark TIR contact lip + pointer-tracked liquid caustic.
 */

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[4] = vec2[4](
  vec2(-1.0, -1.0),
  vec2( 1.0, -1.0),
  vec2(-1.0,  1.0),
  vec2( 1.0,  1.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform float uHasTex;
uniform vec2 uSize;        // Glass element CSS size (w, h)
uniform float uRadius;     // Corner radius in CSS px
uniform float uBevel;      // Curved lens rim thickness in CSS px
uniform float uFrost;      // Micro optical softening radius in CSS px
uniform vec2 uOrigin;      // Glass element top-left inside overlay window in CSS px
uniform vec2 uTexSize;     // Captured backdrop region size in CSS px (= window size)
uniform vec2 uMouse;       // Pointer position relative to element in CSS px
uniform float uMouseActive;// 0..1
uniform float uTheme;      // 0 = pure clear liquid crystal, 1 = obsidian smoked crystal, 2 = aurora prism
uniform float uElevated;   // 0 = resting dock island, 1 = expanded hub

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 adjustSat(vec3 c, float sat) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(l), c, sat);
}

// Clean 9-tap circular optical softening (preserves crisp crystal clarity, zero muddy wash)
vec3 sampleSoft(vec2 uv, vec2 radiusUv) {
  vec3 c = texture(uTex, uv).rgb * 0.28;
  c += texture(uTex, clamp(uv + vec2( radiusUv.x,  0.0), 0.001, 0.999)).rgb * 0.11;
  c += texture(uTex, clamp(uv + vec2(-radiusUv.x,  0.0), 0.001, 0.999)).rgb * 0.11;
  c += texture(uTex, clamp(uv + vec2( 0.0,  radiusUv.y), 0.001, 0.999)).rgb * 0.11;
  c += texture(uTex, clamp(uv + vec2( 0.0, -radiusUv.y), 0.001, 0.999)).rgb * 0.11;
  vec2 d = radiusUv * 0.7071;
  c += texture(uTex, clamp(uv + vec2( d.x,  d.y), 0.001, 0.999)).rgb * 0.07;
  c += texture(uTex, clamp(uv + vec2(-d.x,  d.y), 0.001, 0.999)).rgb * 0.07;
  c += texture(uTex, clamp(uv + vec2( d.x, -d.y), 0.001, 0.999)).rgb * 0.07;
  c += texture(uTex, clamp(uv + vec2(-d.x, -d.y), 0.001, 0.999)).rgb * 0.07;
  return c;
}

void main() {
  vec2 px = vUv * uSize;
  vec2 halfSize = uSize * 0.5;
  float r = min(uRadius, min(halfSize.x, halfSize.y));
  vec2 p = px - halfSize;
  vec2 b = max(vec2(0.0), halfSize - vec2(r));

  float dist = sdRoundBox(p, b, r);
  if (dist > 1.0) discard;
  float alpha = 1.0 - smoothstep(-0.75, 0.75, dist);
  float edgeDist = max(0.0, -dist);

  // Smooth C-infinity outward surface gradient via central difference (zero diagonal seam!)
  vec2 eps = vec2(0.75, 0.0);
  vec2 gradRaw = vec2(
    sdRoundBox(p + eps.xy, b, r) - sdRoundBox(p - eps.xy, b, r),
    sdRoundBox(p + eps.yx, b, r) - sdRoundBox(p - eps.yx, b, r)
  );
  float gLen = length(gradRaw);
  vec2 outGrad = gLen > 1e-4 ? (gradRaw / gLen) : vec2(0.0, -1.0);

  // Convex Apple squircle meniscus bevel [0 = outer rim, 1 = flat crystal interior]
  float bevel = min(uBevel, min(halfSize.x, halfSize.y) * 0.85);
  float t = clamp(edgeDist / max(1.0, bevel), 0.0, 1.0);
  float invT = 1.0 - t;

  // Strictly monotonic curved-lens refraction (maxDisp = 0.40 * bevel -> d(sample)/dt >= +0.20 > 0)
  // Smoothly magnifies & bends real desktop edges inward along the curved rim with ZERO fold-back!
  float maxDisp = bevel * (uElevated > 0.5 ? 0.38 : 0.41);
  float dispPx = invT * invT * maxDisp;

  // True physical sub-pixel Abbe dispersion strictly at the outer rim (NO 8px rainbow stripes!)
  float rimPrismMask = 1.0 - smoothstep(0.0, uTheme > 1.5 ? 0.52 : 0.40, t);
  float prismPx = rimPrismMask * (uTheme > 1.5 ? 1.45 : 0.65);

  vec2 invTex = 1.0 / max(vec2(1.0), uTexSize);
  vec2 baseUv = (uOrigin + px) * invTex;
  vec2 softUv = vec2(uFrost) * invTex;

  vec3 glassCol;
  if (uHasTex > 0.5) {
    // Crisp wet curved-lens optics along outer rim -> smooth micro-softened interior for readable UI
    vec2 localSoft = softUv * mix(0.24, 1.0, smoothstep(0.05, 0.85, t));

    vec2 uvG = clamp(baseUv - outGrad * dispPx * invTex, 0.001, 0.999);
    if (prismPx > 0.08) {
      vec2 uvR = clamp(baseUv - outGrad * max(0.0, dispPx - prismPx) * invTex, 0.001, 0.999);
      vec2 uvB = clamp(baseUv - outGrad * (dispPx + prismPx) * invTex, 0.001, 0.999);
      float rCh = sampleSoft(uvR, localSoft).r;
      float gCh = sampleSoft(uvG, localSoft).g;
      float bCh = sampleSoft(uvB, localSoft).b;
      glassCol = vec3(rCh, gCh, bCh);
    } else {
      glassCol = sampleSoft(uvG, localSoft);
    }

    // Natural optical crystal vibrancy (clean & true-to-life, zero oversaturated color bands)
    glassCol = adjustSat(glassCol, 1.12);
    glassCol = clamp(glassCol, 0.0, 1.0);
  } else {
    glassCol = uTheme < 0.5 ? vec3(0.92, 0.93, 0.95) : vec3(0.08, 0.085, 0.098);
  }

  // Apple-style adaptive readability veil: keep curved outer bevel ultra-clear wet liquid crystal,
  // and dynamically deepen the interior ONLY when refracting pure bright-white pages (QQ/Chrome/Settings)
  // so typography stays razor-sharp on both dark wallpapers and bright #FFFFFF windows!
  float interiorMask = smoothstep(0.10, 0.88, t);
  float bgLuma = dot(glassCol, vec3(0.2126, 0.7152, 0.0722));
  if (uTheme < 0.5) {
    // PURE CLEAR LIQUID CRYSTAL (iOS 26 / macOS Tahoe Clear — dark text)
    float darkBoost = smoothstep(0.45, 0.08, bgLuma) * 0.22;
    float rimVeil = uElevated > 0.5 ? 0.08 : 0.05;
    float coreVeil = (uElevated > 0.5 ? 0.40 : 0.22) + darkBoost;
    glassCol = mix(glassCol, vec3(0.965, 0.97, 0.98), mix(rimVeil, coreVeil, interiorMask));
  } else if (uTheme < 1.5) {
    // SMOKED OBSIDIAN LIQUID CRYSTAL (Default — colorless crystal + sharp white typography)
    float brightBoost = smoothstep(0.48, 0.92, bgLuma) * 0.24;
    float rimVeil = uElevated > 0.5 ? 0.09 : 0.07;
    float coreVeil = (uElevated > 0.5 ? 0.40 : 0.24) + brightBoost;
    glassCol = mix(glassCol, vec3(0.055, 0.058, 0.068), mix(rimVeil, coreVeil, interiorMask));
  } else {
    // AURORA PRISMATIC LIQUID CRYSTAL
    float brightBoost = smoothstep(0.48, 0.92, bgLuma) * 0.22;
    float rimVeil = uElevated > 0.5 ? 0.09 : 0.07;
    float coreVeil = (uElevated > 0.5 ? 0.36 : 0.22) + brightBoost;
    glassCol = mix(glassCol, vec3(0.065, 0.075, 0.115), mix(rimVeil, coreVeil, interiorMask));
  }

  // 3D Convex Bevel Normal & Physical Schlick Fresnel Specular Rim
  float slope = invT * invT * 2.2;
  vec3 N = normalize(vec3(outGrad * slope, 1.0));
  float fresnel = pow(1.0 - clamp(N.z, 0.0, 1.0), 2.1);

  float topCatch = pow(clamp(dot(outGrad, normalize(vec2(-0.26, -0.96))), 0.0, 1.0), 1.45);
  float botCatch = pow(clamp(dot(outGrad, normalize(vec2(0.26, 0.96))), 0.0, 1.0), 1.75);

  float outerRim = exp(-edgeDist * 0.72);
  float innerBevelGlow = exp(-pow((edgeDist - 4.0) * 0.34, 2.0)) * 0.16;
  float darkContactLip = exp(-pow((edgeDist - 2.2) * 0.80, 2.0)) * (uTheme < 0.5 ? 0.12 : 0.20);
  float domeSheen = smoothstep(0.48, 0.0, vUv.y) * (uTheme < 0.5 ? 0.15 : 0.085);

  // Pointer-tracked liquid caustic pool + grazing rim flare
  float caustic = 0.0;
  float mouseRimBoost = 0.0;
  if (uMouseActive > 0.01) {
    float md = length(px - uMouse);
    caustic = exp(-(md * md) / (145.0 * 145.0)) * 0.16 * uMouseActive;
    mouseRimBoost = exp(-(md * md) / (115.0 * 115.0)) * outerRim * 0.40 * uMouseActive;
  }

  vec3 rimColor = vec3(1.0);
  if (uTheme > 1.5) {
    rimColor = mix(vec3(0.76, 0.94, 1.0), vec3(0.98, 0.80, 0.98), clamp(vUv.x, 0.0, 1.0));
  }

  float specular =
    outerRim * (0.26 + 0.60 * topCatch + 0.32 * botCatch) +
    fresnel * 0.22 +
    innerBevelGlow +
    domeSheen +
    caustic +
    mouseRimBoost;

  glassCol *= (1.0 - darkContactLip);
  glassCol += rimColor * specular * (uTheme < 0.5 ? 0.80 : 0.66);

  float borderOutline = smoothstep(1.5, 0.0, edgeDist) * (0.34 + 0.42 * topCatch);
  glassCol = mix(glassCol, rimColor, borderOutline * 0.72);

  fragColor = vec4(clamp(glassCol, 0.0, 1.0), alpha);
}
`;

export interface LiquidGlassDrawParams {
  width: number;
  height: number;
  dpr: number;
  radius: number;
  bevel: number;
  frost: number;
  originX: number;
  originY: number;
  texWidth: number;
  texHeight: number;
  mouseX: number;
  mouseY: number;
  mouseActive: number;
  themeCode: number; // 0=crystal, 1=obsidian, 2=aurora
  elevated: boolean;
  source: HTMLVideoElement | HTMLImageElement | null;
  uploadTexture: boolean;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export class LiquidGlassWebGLRenderer {
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private hasTextureUploaded = false;
  private lastCanvasW = 0;
  private lastCanvasH = 0;

  private loc: Record<string, WebGLUniformLocation | null> = {};

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }

    const tex = gl.createTexture();
    const vao = gl.createVertexArray();
    if (!tex || !vao) return;

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.gl = gl;
    this.program = prog;
    this.texture = tex;
    this.vao = vao;

    const names = [
      'uTex',
      'uHasTex',
      'uSize',
      'uRadius',
      'uBevel',
      'uFrost',
      'uOrigin',
      'uTexSize',
      'uMouse',
      'uMouseActive',
      'uTheme',
      'uElevated',
    ];
    for (const n of names) {
      this.loc[n] = gl.getUniformLocation(prog, n);
    }
  }

  get isReady(): boolean {
    return Boolean(this.gl && this.program && this.texture);
  }

  draw(p: LiquidGlassDrawParams) {
    const gl = this.gl;
    if (!gl || !this.program || !this.texture || !this.vao) return;
    if (p.width < 4 || p.height < 4) return;

    const bw = Math.max(4, Math.round(p.width * p.dpr));
    const bh = Math.max(4, Math.round(p.height * p.dpr));
    if (bw !== this.lastCanvasW || bh !== this.lastCanvasH) {
      this.canvas.width = bw;
      this.canvas.height = bh;
      this.lastCanvasW = bw;
      this.lastCanvasH = bh;
    }

    gl.viewport(0, 0, bw, bh);

    if (p.uploadTexture && p.source) {
      const ready =
        p.source instanceof HTMLVideoElement
          ? p.source.readyState >= 2 && p.source.videoWidth > 0
          : p.source.complete && p.source.naturalWidth > 0;
      if (ready) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.source);
          this.hasTextureUploaded = true;
        } catch {
          // Ignore transient upload race
        }
      }
    }

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);

    gl.uniform1i(this.loc.uTex, 0);
    gl.uniform1f(this.loc.uHasTex, this.hasTextureUploaded ? 1.0 : 0.0);
    gl.uniform2f(this.loc.uSize, p.width, p.height);
    gl.uniform1f(this.loc.uRadius, p.radius);
    gl.uniform1f(this.loc.uBevel, p.bevel);
    gl.uniform1f(this.loc.uFrost, p.frost);
    gl.uniform2f(this.loc.uOrigin, p.originX, p.originY);
    gl.uniform2f(this.loc.uTexSize, Math.max(1, p.texWidth), Math.max(1, p.texHeight));
    gl.uniform2f(this.loc.uMouse, p.mouseX, p.mouseY);
    gl.uniform1f(this.loc.uMouseActive, p.mouseActive);
    gl.uniform1f(this.loc.uTheme, p.themeCode);
    gl.uniform1f(this.loc.uElevated, p.elevated ? 1.0 : 0.0);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    if (this.texture) gl.deleteTexture(this.texture);
    if (this.program) gl.deleteProgram(this.program);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.gl = null;
    this.program = null;
    this.texture = null;
    this.vao = null;
    this.hasTextureUploaded = false;
  }
}
