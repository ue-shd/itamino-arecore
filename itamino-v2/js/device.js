// ============================================================
//  device.js — 物理デバイスからの入力（と、デバイスへの出力）
// ============================================================
//  つなぎ方は3つ。どれも最後は feed(文字列) に入る。
//    1. USBシリアル（Web Serial）… パソコンの Chrome / Edge。マイコンを USB でつなぐ
//    2. WebSocket                 … マイコンが Wi-Fi で WebSocket サーバーになる
//    3. テスト入力               … 画面から手で値を送る（デバイスが無くても試せる）
//
//  受け取る文字列（1行 = 1メッセージ）の書き方。どれでもよい：
//    {"distance": 34.5, "tag": "A1B2C3D4"}      ← JSON
//    distance:34.5,tag:A1B2C3D4                 ← 名前:値 をカンマ区切り
//    distance=34.5 tag=A1B2C3D4                 ← 名前=値 を空白区切り
//
//  「名前」をチャンネルと呼ぶ。チャンネルの値をパラメータに反映するルールは2種類：
//    ・数値の対応づけ（mappings）：distance 5〜80 → 間隔 0.2〜3秒 のように変換
//    ・タグの対応づけ（tagMaps） ：tag が "A1B2C3D4" になったら プリセット「鋭い」を適用
//  対応づけが無いチャンネルでも、名前がパラメータの id（例：interval）と同じなら、
//  その値をそのまま（パラメータの単位で）使う。
// ============================================================

const Device = (() => {
  const STORE_KEY = 'itamino-v2-device';
  const listeners = [];
  const emit = (type, data) => listeners.forEach(fn => fn(type, data));

  const channels = {};      // { 名前: { value, min, max, count, t } }
  let settings = {
    mappings: [],           // { id, channel, param, inMin, inMax, invert, smooth, enabled }
    tagMaps: [],            // { id, channel, tag, preset }
    presets: {},            // { 名前: { paramId: 値, ... } }
    baud: 115200,
    wsUrl: 'ws://192.168.4.1:81',
    sendParams: false,
    sendBeat: false,
  };
  const smoothState = {};   // 対応づけごとのなめらか化した現在値
  const targets = {};       // 対応づけごとの目標値
  const lastTag = {};       // チャンネルごとの直前のタグ

  // ---------- 保存 ----------
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s) settings = { ...settings, ...s };
    } catch (e) { console.warn('設定を読めませんでした', e); }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch (e) { /* 保存できない環境 */ }
    emit('settings');
  }
  const uid = () => Math.random().toString(36).slice(2, 9);

  // ---------- 受け取った文字列を読む ----------
  function parseLine(line) {
    line = line.trim();
    if (!line) return null;
    if (line[0] === '{') {
      try { return JSON.parse(line); } catch (e) { return null; }
    }
    const out = {};
    line.split(/[,\s]+/).forEach(part => {
      const m = part.match(/^([A-Za-z_][\w-]*)\s*[:=]\s*(.+)$/);
      if (m) out[m[1]] = m[2];
    });
    return Object.keys(out).length ? out : null;
  }

  let lineBuf = '';
  function feed(text) {
    lineBuf += text;
    const lines = lineBuf.split(/\r?\n/);
    lineBuf = lines.pop();                 // 最後の行は途中かもしれないので残す
    lines.forEach(handleLine);
  }
  function feedLine(line) { handleLine(line); }

  function handleLine(line) {
    const msg = parseLine(line);
    emit('raw', line);
    if (!msg) return;
    const now = performance.now();
    Object.entries(msg).forEach(([name, raw]) => {
      const num = typeof raw === 'number' ? raw : (/^-?\d+(\.\d+)?$/.test(String(raw).trim()) ? parseFloat(raw) : NaN);
      const value = isNaN(num) ? String(raw) : num;
      const ch = channels[name] || (channels[name] = { value, min: Infinity, max: -Infinity, count: 0, t: now });
      ch.value = value; ch.count++; ch.t = now;
      if (typeof value === 'number') { ch.min = Math.min(ch.min, value); ch.max = Math.max(ch.max, value); }
      apply(name, value);
    });
    emit('channels');
  }

  function apply(name, value) {
    let used = false;
    if (typeof value === 'number') {
      settings.mappings.forEach(m => {
        if (!m.enabled || m.channel !== name || Params.get(m.param) === undefined) return;
        let r = (value - m.inMin) / ((m.inMax - m.inMin) || 1);
        r = Math.min(1, Math.max(0, r));
        if (m.invert) r = 1 - r;
        targets[m.id] = Params.fromRatio(m.param, r);
        if (!(m.id in smoothState)) smoothState[m.id] = targets[m.id];
        used = true;
      });
    } else {
      settings.tagMaps.forEach(t => {
        if (t.channel !== name || t.tag !== value) return;
        used = true;
        if (lastTag[name] === value) return;          // 同じタグが続く間は1回だけ
        applyPreset(t.preset, 'device');
      });
      lastTag[name] = value;
    }
    // 対応づけが無く、名前がパラメータと同じなら、そのまま使う
    if (!used && typeof value === 'number' && Params.get(name) !== undefined) Params.set(name, value, 'device');
  }

  // 毎フレーム呼ぶ：なめらか化しながらパラメータへ反映
  function tick(dt) {
    settings.mappings.forEach(m => {
      if (!m.enabled || !(m.id in targets)) return;
      const tau = Math.max(0, m.smooth || 0);
      const k = tau <= 0 ? 1 : 1 - Math.exp(-dt / tau);
      smoothState[m.id] += (targets[m.id] - smoothState[m.id]) * k;
      if (Params.get(m.param) !== smoothState[m.id]) Params.set(m.param, smoothState[m.id], 'device');
    });
  }

  // ---------- プリセット ----------
  function savePreset(name) {
    if (!name) return;
    settings.presets[name] = Params.snapshot();
    save();
  }
  function applyPreset(name, from = 'ui') {
    const p = settings.presets[name];
    if (!p) return;
    Object.entries(p).forEach(([id, v]) => Params.set(id, v, from));
    emit('preset', name);
  }
  function deletePreset(name) { delete settings.presets[name]; save(); }

  // ---------- 対応づけの編集 ----------
  function addMapping(channel, param) {
    const ch = channels[channel];
    const hasRange = ch && isFinite(ch.min) && ch.max > ch.min;
    settings.mappings.push({ id: uid(), channel, param: param || Params.defs[0].id,
      inMin: hasRange ? ch.min : 0, inMax: hasRange ? ch.max : 100, invert: false, smooth: 0.15, enabled: true });
    save();
  }
  function updateMapping(id, patch) {
    const m = settings.mappings.find(x => x.id === id);
    if (m) { Object.assign(m, patch); delete targets[id]; delete smoothState[id]; save(); }
  }
  function removeMapping(id) { settings.mappings = settings.mappings.filter(x => x.id !== id); save(); }
  function addTagMap(channel, tag, preset) {
    settings.tagMaps.push({ id: uid(), channel, tag, preset });
    save();
  }
  function removeTagMap(id) { settings.tagMaps = settings.tagMaps.filter(x => x.id !== id); save(); }

  // ---------- つなぐ：USBシリアル ----------
  let port = null, reader = null, writer = null, ws = null;
  let connection = 'none';   // 'none' | 'serial' | 'ws'
  const serialSupported = () => 'serial' in navigator;

  async function connectSerial() {
    if (!serialSupported()) {
      emit('status', 'このブラウザは USB シリアルに対応していません（パソコンの Chrome / Edge で開いてください）');
      return;
    }
    await disconnect();
    try {
      port = await navigator.serial.requestPort();
      await port.open({ baudRate: Number(settings.baud) || 115200 });
      connection = 'serial';
      emit('status', `USBシリアルに接続しました（${settings.baud} bps）`);
      const enc = new TextEncoderStream();
      enc.readable.pipeTo(port.writable);
      writer = enc.writable.getWriter();
      const dec = new TextDecoderStream();
      port.readable.pipeTo(dec.writable).catch(() => {});
      reader = dec.readable.getReader();
      (async () => {
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) feed(value);
          }
        } catch (e) { /* 切断 */ }
        if (connection === 'serial') { connection = 'none'; emit('status', 'USBシリアルが切れました'); }
      })();
    } catch (e) {
      connection = 'none';
      emit('status', 'USBシリアルに接続できませんでした：' + e.message);
    }
  }

  // ---------- つなぐ：WebSocket ----------
  async function connectWS(url) {
    await disconnect();
    settings.wsUrl = url || settings.wsUrl; save();
    try {
      ws = new WebSocket(settings.wsUrl);
    } catch (e) { emit('status', 'アドレスが正しくありません：' + e.message); return; }
    emit('status', `${settings.wsUrl} に接続しています…`);
    ws.onopen = () => { connection = 'ws'; emit('status', `WebSocket に接続しました（${settings.wsUrl}）`); };
    ws.onmessage = ev => { if (typeof ev.data === 'string') feed(ev.data.endsWith('\n') ? ev.data : ev.data + '\n'); };
    ws.onerror = () => emit('status', 'WebSocket でエラーが起きました（アドレス・同じWi-Fiか・マイコンが起動しているか を確認）');
    ws.onclose = () => { if (connection === 'ws') emit('status', 'WebSocket が切れました'); connection = 'none'; };
  }

  async function disconnect() {
    const was = connection;
    connection = 'none';
    try { if (reader) { await reader.cancel(); reader = null; } } catch (e) {}
    try { if (writer) { await writer.close(); writer = null; } } catch (e) { writer = null; }
    try { if (port) { await port.close(); port = null; } } catch (e) { port = null; }
    if (ws) { ws.onclose = null; ws.close(); ws = null; }
    if (was !== 'none') emit('status', '切断しました');
  }

  // ---------- デバイスへ送る ----------
  //  例：Device.send({ interval: 1.2 }) → {"interval":1.2}\n が送られる
  function send(obj) {
    const line = JSON.stringify(obj) + '\n';
    if (connection === 'serial' && writer) writer.write(line).catch(() => {});
    else if (connection === 'ws' && ws && ws.readyState === 1) ws.send(line);
    else return false;
    emit('sent', line.trim());
    return true;
  }

  // パラメータの変化を（オンのとき）0.1秒ごとにまとめて送る
  const pending = {};
  let flushTimer = null;
  Params.onChange((id, v, from) => {
    if (!settings.sendParams || from === 'device') return;   // デバイスから来た値は送り返さない
    pending[id] = Math.round(v * 1000) / 1000;
    if (!flushTimer) flushTimer = setTimeout(() => {
      send({ ...pending });
      Object.keys(pending).forEach(k => delete pending[k]);
      flushTimer = null;
    }, 100);
  });

  function setOption(key, value) { settings[key] = value; save(); }

  // ---------- 書き出し・読み込み ----------
  function exportJSON() { return JSON.stringify(settings, null, 2); }
  function importJSON(text) {
    const s = JSON.parse(text);
    settings = { ...settings, ...s };
    save();
  }

  load();
  return {
    feed, feedLine, tick, send, connectSerial, connectWS, disconnect,
    serialSupported, connection: () => connection,
    channels, settings: () => settings, setOption,
    addMapping, updateMapping, removeMapping, addTagMap, removeTagMap,
    savePreset, applyPreset, deletePreset, exportJSON, importJSON,
    on: fn => listeners.push(fn),
  };
})();
