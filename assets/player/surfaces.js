// Render the same deterministic terrain with WebGL 2 or the software fallback.
const spheres = new Map();
function geometry(N, m) {
  const prior = spheres.get(N);
  if (prior?.matrix === m) return prior;
  const values = prior?.values ?? new Float32Array(N * N * 5);
  const lat = prior?.lat ?? new Float32Array(N * N);
  const lx = -0.81 * m[0] - 0.49 * m[3] + 0.31 * m[6];
  const ly = -0.81 * m[1] - 0.49 * m[4] + 0.31 * m[7];
  const lz = -0.81 * m[2] - 0.49 * m[5] + 0.31 * m[8];
  for (let j = 0; j < N; j++) {
    const y = ((j + 0.5) * 2) / N - 1;
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) * 2) / N - 1,
        z2 = 1 - x * x - y * y;
      if (z2 <= 0) continue;
      const z = Math.sqrt(z2),
        offset = 5 * (j * N + i);
      const sun = -x * 0.81 - y * 0.49 + z * 0.31;
      const X = x * m[0] + y * m[3] + z * m[6],
        Y = x * m[1] + y * m[4] + z * m[7],
        Z = x * m[2] + y * m[5] + z * m[8];
      const latitude = Math.sqrt(Math.max(1e-9, 1 - Y * Y));
      lat[j * N + i] = Math.asin(clamp(Y, -1, 1)) / Math.PI + 0.5;
      values[offset] = Math.atan2(X, Z) / tau + 0.5;
      values[offset + 1] = sun;
      values[offset + 2] = (Z * lx - X * lz) / latitude;
      values[offset + 3] = (ly - Y * sun) / latitude;
      values[offset + 4] = (1 - z) ** 5;
    }
  }
  const cached = { matrix: m, values, lat };
  spheres.set(N, cached);
  return cached;
}

function terrain(g) {
  if (g.terrain) return g.terrain;
  const W = 1024,
    H = W / 2;
  const rng = random(hash(film.title + "/" + g.path));
  const grid = Float32Array.from({ length: 65536 }, rng);
  const fade = (t) => t * t * (3 - 2 * t);
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = fade(x - i),
      b = fade(y - j),
      k = (i + j * 256) & 65535;
    return (
      (grid[k] * (1 - a) + grid[(k + 1) & 65535] * a) * (1 - b) +
      (grid[(k + 256) & 65535] * (1 - a) + grid[(k + 257) & 65535] * a) * b
    );
  }
  const field = new Float32Array(W * H);
  // Sample two oblique projections of a unit globe. Both meet at the seam.
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI;
    const y = Math.sin(lat),
      scale = Math.cos(lat);
    for (let i = 0; i < W; i++) {
      const lon = (i / W) * tau,
        x = Math.sin(lon) * scale,
        z = Math.cos(lon) * scale;
      let a = 2.8 * x + z * 1.1,
        b = 2.8 * y - z * 1.4;
      a += noise(2 * a, 2 * b) * 0.45;
      b += noise(a, b) * 0.42;
      let sum = 0,
        amp = 0.55;
      for (let o = 0; o < 8; o++) {
        sum += amp * (0.72 * noise(a, b) + 0.28 * noise(b + z * 4, a - x * 3));
        const prev = a;
        a = 1.66 * a - 1.24 * b;
        b = 1.24 * prev + 1.66 * b;
        amp *= 0.53;
      }
      if (g.tone === 7) sum = 0.48 + 0.18 * Math.sin(38 * y + 6 * sum) + 0.44 * (sum - 0.5);
      field[j * W + i] = sum;
    }
  }
  const map = new Float32Array(W * H * 5);
  for (let i = 0; i < field.length; i++) {
    const height = field[i],
      sea = g.tone === 1 && height < 0.495,
      k = i * 5;
    const color = g.tone === 1 && !sea ? [182, 175, 140] : palettes[g.tone];
    const rock = 0.58 + 0.41 * clamp((height - 0.32) * 3) + 0.18 * Math.sin(height * 47);
    const albedo = sea ? 0.56 : rock + (rng() - 0.5) * 0.09;
    const slope = ((sea ? 0.5 : 11) * W) / 512;
    const west = i % W ? i - 1 : i + W - 1,
      east = (i + 1) % W ? i + 1 : i - W + 1;
    map[k] = (field[west] - field[east]) * slope;
    map[k + 1] = ((field[i - W] ?? height) - (field[i + W] ?? height)) * slope;
    for (let channel = 0; channel < 3; channel++) map[k + 2 + channel] = color[channel] * albedo;
  }
  return (g.terrain = { map, W, H });
}

// One shared WebGL canvas. Generate terrain on the sphere at the projected
// pixel density, without stretching a low-resolution latitude/longitude map.
let gpu;
function createGlobeRenderer() {
  const target = document.createElement("canvas");
  const gl = target.getContext("webgl2", {
    alpha: true,
    depth: false,
    antialias: false,
    premultipliedAlpha: true,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(
    gl.VERTEX_SHADER,
    `#version 300 es
    out vec2 pos;
    void main(){
      vec2 xy=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
      gl_Position=vec4(xy,0.,1.);
      pos=vec2(xy.x,-xy.y);
    }`,
  );
  attach(
    gl.FRAGMENT_SHADER,
    `#version 300 es
    precision highp float;
    in vec2 pos;
    out vec4 pixel;
    uniform sampler2D grid;
    uniform mat3 inverseView;
    uniform vec3 tint;
    uniform int kind;
    uniform float angle,diameter,lightScale;
    float noiseAt(vec2 p){
      vec2 f=fract(p);
      return textureLod(grid,(floor(p)+f*f*(3.-2.*f)+.5)/256.,0.).r;
    }
    void main(){
      float radius=length(pos);
      if(radius>1.+4./diameter) discard;
      float z=sqrt(max(0.,1.-dot(pos,pos)));
      vec3 n=vec3(pos,z);
      vec3 p=inverseView*n;
      float cs=cos(angle),sn=sin(angle);
      p.xz=mat2(cs,-sn,sn,cs)*p.xz;
      vec2 q=2.8*p.xy+p.z*vec2(1.1,-1.4);
      q.x+=noiseAt(q*2.)*.45;
      q.y+=noiseAt(vec2(q.x,q.y)*vec2(1.,2.))*.42;
      float h=0.,amp=.55;
      for(int i=0;i<11;i++){
        float band=1.-smoothstep(.26,.85,max(length(dFdx(q)),length(dFdy(q))));
        float detail=.72*noiseAt(q)+.28*noiseAt(q.yx+vec2(p.z*4.,-p.x*3.));
        h+=amp*mix(.5,detail,band);
        q=mat2(1.66,1.24,-1.24,1.66)*q; amp*=.53;
      }
      if(kind==7) h=.48+.18*sin(38.*p.y+6.*h)+.44*(h-.5);
      float sea=kind==1?1.-smoothstep(.493,.497,h):0.;
      vec3 color=kind==1?mix(vec3(182.,175.,140.),tint,sea):tint;
      float rock=.58+.41*clamp((h-.32)*3.,0.,1.)+.18*sin(h*47.);
      vec3 sun=vec3(-.81,-.49,.31);
      float direct=dot(n,sun);
      vec2 slope=vec2(dFdx(h),-dFdy(h))*(diameter*.5);
      float relief=-dot(slope,sun.xy-pos*direct)*mix(.093,.005,sea);
      float value=clamp(max(0.,direct+relief)*clamp((direct+.17)*4.,0.,1.),0.,1.);
      float brightness=(.047+sqrt(value)*1.15)*lightScale;
      float rim=pow(1.-z,5.)*(26.+150.*max(0.,direct));
      float alpha=clamp((1.-radius)*diameter*.5+.5,0.,1.);
      vec3 rgb=vec3(7.,9.,11.)+brightness*color*mix(rock,.56,sea)+rim;
      pixel=vec4(clamp(rgb/255.,0.,1.)*alpha,alpha);
    }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const loc = (name) => gl.getUniformLocation(program, name);
  const matrix = loc("inverseView"),
    angle = loc("angle"),
    diameter = loc("diameter");
  const tint = loc("tint"),
    kind = loc("kind"),
    lightScale = loc("lightScale");
  const grids = new Map(),
    limit = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  target.addEventListener("webglcontextlost", () => {
    gpu = null;
  });
  return (g, time, empty, m, size) => {
    if (gl.isContextLost()) return null;
    const n = Math.min(limit, Math.max(32, Math.ceil(size)));
    if (target.width < n || target.height < n) {
      const side = Math.min(limit, Math.ceil(n / 256) * 256);
      target.width = side;
      target.height = side;
    }
    if (!grids.has(g.id)) {
      const rng = random(hash(film.title + "/" + g.path));
      const noise = Uint8Array.from({ length: 65536 }, () => Math.round(rng() * 255));
      const tex = gl.createTexture();
      grids.set(g.id, tex);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, noise);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    gl.bindTexture(gl.TEXTURE_2D, grids.get(g.id));
    gl.viewport(0, target.height - n, n, n);
    // Clear everything: leftovers of a larger planet would bleed into the edges when scaled.
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniformMatrix3fv(matrix, false, m);
    gl.uniform1f(angle, tau * ((time * (0.009 + 0.0008 * g.id)) % 1));
    gl.uniform1f(diameter, n);
    gl.uniform3fv(tint, palettes[g.tone]);
    gl.uniform1i(kind, g.tone);
    gl.uniform1f(lightScale, empty ? 0.26 : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return { target, n };
  };
}

function paintSurface(c, g, time, empty, m, r) {
  const transform = c.getTransform();
  const scale = Math.hypot(transform.a, transform.b);
  const diameter = Math.ceil(2 * r * scale);
  const { e: x, f: y } = transform;
  if (
    x + diameter / 2 < 0 ||
    y + diameter / 2 < 0 ||
    x - diameter / 2 > c.canvas.width ||
    y - diameter / 2 > c.canvas.height
  )
    return;
  if (gpu === undefined) {
    try {
      gpu = typeof WebGL2RenderingContext === "undefined" ? null : createGlobeRenderer();
    } catch (error) {
      console.warn("Using software planet rendering", error);
      gpu = null;
    }
  }
  const frame = gpu?.(g, time, empty, m, diameter);
  if (frame) c.drawImage(frame.target, 0, 0, frame.n, frame.n, -r, -r, 2 * r, 2 * r);
  else c.drawImage(surface(g, time, empty, m, diameter), -r, -r, 2 * r, 2 * r);
}

function surface(g, orbit, empty, matrix, diameter) {
  // Bounded software path for browsers without WebGL 2.
  const N = diameter <= 256 ? 256 : diameter <= 512 ? 512 : 768;
  if (g.render?.sheet.width !== N) {
    const sheet = document.createElement("canvas");
    sheet.width = sheet.height = N;
    const context = sheet.getContext("2d");
    g.render = { sheet, context, image: context.createImageData(N, N) };
  }
  const { sheet, context, image } = g.render;
  const { map, W, H } = terrain(g),
    { values: geometryMap, lat } = geometry(N, matrix),
    pixels = image.data;
  const angle = orbit * (0.009 + 0.0008 * g.id);
  const rotation = W * (angle - Math.floor(angle));
  const mask = W - 1;
  for (let row = 0; row < N; row++) {
    const first = row * N,
      end = first + N;
    for (let i = first; i < end; i++) {
      const k = i * 5;
      if (!geometryMap[k]) continue;
      const base = Math.min(H - 1, Math.floor(lat[i] * H)) * W;
      const longitude = geometryMap[k] * W + rotation;
      const integer = longitude | 0,
        weight = longitude - integer;
      const p = (base + (integer & mask)) * 5,
        q = (base + ((integer + 1) & mask)) * 5;
      const east = map[p] + weight * (map[q] - map[p]);
      const north = map[p + 1] + weight * (map[q + 1] - map[p + 1]);
      const sun = geometryMap[k + 1];
      const relief = geometryMap[k + 2] * east + geometryMap[k + 3] * north;
      const value = Math.min(
        1,
        Math.max(0, sun + 0.45 * relief) * Math.min(1, Math.max(0, (sun + 0.17) * 4)),
      );
      const brightness = (0.047 + Math.sqrt(value) * 1.15) * (empty ? 0.26 : 1);
      const rim = geometryMap[k + 4] * (26 + 150 * Math.max(0, sun));
      const dest = i * 4;
      for (let b = 0; b < 3; b++) {
        const albedo = map[p + 2 + b] + weight * (map[q + 2 + b] - map[p + 2 + b]);
        pixels[dest + b] = 7 + b * 2 + brightness * albedo + rim;
      }
      pixels[dest + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return sheet;
}
