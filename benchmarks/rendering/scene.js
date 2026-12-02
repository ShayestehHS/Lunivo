(() => {
  const scene = document.querySelector('#scene');
  const surfaces = document.querySelector('#surfaces');
  const shared = document.querySelector('#shared');
  const mode = document.querySelector('#mode');
  const count = document.querySelector('#count');
  const status = document.querySelector('#status');
  const reveal = document.querySelector('#reveal');
  const image = new Image();
  const blurred = new Image();
  let wallpaper = 0, slide = 0, gl, program, texture, lost = false, draws = 0;
  const params = new URLSearchParams(location.search);
  const asset = params.get('asset') === '4k' ? '4k' : 'hd';
  image.src = `/images/${asset}.png`;
  blurred.src = `/images/${asset}-blur.png`;
  function activeMode() {
    if (mode.value === 'backdrop' && !CSS.supports('backdrop-filter', 'blur(1px)')) return 'css';
    if (mode.value === 'svg' && !CSS.supports('filter', 'url(#ripple)')) return 'css';
    if (mode.value === 'webgl' && (!initGL() || lost)) return 'css';
    return mode.value;
  }
  function initGL() {
    if (lost) return false;
    if (gl) return true;
    gl = shared.getContext('webgl', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) return false;
    function shader(type, source) {
      const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      return s;
    }
    program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, 'attribute vec2 p; varying vec2 uv; void main(){uv=(p+1.0)*0.5;gl_Position=vec4(p,0.,1.);}'));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, 'precision highp float; varying vec2 uv; uniform sampler2D img; uniform vec2 size; uniform vec4 rect; uniform float light; void main(){vec2 edge=min(gl_FragCoord.xy-rect.xy,rect.xy+rect.zw-gl_FragCoord.xy); if(length(max(vec2(20.)-edge,0.))>20.) discard; vec2 q=vec2(uv.x,1.-uv.y); vec4 c=texture2D(img,q)*0.4; c+=texture2D(img,q+vec2(8.,0.)/size)*0.15; c+=texture2D(img,q-vec2(8.,0.)/size)*0.15; c+=texture2D(img,q+vec2(0.,8.)/size)*0.15; c+=texture2D(img,q-vec2(0.,8.)/size)*0.15; c.rgb=mix(c.rgb,1.-(1.-c.rgb)*(22./255.),light); gl_FragColor=mix(c,vec4(0.85,0.93,1.,1.),0.2); }'));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,1,1]), gl.STATIC_DRAW);
    const pos = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(pos); gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return true;
  }
  function draw() {
    if (!image.complete || !image.naturalWidth) return;
    const selected = activeMode();
    status.value = selected === mode.value ? selected : `${mode.value} → ${selected}`;
    scene.style.backgroundImage = `url(${image.src})`;
    scene.style.backgroundPosition = wallpaper ? 'right bottom' : 'center';
    scene.style.backgroundSize = '100% 100%';
    scene.style.backgroundColor = wallpaper ? '#e9e9e9' : '#26343d';
    scene.style.backgroundBlendMode = wallpaper ? 'screen' : 'normal';
    surfaces.replaceChildren();
    shared.style.display = selected === 'webgl' ? 'block' : 'none';
    for (let i=0; i<Number(count.value); i++) {
      const el = document.createElement('article'); el.className = `surface ${selected}`;
      if (['svg','precomputed'].includes(selected)) {
        const layer = document.createElement('div'); layer.className = 'layer';
        layer.style.backgroundImage = `url(${selected === 'svg' ? image.src : blurred.src})`;
        el.append(layer);
      }
      if (selected === 'canvas') el.append(document.createElement('canvas'));
      const label = document.createElement('span'); label.textContent = `Surface ${(i + slide) % 8 + 1}`; el.append(label); surfaces.append(el);
    }
    const w = scene.clientWidth, h = scene.clientHeight;
    const group = surfaces.getBoundingClientRect();
    const cutoff = group.left + group.width * Number(reveal.value) / 100;
    for (const el of surfaces.children) {
      const r = el.getBoundingClientRect();
      const hidden = Math.max(0, Math.min(1, (r.right - cutoff) / r.width));
      el.style.clipPath = hidden ? `inset(0 ${hidden * 100}% 0 0)` : 'none';
      const layer = el.querySelector('.layer');
      if (layer) { layer.style.backgroundSize = `${w}px ${h}px`; layer.style.backgroundPosition = `${-r.left}px ${-r.top}px`; if (wallpaper) { layer.style.backgroundColor = '#e9e9e9'; layer.style.backgroundBlendMode = 'screen'; } }
      const canvas = el.querySelector('canvas');
      if (canvas) {
        canvas.width = Math.ceil(r.width); canvas.height = Math.ceil(r.height);
        const ctx = canvas.getContext('2d'); ctx.filter = 'blur(12px)';
        ctx.drawImage(image, -r.left, -r.top, w, h); ctx.filter = 'none';
        if (wallpaper) { ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = '#e9e9e9'; ctx.fillRect(0,0,r.width,r.height); ctx.globalCompositeOperation = 'source-over'; }
        ctx.fillStyle = '#d9efff44'; ctx.fillRect(0,0,r.width,r.height);
      }
    }
    if (selected === 'webgl') {
      shared.width = w; shared.height = h; gl.viewport(0,0,w,h); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindTexture(gl.TEXTURE_2D, texture); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.uniform2f(gl.getUniformLocation(program, 'size'), w, h); gl.uniform1f(gl.getUniformLocation(program, 'light'), wallpaper);
      gl.enable(gl.SCISSOR_TEST);
      for (const el of surfaces.children) { const r = el.getBoundingClientRect(); gl.scissor(Math.floor(r.left), Math.floor(h-r.bottom), Math.ceil(r.width), Math.ceil(r.height)); gl.uniform4f(gl.getUniformLocation(program, 'rect'), r.left, h-r.bottom, r.width, r.height); gl.drawArrays(gl.TRIANGLE_STRIP,0,4); }
      gl.disable(gl.SCISSOR_TEST);
    }
    shared.style.clipPath = `inset(0 ${Math.max(0, w-cutoff)}px 0 0)`;
    draws++;
  }
  shared.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; draw(); });
  shared.addEventListener('webglcontextrestored', () => { gl = null; program = null; texture = null; lost = false; draw(); });
  image.addEventListener('load', draw); blurred.addEventListener('load', draw);
  mode.addEventListener('change', draw); count.addEventListener('change', draw); reveal.addEventListener('input', draw);
  document.querySelector('#wallpaper').addEventListener('click', () => { wallpaper ^= 1; draw(); });
  document.querySelector('#previous').addEventListener('click', () => { slide = (slide+7)%8; draw(); });
  document.querySelector('#next').addEventListener('click', () => { slide = (slide+1)%8; draw(); });
  window.addEventListener('resize', draw);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) draw(); });
  window.glassFixture = { draw, get draws() { return draws; }, get context() { return gl; } };
})();
