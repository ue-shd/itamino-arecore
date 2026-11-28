// ============================================================
//  shape.js — 玉（3D）を描く
// ============================================================
//  考え方
//   1. 玉の表面に「トゲの中心」を 細かさ(detail) 個、均等にばらまく（フィボナッチ球）。
//   2. 玉の各頂点について「いちばん近いトゲの中心までの角度」を前もって計算しておく。
//      （細かさが変わったときだけ計算し直す）
//   3. 毎フレーム、その角度から「どれだけ外へ出すか」を決めて頂点を動かす。
//        出す量 = 波全体値 × 時間の波 × 広がりの重み × トゲの形 × うごめき
// ============================================================

const Shape = (() => {
  const TAU = Math.PI * 2;
  const fract = x => x - Math.floor(x);
  const clamp01 = x => Math.min(1, Math.max(0, x));
  const smooth = u => u * u * (3 - 2 * u);
  const P = id => { const v = Params.get(id); return v === undefined ? FALLBACK[id] : v; };
  // params.js から項目を消したときに使う値
  const FALLBACK = { speed: 0, size: 1, focus: 1, saturation: 0.5, strength: 0.5,
                     spread: 1, sharpness: 0.5, interval: 1.2, detail: 14, gap: 0.7 };

  let T = null;            // three.js 関連をまとめたもの
  let canvas = null;
  let centersN = -1;       // 今の計算に使っているトゲの数
  let clock = 0;           // 時間の波の時計（秒）
  let wiggle = 0;          // うごめきの時計（速さで進み方が変わる）
  let lastPulseX = 0;
  const beatListeners = [];
  const state = { pulse: 0 };   // 今の時間の波（0〜1）。表示やデバイス送信で使う

  // ---------- 初期化 ----------
  function init(el) {
    canvas = el;
    if (!window.THREE) { showError('three.js を読み込めませんでした（lib/three.min.js を確認）'); return false; }
    try {
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setClearColor(0x000000, 0);
      renderer.outputEncoding = THREE.sRGBEncoding;
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      camera.position.z = 7.5;
      const [ws, hs] = CONFIG.sphereSegments;
      const geo = new THREE.SphereGeometry(1, ws, hs);
      const n = geo.attributes.position.count;
      const dsp = new Float32Array(n);
      const dspAttr = new THREE.BufferAttribute(dsp, 1);
      geo.setAttribute('aDisp', dspAttr);
      const uniforms = { uHue: { value: CONFIG.hue / 360 }, uSat: { value: 0.5 } };
      const mat = back => new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uBack: { value: back ? 1 : 0 } },
        transparent: true, depthWrite: false, side: back ? THREE.BackSide : THREE.FrontSide,
        vertexShader: VERT, fragmentShader: FRAG,
      });
      const backMesh = new THREE.Mesh(geo, mat(true));
      const frontMesh = new THREE.Mesh(geo, mat(false));
      backMesh.renderOrder = 0; frontMesh.renderOrder = 1;
      scene.add(backMesh, frontMesh);
      T = {
        renderer, scene, camera, geo, n, dsp, dspAttr,
        pos: geo.attributes.position, base: new Float32Array(geo.attributes.position.array),
        nearest: new Uint16Array(n), dist: new Float32Array(n), rho: 1,
        phases: [], meshes: [backMesh, frontMesh], q: new THREE.Quaternion(),
        w: 0, h: 0,
      };
      return true;
    } catch (err) {
      console.error(err);
      showError('このブラウザでは 3D（WebGL）が使えないようです');
      return false;
    }
  }

  function showError(msg) {
    const box = document.getElementById('stage-error');
    if (box) { box.textContent = msg; box.hidden = false; }
  }

  // ---------- トゲの中心を置き直す ----------
  function rebuildCenters(N) {
    centersN = N;
    // フィボナッチ球：N 個の点を球面にほぼ均等に並べる
    const cs = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = N === 1 ? 1 : 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y), a = i * golden;
      cs.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
    // 1つのトゲが受け持つ範囲（球面を N 等分した円の半径、ラジアン）
    T.rho = Math.acos(Math.max(-1, 1 - 2 / N)) * 1.05;
    T.phases = cs.map((_, i) => fract(Math.sin(i * 12.9898 + 4.1414) * 43758.5453) * TAU);
    const B = T.base;
    for (let v = 0; v < T.n; v++) {
      const x = B[v * 3], y = B[v * 3 + 1], z = B[v * 3 + 2];
      let best = -2, bi = 0;
      for (let i = 0; i < N; i++) {
        const d = x * cs[i][0] + y * cs[i][1] + z * cs[i][2];
        if (d > best) { best = d; bi = i; }
      }
      T.nearest[v] = bi;
      T.dist[v] = Math.acos(Math.min(1, best));
    }
  }

  // ---------- 時間の波 ----------
  //  間隔(interval) ごとに 1 回、山が来る。途切れ(gap) は谷でどこまで下がるか。
  function pulseAt(x) { return Math.pow(0.5 + 0.5 * Math.cos(TAU * x), 2); }

  // ---------- 毎フレーム ----------
  function update(dt) {
    if (!T) return;
    const N = Math.max(1, Math.round(P('detail')));
    if (N !== centersN) rebuildCenters(N);

    const speed = P('speed'), interval = Math.max(0.05, P('interval'));
    clock += dt / interval;                 // 間隔が変わっても波がとばないよう、割合で進める
    wiggle += dt * speed;
    const x = fract(clock);
    if (x < lastPulseX) beatListeners.forEach(fn => fn());   // 山を越えた瞬間
    lastPulseX = x;
    const gap = P('gap');
    const env = 1 - gap * (1 - pulseAt(x));
    state.pulse = env;

    // 玉が速さに合わせてゆっくり回る（指で回した分にも足される）
    T.q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dt * speed * 0.25));
    T.meshes.forEach(m => m.quaternion.copy(T.q));

    // 広がりの中心 ＝ いつも見ている人の正面寄り。玉の座標に直して使う
    const f = new THREE.Vector3(0.25, 0.3, 1).normalize().applyQuaternion(T.q.clone().invert());
    const spread = P('spread');
    const sigma = 0.12 + spread * 1.6;
    const whole = Math.pow(clamp01((spread - 0.7) / 0.3), 2);   // 1 に近いほど全体に出る

    const sharp = P('sharpness');
    const height = 0.2 + sharp * 1.3;       // 波の高さ
    const expo = 0.6 + sharp * 5.5;         // 先のとがり具合
    const amp = P('strength') * env;
    const rho = T.rho, ph = T.phases;
    const wigPhase = TAU * wiggle * 0.5;

    // うごめき：トゲごとに少しずつずれて伸び縮みする（速さ 0 なら止まる）
    const wig = ph.map(p => 0.62 + 0.38 * Math.sin(wigPhase + p));

    const Bs = T.base, Ps = T.pos.array, size = P('size');
    for (let v = 0; v < T.n; v++) {
      const bx = Bs[v * 3], by = Bs[v * 3 + 1], bz = Bs[v * 3 + 2];
      let w = 1;
      if (whole < 1) {
        const a = Math.acos(Math.max(-1, Math.min(1, bx * f.x + by * f.y + bz * f.z)));
        const g = Math.exp(-a * a / (2 * sigma * sigma));
        w = g + (1 - g) * whole;
      }
      const u = clamp01(1 - T.dist[v] / rho);
      const prof = Math.pow(smooth(u), expo);
      const D = amp * w * height * prof * wig[T.nearest[v]];
      const r = size * (1 + 0.45 * D);
      Ps[v * 3] = bx * r; Ps[v * 3 + 1] = by * r; Ps[v * 3 + 2] = bz * r;
      T.dsp[v] = D;
    }
    T.pos.needsUpdate = true;
    T.dspAttr.needsUpdate = true;
    T.geo.computeVertexNormals();

    T.meshes.forEach(m => { m.material.uniforms.uSat.value = P('saturation'); });
    // ピント：1 でくっきり、下げるほどぼやける（Rao 2015：強い痛み＝ピントが合う）
    const blur = (1 - P('focus')) * CONFIG.maxBlurPx;
    canvas.style.filter = blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : 'none';
  }

  function render() {
    if (!T) return;
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (T.w !== r.width || T.h !== r.height) {
      T.renderer.setPixelRatio(dpr);
      T.renderer.setSize(r.width, r.height, false);
      T.w = r.width; T.h = r.height;
      T.camera.aspect = r.width / Math.max(1, r.height);
      // 大きいトゲが出てもだいたい画面に収まる距離
      const fit = 4.2 / Math.min(1, T.camera.aspect);
      T.camera.position.z = fit / Math.tan(15 * Math.PI / 180) / 2;
      T.camera.updateProjectionMatrix();
    }
    T.renderer.render(T.scene, T.camera);
  }

  // ---------- 指・マウスで回す ----------
  function rotateBy(dx, dy) {
    if (!T) return;
    const ang = Math.hypot(dx, dy);
    if (ang <= 0) return;
    T.q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(dy, dx, 0).normalize(), ang));
  }
  function resetRotation() { if (T) T.q.identity(); }

  // ---------- シェーダ（前作のガラス調の玉に、色相・彩度を足したもの） ----------
  const VERT = `
    attribute float aDisp;
    varying float vDisp; varying vec3 vN; varying vec3 vV;
    void main() {
      vDisp = aDisp;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const FRAG = `
    uniform float uBack; uniform float uHue; uniform float uSat;
    varying float vDisp; varying vec3 vN; varying vec3 vV;
    vec3 hsl2rgb(float h, float s, float l) {
      vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
      return l + s * (k - 0.5) * (1.0 - abs(2.0 * l - 1.0));
    }
    void main() {
      vec3 N = normalize(vN); if (uBack > 0.5) N = -N;
      vec3 V = normalize(vV);
      float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 1.7);
      vec3 L = normalize(vec3(-0.6, 0.7, 0.8));
      float dif = max(dot(N, L), 0.0);
      float spec = pow(max(dot(reflect(-L, N), V), 0.0), 48.0);
      float f = fract(vDisp * 3.0 + 0.5);
      float contour = 1.0 - smoothstep(0.0, 0.05, min(f, 1.0 - f));
      vec3 body = hsl2rgb(uHue, uSat * 0.85, 0.58);
      vec3 ink  = hsl2rgb(uHue, uSat * 0.6, 0.24);
      // トゲの先ほど少し濃く
      body = mix(body, ink, clamp(vDisp * 0.35, 0.0, 0.4));
      vec3 col = mix(body, ink, fres * 0.8) + vec3(0.16) * dif * (1.0 - fres);
      col = mix(col, ink, contour * 0.35);
      col = mix(col, vec3(1.0), spec);
      float a = 0.68 + 0.26 * fres + 0.6 * spec + 0.1 * contour;
      if (uBack > 0.5) a *= 0.3;
      gl_FragColor = vec4(col, clamp(a, 0.0, 0.96));
    }`;

  return { init, update, render, rotateBy, resetRotation, state,
           onBeat: fn => beatListeners.push(fn) };
})();
