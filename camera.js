/* TapeCam — buildless, no external services. The HUD is never burned into the clip. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const video = $('camera');
  let canvas = $('output');
  let stream = null, renderer = null, recorder = null, capture = null;
  let busy = false, finalizing = false, portrait = true, facing = 'environment';
  let fish = false, zoom = 1, targetZoom = 1, direction = 0, nativeWide = false;
  let raf = null, videoCallback = null, previous = 0, lastDraw = 0;
  let frameCount = 0, sampleTime = 0, measuredFPS = 0, startedAt = 0;
  let extras = null;
  let clipURL = null, clipFile = null, timer = null, wakeLock = null;
  const recording = () => recorder && recorder.state !== 'inactive';
  const status = message => { $('status').textContent = message; };
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const stopTracks = media => media?.getTracks().forEach(track => track.stop());
  const captureFPS = () => Math.min(Number($('fps').value), stream?.getVideoTracks()[0]?.getSettings().frameRate || 30);
  const timecode = seconds => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60].map(n => String(n).padStart(2, '0')).join(':');

  function createExtraSettings() {
    const group = document.createElement('div');
    group.innerHTML = `
      <h2>Imagem</h2>
      <label>Look <select id="look"><option value="0">Padrão</option><option value="1">VX suave</option></select></label>
      <label>Saída <select id="outputMode"><option value="0">DV</option><option value="1">Tape / VHS</option></select></label>
      <label>Contorno VHS <input id="edgeRing" type="checkbox"></label>
      <label>Cor deslocada intensa <input id="heavyChroma" type="checkbox"></label>
      <label>Emulação VX <input id="vxEnabled" type="checkbox" checked></label>
      <h2>Zoom e fisheye</h2>
      <label>Velocidade W/T <select id="zoomSpeed"><option value="0.5">Lenta</option><option value="1.4" selected>Média</option><option value="3">Rápida</option></select></label>
      <p>Zoom digital até 20×. Ampliações maiores reduzem o detalhe.</p>
      <label>Lente fisheye física <input id="attachedLens" type="checkbox"></label>
      <p>Com lente física, a distorção digital fica desativada.</p>
      <h2>Visor</h2>
      <label>Zebra <input id="zebra" type="checkbox"></label>
      <label>Histograma <input id="histogram" type="checkbox"></label>
      <p>Zebra indica áreas claras acima de 95%. As duas ferramentas aparecem apenas no visor.</p>
      <h2>Câmera</h2>
      <p>Ative a câmera. Os controles compatíveis serão liberados.</p>
      <label>Obturador <select id="shutter" disabled><option value="auto">Automático</option><option value="60">1/60</option><option value="120">1/120</option><option value="250">1/250</option><option value="500">1/500</option></select></label>
      <label>Compensação EV <input id="exposureEV" type="range" min="-3" max="3" step="0.1" value="0" disabled><output id="evValue">0</output></label>
      <label>Travar exposição <input id="lockExposure" type="checkbox" disabled></label>
      <label>Travar foco <input id="lockFocus" type="checkbox" disabled></label>
      <label>Balanço de branco <select id="whiteBalance" disabled><option value="auto">Automático</option><option value="locked">Travado</option><option value="5800">5800 K</option><option value="3200">3200 K</option></select></label>
      <label>Lanterna <input id="torch" type="checkbox" disabled></label>
      <p id="hardwareActual">Câmera desligada.</p>
      <p id="hardwareStatus" role="status"></p>
      <h2>Microfone</h2>
      <label>Entrada <select id="microphone"><option value="">Automática</option></select></label>
      <button id="refreshMics" type="button">ATUALIZAR MICROFONES</button>
      <p id="micActual">Entradas externas aparecem quando o sistema e o navegador as disponibilizam.</p>
      <h2>Recursos do iPhone</h2>
      <p>Intensidade da lanterna, estabilização da câmera e botões de volume precisam de integração nativa para controle previsível. Use o bloqueio de orientação do próprio iPhone.</p>
    `;
    $('power').before(group);
    const scopes = document.createElement('canvas');
    scopes.id = 'scopes'; scopes.width = 160; scopes.height = 120;
    scopes.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    $('output').after(scopes);
    const overlay = scopes.getContext('2d');
    const sample = document.createElement('canvas');
    sample.width = 160; sample.height = 120;
    const sampleContext = sample.getContext('2d', { willReadFrequently: true });
    let lastScope = 0;
    const savedIds = ['look','outputMode','edgeRing','heavyChroma','vxEnabled','zoomSpeed','attachedLens','zebra','histogram'];
    try {
      const saved = JSON.parse(localStorage.getItem('tapecam-settings-v2') || '{}');
      for (const id of savedIds) {
        if (!(id in saved)) continue;
        const input = $(id);
        if (input.type === 'checkbox') input.checked = saved[id] === true;
        else if ([...input.options].some(option => option.value === saved[id])) input.value = saved[id];
      }
    } catch {}
    for (const id of savedIds) $(id).addEventListener('change', () => {
      const saved = Object.fromEntries(savedIds.map(key => [key, $(key).type === 'checkbox' ? $(key).checked : $(key).value]));
      try { localStorage.setItem('tapecam-settings-v2', JSON.stringify(saved)); } catch {}
    });
    const cameraTrack = () => stream?.getVideoTracks()[0];
    const capabilities = () => cameraTrack()?.getCapabilities?.() || {};
    const inRange = (range, value) => range && value >= range.min && value <= range.max;
    async function applyHardware(input, constraints) {
      const track = cameraTrack();
      if (!track) return;
      const valueBefore = track.getSettings();
      input.disabled = true;
      try {
        await track.applyConstraints({ advanced: [constraints] });
        const actual = track.getSettings();
        const confirmed = Object.entries(constraints).every(([key, value]) => typeof value === 'number'
          ? typeof actual[key] === 'number' && Math.abs(actual[key] - value) <= Math.max(0.01, Math.abs(value)*0.02)
          : actual[key] === value);
        if (!confirmed) {
          const restore = Object.fromEntries(Object.keys(constraints).filter(key => valueBefore[key] !== undefined).map(key => [key,valueBefore[key]]));
          if (Object.keys(restore).length) await track.applyConstraints({ advanced: [restore] }).catch(() => {});
          throw new Error('O navegador não confirmou esse ajuste.');
        }
        $('hardwareStatus').textContent = 'Ajuste confirmado pela câmera.';
      } catch (error) {
        $('hardwareStatus').textContent = error.message;
      } finally { refreshHardware(busy || recording() || finalizing); }
    }
    $('exposureEV').onchange = () => applyHardware($('exposureEV'), { exposureCompensation: Number($('exposureEV').value) });
    $('exposureEV').oninput = () => { $('evValue').textContent = Number($('exposureEV').value).toFixed(1); };
    $('shutter').onchange = () => {
      const value = $('shutter').value;
      applyHardware($('shutter'), value === 'auto' ? { exposureMode:'continuous' } : { exposureMode:'manual', exposureTime:10000 / Number(value) });
    };
    $('lockExposure').onchange = () => {
      const info = cameraTrack()?.getSettings() || {};
      applyHardware($('lockExposure'), $('lockExposure').checked
        ? { exposureMode:'manual', exposureTime:info.exposureTime, ...(info.iso !== undefined ? {iso:info.iso} : {}) }
        : { exposureMode:'continuous' });
    };
    $('lockFocus').onchange = () => {
      const info = cameraTrack()?.getSettings() || {};
      applyHardware($('lockFocus'), $('lockFocus').checked ? { focusMode:'manual', focusDistance:info.focusDistance } : { focusMode:'continuous' });
    };
    $('whiteBalance').onchange = () => {
      const value = $('whiteBalance').value;
      applyHardware($('whiteBalance'), value === 'auto' ? { whiteBalanceMode:'continuous' }
        : { whiteBalanceMode:'manual', colorTemperature:value === 'locked' ? cameraTrack().getSettings().colorTemperature : Number(value) });
    };
    $('torch').onchange = () => applyHardware($('torch'), { torch:$('torch').checked });
    function refreshHardware(locked) {
      const caps = capabilities();
      const info = cameraTrack()?.getSettings() || {};
      $('microphone').disabled = locked;
      $('refreshMics').disabled = locked;
      const modes = (key, mode) => caps[key]?.includes(mode);
      $('shutter').disabled = locked || !modes('exposureMode','manual') || !modes('exposureMode','continuous') || !caps.exposureTime;
      for (const option of $('shutter').options) option.disabled = option.value !== 'auto' && !inRange(caps.exposureTime,10000/Number(option.value));
      $('exposureEV').disabled = locked || !caps.exposureCompensation;
      if (caps.exposureCompensation) {
        for (const key of ['min','max','step']) if (caps.exposureCompensation[key] !== undefined) $('exposureEV')[key] = caps.exposureCompensation[key];
      }
      $('exposureEV').value = info.exposureCompensation ?? 0;
      $('evValue').textContent = Number($('exposureEV').value).toFixed(1);
      $('lockExposure').disabled = locked || !modes('exposureMode','manual') || !modes('exposureMode','continuous') || info.exposureTime === undefined;
      $('lockExposure').checked = info.exposureMode === 'manual';
      $('lockFocus').disabled = locked || !modes('focusMode','manual') || !modes('focusMode','continuous') || info.focusDistance === undefined;
      $('lockFocus').checked = info.focusMode === 'manual';
      $('whiteBalance').disabled = locked || !modes('whiteBalanceMode','manual') || !modes('whiteBalanceMode','continuous') || !caps.colorTemperature;
      for (const option of $('whiteBalance').options) {
        option.disabled = option.value === 'locked' ? info.colorTemperature === undefined : option.value !== 'auto' && !inRange(caps.colorTemperature,Number(option.value));
      }
      $('whiteBalance').value = info.whiteBalanceMode === 'manual' ? 'locked' : 'auto';
      $('shutter').value = info.exposureMode === 'manual' ? [...$('shutter').options].find(option => Math.abs(10000/Number(option.value)-(info.exposureTime || 0))<1)?.value || 'auto' : 'auto';
      $('torch').disabled = busy || finalizing || !caps.torch;
      $('torch').checked = info.torch === true;
      $('hardwareActual').textContent = !stream ? 'Câmera desligada.' : [
        info.exposureTime ? 'Obturador 1/' + Math.round(10000/info.exposureTime) : '',
        info.iso !== undefined ? 'ISO ' + info.iso : '',
        info.colorTemperature !== undefined ? info.colorTemperature + ' K' : ''
      ].filter(Boolean).join(' · ') || 'A câmera não informou exposição, ISO ou temperatura. Controles indisponíveis ficam desativados.';
      $('micActual').textContent = stream ? 'Entrada atual: ' + (stream.getAudioTracks()[0]?.label || 'sem áudio') : 'Ative a câmera para listar os microfones autorizados.';
      if (renderer) for (const id of ['look','outputMode','edgeRing','heavyChroma','attachedLens']) $(id).disabled = renderer.name !== 'WebGL';
    }
    $('refreshMics').onclick = async () => {
      try {
        const selected = $('microphone').value;
        const available = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput');
        $('microphone').replaceChildren(new Option('Automática',''));
        available.forEach((device,index) => $('microphone').add(new Option(device.label || 'Microfone ' + (index+1),device.deviceId)));
        if (available.some(device => device.deviceId === selected)) $('microphone').value = selected;
      } catch { $('micActual').textContent = 'Ative a câmera e autorize o microfone para listar as entradas.'; }
    };
    $('microphone').onchange = () => { if (stream) startCamera($('device').value); };
    function clearScopes() { overlay.clearRect(0,0,160,120); }
    function drawScopes(now) {
      if (now - lastScope < 200) return;
      lastScope = now; clearScopes();
      if (!$('zebra').checked && !$('histogram').checked) return;
      sampleContext.drawImage(canvas,0,0,160,120);
      const data = sampleContext.getImageData(0,0,160,120).data;
      const bins = new Uint32Array(64);
      overlay.fillStyle = 'rgba(255,65,65,.65)';
      for (let y=0; y<120; y++) for (let x=0; x<160; x++) {
        const index = (y*160+x)*4;
        const level = Math.round(data[index]*0.2126+data[index+1]*0.7152+data[index+2]*0.0722);
        bins[Math.min(63,level>>2)]++;
        if ($('zebra').checked && level >= 242 && (x+y)%6<3) overlay.fillRect(x,y,1,1);
      }
      if ($('histogram').checked) {
        overlay.fillStyle = 'rgba(0,0,0,.7)'; overlay.fillRect(46,92,68,24);
        overlay.fillStyle = 'white';
        const maximum = Math.max(...bins,1);
        bins.forEach((count,index) => overlay.fillRect(48+index,114-count/maximum*20,1,count/maximum*20));
      }
    }
    return { refreshHardware, drawScopes, clearScopes };
  }

  function resize() {
    canvas.width = portrait ? 480 : 640;
    canvas.height = portrait ? 640 : 480;
    $('viewfinder').classList.toggle('landscape', !portrait);
    $('ratio').textContent = portrait ? '3:4' : '4:3';
    $('ratio').setAttribute('aria-label', `Formato do vídeo: ${portrait ? '3 por 4' : '4 por 3'}`);
  }

  function createRenderer() {
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    if (!gl) return createFallback();
    const vertex = `attribute vec2 position; varying vec2 uv; void main(){uv=(position+1.0)*0.5;gl_Position=vec4(position,0.0,1.0);}`;
    const fragment = `precision mediump float;
      varying vec2 uv;
      uniform sampler2D image;
      uniform vec2 crop, resolution;
      uniform float zoom, distortion, vignette, retro, time, vxLook, tape, edgeRing, heavyChroma;
      float random(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*437.58);}
      void main(){
        vec2 p=(uv-0.5)*2.0;
        float radius=dot(p,p);
        // Normalize by the largest radial scale (the frame corners).
        // This keeps every output pixel inside the source image at every intensity.
        float radialScale=(1.0+distortion*radius)/(1.0+distortion);
        float fillScale=(1.0+2.0*distortion)/(1.0+distortion);
        p*=radialScale/fillScale;
        vec2 source=0.5+p*0.5*crop/zoom;
        if(any(lessThan(source,vec2(0.0)))||any(greaterThan(source,vec2(1.0)))){gl_FragColor=vec4(0.0,0.0,0.0,1.0);return;}
        vec3 original=texture2D(image,source).rgb;
        float shift=(1.5+tape*(heavyChroma>0.5?5.0:2.0))/resolution.x;
        vec3 color=vec3(texture2D(image,clamp(source+vec2(shift,0.0),0.0,1.0)).r, original.g, texture2D(image,clamp(source-vec2(shift,0.0),0.0,1.0)).b);
        float luma=dot(color,vec3(0.299,0.587,0.114));
        color=mix(vec3(luma),color,0.8);
        color=(color-0.5)*1.09+0.52;
        color*=vec3(1.025,1.015,0.96);
        color+=(random(floor(uv*resolution))-0.5)*0.045;
        color-=mod(floor(uv.y*resolution.y),2.0)*0.012;
        color=mix(original,color,retro);
        vec3 nearby=(texture2D(image,clamp(source+vec2(1.0/resolution.x,0.0),0.0,1.0)).rgb+texture2D(image,clamp(source-vec2(1.0/resolution.x,0.0),0.0,1.0)).rgb)*0.5;
        color=mix(color,nearby,0.3*vxLook*retro);
        color+=vxLook*retro*max(nearby-0.72,0.0)*0.22;
        color.r+=vxLook*retro*color.g*0.025;
        color=mix(color,color*0.93+vec3(0.06,0.045,0.035),tape);
        color+=tape*edgeRing*(original-nearby)*0.7;
        color*=1.0-vignette*smoothstep(0.25,1.65,radius)*0.88;
        gl_FragColor=vec4(clamp(color,0.0,1.0),1.0);
      }`;
    function shader(type, source) {
      const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Não foi possível preparar o efeito WebGL.');
      return s;
    }
    try {
      const program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('WebGL indisponível.');
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]), gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      const names = ['crop', 'resolution', 'zoom', 'distortion', 'vignette', 'retro', 'time', 'vxLook', 'tape', 'edgeRing', 'heavyChroma'];
      const uniforms = Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)]));
      return { name: 'WebGL', draw(now) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
        const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
        gl.uniform2f(uniforms.crop, canvas.width / (scale * video.videoWidth), canvas.height / (scale * video.videoHeight));
        gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
        gl.uniform1f(uniforms.zoom, zoom);
        gl.uniform1f(uniforms.distortion, fish && !$('attachedLens').checked ? Number($('distortion').value) * 0.85 : 0);
        gl.uniform1f(uniforms.vignette, Number($('vignette').value));
        gl.uniform1f(uniforms.retro, $('vxEnabled').checked ? Number($('retro').value) : 0);
        gl.uniform1f(uniforms.vxLook, Number($('look').value));
        gl.uniform1f(uniforms.tape, Number($('outputMode').value));
        gl.uniform1f(uniforms.edgeRing, $('edgeRing').checked ? 1 : 0);
        gl.uniform1f(uniforms.heavyChroma, $('heavyChroma').checked ? 1 : 0);
        gl.uniform1f(uniforms.time, (now % 100000) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }};
    } catch {
      // A canvas already bound to WebGL cannot be reused for a 2D context.
      const replacement = canvas.cloneNode(); canvas.replaceWith(replacement); canvas = replacement;
      resize(); return createFallback();
    }
  }

  function createFallback() {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Este navegador não disponibilizou um renderizador de vídeo.');
    $('fisheye').disabled = true; $('distortion').disabled = true;
    return { name: '2D (sem fisheye)', draw() {
      const w = canvas.width, h = canvas.height;
      const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
      const sw = w / scale / zoom, sh = h / scale / zoom;
      const retro = $('vxEnabled').checked ? Number($('retro').value) : 0;
      ctx.filter = `saturate(${1 - retro * 0.2}) contrast(${1 + retro * 0.09}) sepia(${retro * 0.12})`;
      ctx.drawImage(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, 0, 0, w, h);
      ctx.filter = 'none';
      const gradient = ctx.createRadialGradient(w/2, h/2, Math.min(w,h)*0.2, w/2, h/2, Math.max(w,h)*0.7);
      gradient.addColorStop(0, 'transparent'); gradient.addColorStop(1, `rgba(0,0,0,${Number($('vignette').value)*0.8})`);
      ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    }};
  }

  function syncControls() {
    const active = !!stream, locked = busy || recording() || finalizing;
    for (const id of ['flip', 'power']) $(id).disabled = !active || locked;
    for (const id of ['ratio', 'fps', 'audio', 'device']) $(id).disabled = locked;
    for (const id of ['zoom', 'wide', 'tele', 'one']) $(id).disabled = !active || busy;
    $('ultrawide').disabled = !active || locked || !hasWide();
    $('startCamera').disabled = locked;
    extras?.refreshHardware(locked);
    $('record').disabled = !active || busy || finalizing || typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function';
  }

  function hasWide() {
    const range = stream?.getVideoTracks()[0]?.getCapabilities?.().zoom;
    return range && range.min <= 0.5 && range.max >= 1;
  }

  function haltFrames() {
    if (raf !== null) cancelAnimationFrame(raf);
    if (videoCallback !== null) video.cancelVideoFrameCallback?.(videoCallback);
    raf = videoCallback = null; direction = 0;
  }

  function stopCamera() {
    haltFrames(); stopTracks(stream); stream = null; video.srcObject = null;
    extras?.clearScopes();
    canvas.hidden = true; $('startCamera').hidden = false;
    $('fpsStatus').textContent = '-- FPS'; $('lens').textContent = '--';
    syncControls();
  }

  async function devices() {
    try {
      const current = stream.getVideoTracks()[0].getSettings().deviceId;
      const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      $('device').replaceChildren(new Option('Automática', ''));
      cameras.forEach((d, i) => $('device').add(new Option(d.label || `Câmera ${i + 1}`, d.deviceId)));
      if (cameras.some(d => d.deviceId === current)) $('device').value = current;
    } catch { /* Device enumeration is optional; the active camera remains usable. */ }
  }

  async function startCamera(deviceId = '') {
    if (busy || recording() || finalizing) return;
    busy = true; stopCamera(); syncControls(); status('Conectando câmera e microfone…');
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('Abra pelo Live Server em localhost no PC ou por HTTPS no iPhone.');
      const constraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: Number($('fps').value) } };
      if (deviceId) constraints.deviceId = { exact: deviceId };
      else constraints.facingMode = { ideal: facing };
      stream = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: $('audio').checked ? { ...($('microphone').value ? { deviceId: { exact: $('microphone').value } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false } : false });
      video.srcObject = stream; await video.play();
      if (!renderer) renderer = createRenderer();
      const track = stream.getVideoTracks()[0];
      const info = track.getSettings();
      facing = info.facingMode || facing;
      nativeWide = false; zoom = targetZoom = 1; $('zoom').value = '1';
      const range = track.getCapabilities?.().zoom;
      if (range && range.min <= 1 && range.max >= 1) await track.applyConstraints({ advanced: [{ zoom: 1 }] }).catch(() => {});
      $('lens').textContent = facing === 'user' ? 'FRONT' : 'REAR';
      $('diagnostics').textContent = `${info.width || '?'} × ${info.height || '?'} · câmera configurada em ${Math.round(info.frameRate || 0) || '?'} FPS · saída ${canvas.width} × ${canvas.height} · ${renderer.name}. O visor mede os quadros processados (FX); a gravação pode variar.`;
      track.addEventListener('ended', () => {
        if (stream?.getVideoTracks()[0] !== track) return;
        if (recording()) stopRecording();
        stopCamera(); status('A câmera foi desconectada. Ative novamente para continuar.');
      }, { once: true });
      canvas.hidden = false; $('startCamera').hidden = true;
      previous = lastDraw = 0; frameCount = 0; sampleTime = performance.now();
      schedule(); await devices();
      const reduced = info.frameRate && info.frameRate < Number($('fps').value) - 1;
      status(`${$('audio').checked ? 'Câmera e áudio prontos.' : 'Câmera pronta, sem áudio.'}${reduced ? ` O aparelho disponibilizou ${Math.round(info.frameRate)} FPS.` : ''}${renderer.name.startsWith('2D') ? ' Fisheye indisponível sem WebGL.' : ''}`);
      if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) status('Prévia disponível. Este navegador não oferece a gravação com efeitos.');
    } catch (error) {
      stopCamera();
      const messages = {
        NotAllowedError: 'Permissão negada. Libere câmera e microfone nas permissões do navegador. Você também pode desmarcar “Gravar áudio” e tentar novamente.',
        NotFoundError: 'Nenhuma câmera foi encontrada. Conecte uma câmera ou abra no celular.',
        NotReadableError: 'A câmera está ocupada. Feche outros aplicativos que estejam usando a câmera.',
        OverconstrainedError: 'Essa câmera não oferece a configuração solicitada. Selecione Automática e 30 FPS.'
      };
      status(messages[error.name] || error.message);
    } finally { busy = false; syncControls(); }
  }

  function schedule() {
    if (!stream) return;
    if (video.requestVideoFrameCallback) videoCallback = video.requestVideoFrameCallback(draw);
    else raf = requestAnimationFrame(draw);
  }

  function draw(now) {
    if (!stream) return;
    const dt = previous ? Math.min((now - previous) / 1000, 0.1) : 1/30; previous = now;
    targetZoom = clamp(targetZoom + direction * dt * Number($('zoomSpeed').value), 1, 20);
    zoom += (targetZoom - zoom) * (1 - Math.exp(-dt * 9));
    $('zoom').value = String(targetZoom);
    $('zoomValue').textContent = `${(zoom * (nativeWide ? 0.5 : 1)).toFixed(1).replace('.', ',')}×`;
    if (video.readyState >= 2 && video.videoWidth && now - lastDraw >= 1000 / captureFPS() - 2) {
      try { renderer.draw(now); extras?.drawScopes(now); } catch {
        if (recording()) stopRecording(); stopCamera(); status('A imagem foi interrompida. Ative a câmera novamente.'); return;
      }
      lastDraw = now; frameCount++;
    }
    if (now - sampleTime >= 1000) {
      measuredFPS = Math.round(frameCount * 1000 / (now - sampleTime));
      $('fpsStatus').textContent = `${measuredFPS} FX`;
      $('fpsStatus').title = 'Quadros por segundo processados; a taxa do arquivo pode variar.';
      sampleTime = now; frameCount = 0;
    }
    schedule();
  }

  async function nativeZoom(value) {
    if (busy || recording() || finalizing || !stream) return;
    const track = stream.getVideoTracks()[0];
    const range = track.getCapabilities?.().zoom;
    if (!range || value < range.min || value > range.max) return;
    busy = true; syncControls();
    try {
      await track.applyConstraints({ advanced: [{ zoom: value }] });
      const actual = track.getSettings().zoom;
      if (actual === undefined || Math.abs(actual - value) > 0.05) throw new Error('O navegador não confirmou a troca de zoom.');
      nativeWide = value === 0.5; zoom = targetZoom = 1;
      status(nativeWide ? 'Zoom 0,5× confirmado pela câmera.' : 'Zoom da câmera em 1×.');
    } catch (error) { status(error.message); }
    finally { busy = false; syncControls(); }
  }

  async function releaseWakeLock() { const lock = wakeLock; wakeLock = null; try { await lock?.release(); } catch {} }
  function recordingUI(active) {
    $('record').classList.toggle('recording', active);
    $('recStatus').classList.toggle('recording', active);
    $('recStatus').textContent = active ? '● REC' : '● STBY';
    $('record').setAttribute('aria-label', active ? 'Parar gravação' : 'Gravar vídeo');
    syncControls();
  }

  function startRecording() {
    if (!stream || busy || finalizing || recording()) return;
    const chunks = [];
    try {
      capture = canvas.captureStream(captureFPS());
      // Clone audio so stopping the recording does not switch off the live microphone.
      stream.getAudioTracks().forEach(track => capture.addTrack(track.clone()));
      const candidates = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'];
      const mimeType = candidates.find(type => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(capture, { ...(mimeType ? { mimeType } : {}), videoBitsPerSecond: 5000000 });
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        status('A gravação foi interrompida pelo navegador. Tentando recuperar o trecho capturado.');
        if (recording()) stopRecording();
      };
      recorder.onstop = () => {
        clearInterval(timer); timer = null; stopTracks(capture); capture = null; releaseWakeLock();
        const type = chunks[0]?.type || recorder.mimeType || 'video/webm';
        const blob = new Blob(chunks, { type });
        recorder = null; finalizing = false; recordingUI(false);
        if (!blob.size) { status('O navegador não entregou dados de vídeo. Tente um clipe curto em 30 FPS.'); return; }
        if (clipURL) URL.revokeObjectURL(clipURL);
        const extension = type.includes('mp4') ? 'mp4' : 'webm';
        const filename = `TapeCam-${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
        clipFile = new File([blob], filename, { type }); clipURL = URL.createObjectURL(blob);
        $('playback').src = clipURL; $('download').href = clipURL; $('download').download = filename;
        $('gallery').disabled = false; $('clip').hidden = false;
        $('share').hidden = !(navigator.canShare?.({ files: [clipFile] }));
        status(`Vídeo pronto (${(blob.size / 1048576).toFixed(1)} MB). Salve antes de fechar ou atualizar.`);
      };
      recorder.start(1000); startedAt = performance.now();
      $('timer').textContent = '00:00:00';
      timer = setInterval(() => { $('timer').textContent = timecode((performance.now() - startedAt) / 1000); }, 250);
      recordingUI(true); status('Gravando. Mantenha o TapeCam aberto e a tela desbloqueada.');
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(lock => {
        if (recording()) wakeLock = lock; else lock.release();
      }).catch(() => {});
    } catch (error) {
      stopTracks(capture); capture = null; recorder = null; recordingUI(false);
      status(`Não foi possível iniciar a gravação: ${error.message}`);
    }
  }

  function stopRecording() {
    if (!recording()) return;
    finalizing = true;
    recorder.stop(); clearInterval(timer); recordingUI(false); status('Preparando vídeo para salvar…');
  }

  $('startCamera').onclick = () => startCamera($('device').value);
  $('power').onclick = () => { stopCamera(); status('Câmera e microfone desligados.'); };
  $('flip').onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; startCamera(); };
  $('device').onchange = () => { if (stream) startCamera($('device').value); };
  $('fps').onchange = $('audio').onchange = () => { if (stream) startCamera($('device').value); };
  $('settings').onclick = () => { $('panel').hidden = !$('panel').hidden; $('settings').setAttribute('aria-expanded', String(!$('panel').hidden)); };
  function setFish(value) {
    fish = value; $('normal').classList.toggle('active', !fish); $('fisheye').classList.toggle('active', fish);
    $('normal').setAttribute('aria-pressed', String(!fish)); $('fisheye').setAttribute('aria-pressed', String(fish));
  }
  $('normal').onclick = () => setFish(false); $('fisheye').onclick = () => setFish(true);
  $('ratio').onclick = () => { if (!recording() && !busy && !finalizing) { portrait = !portrait; resize(); } };
  $('zoom').oninput = event => { targetZoom = Number(event.target.value); };
  for (const [id, sign] of [['wide', -1], ['tele', 1]]) {
    const button = $(id);
    button.onpointerdown = event => { if (button.disabled) return; direction = sign; button.setPointerCapture(event.pointerId); };
    button.onpointerup = button.onpointercancel = button.onlostpointercapture = () => { direction = 0; };
    button.onclick = event => { if (event.detail === 0) targetZoom = clamp(targetZoom + sign * 0.2, 1, 20); };
  }
  $('ultrawide').onclick = () => nativeZoom(0.5);
  $('one').onclick = () => { targetZoom = nativeWide && recording() ? 2 : 1; if (nativeWide && !recording()) nativeZoom(1); };
  $('record').onclick = () => recording() ? stopRecording() : startRecording();
  $('gallery').onclick = () => { $('clip').hidden = !$('clip').hidden; if (!$('clip').hidden) $('clip').scrollIntoView({ behavior: 'instant', block: 'nearest' }); };
  $('share').onclick = async () => {
    try { await navigator.share({ files: [clipFile], title: 'TapeCam' }); }
    catch (error) { if (error.name !== 'AbortError') status('Não foi possível compartilhar. Use SALVAR VÍDEO.'); }
  };
  document.addEventListener('visibilitychange', () => {
    direction = 0;
    if (document.hidden && recording()) stopRecording();
  });
  window.addEventListener('blur', () => { direction = 0; });
  window.addEventListener('pagehide', () => { if (recording()) stopRecording(); stopCamera(); releaseWakeLock(); });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault(); if (recording()) stopRecording(); stopCamera();
    status('O sistema interrompeu o WebGL. Salve o vídeo disponível e recarregue o app.');
  });
  extras = createExtraSettings();
  resize(); syncControls();
  if ('serviceWorker' in navigator && window.isSecureContext && !['localhost', '127.0.0.1'].includes(location.hostname)) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }
})();
