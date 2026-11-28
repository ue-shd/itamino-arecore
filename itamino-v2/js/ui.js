// ============================================================
//  ui.js — 画面の部品と、毎フレームの更新
// ============================================================
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
    });
    kids.flat().forEach(k => e.append(k instanceof Node ? k : document.createTextNode(k)));
    return e;
  };
  const fmt = (d, v) => (d.step >= 1 ? String(Math.round(v)) : v.toFixed(2)) + (d.unit || '');
  const SLIDER_STEPS = 1000;

  // ---------- タブ ----------
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    $('tab-params').hidden = t.dataset.tab !== 'params';
    $('tab-device').hidden = t.dataset.tab !== 'device';
  }));

  // ---------- パラメータのスライダー ----------
  const rows = {};
  // 見出しごとに並べる（見出しの無いパラメータは最後に）
  const groupBoxes = {};
  Params.groups.forEach(g => {
    const box = el('section', { class: 'grp' },
      el('h3', { class: 'grp-title' }, g.label), el('p', { class: 'grp-sub' }, g.sub));
    $('param-list').append(box);
    groupBoxes[g.id] = box;
  });
  Params.defs.forEach(d => {
    const slider = el('input', { type: 'range', min: 0, max: SLIDER_STEPS, step: 1, title: d.note,
      oninput: e => Params.set(d.id, Params.fromRatio(d.id, e.target.value / SLIDER_STEPS), 'ui') });
    const val = el('span', { class: 'prm-val' });
    const src = el('span', { class: 'prm-src' }, '手動');
    const row = el('div', { class: 'prm', title: d.note },
      el('div', { class: 'prm-head' },
        el('span', { class: 'prm-name' }, d.label),
        el('span', { class: 'prm-en' }, d.en),
        el('span', { class: 'prm-q' }, d.quality)),
      el('div', { class: 'prm-line' },
        el('span', { class: 'prm-end' }, d.low), slider, el('span', { class: 'prm-end r' }, d.high),
        el('span', { style: 'display:grid;gap:2px' }, val, src)),
      // 説明は「？」を押さなくても見えるようにする（Rao 2015 の評価テストでの指摘）
      el('p', { class: 'prm-note' }, d.note),
      d.ref ? el('p', { class: 'prm-ref' }, '参考：' + d.ref) : '');
    (groupBoxes[d.group] || $('param-list')).append(row);
    rows[d.id] = { row, slider, val, src };
  });

  function showParam(id) {
    const r = rows[id], d = Params.def(id), v = Params.get(id);
    if (!r) return;
    r.slider.value = Math.round(Params.toRatio(id, v) * SLIDER_STEPS);
    r.val.textContent = fmt(d, v);
    const dev = Params.sourceOf(id) === 'device';
    r.row.classList.toggle('from-device', dev);
    r.src.textContent = dev ? 'デバイス' : '手動';
  }
  Params.onChange(id => showParam(id));
  Params.defs.forEach(d => showParam(d.id));

  $('btn-reset').onclick = () => Params.reset();
  $('btn-front').onclick = () => Shape.resetRotation();

  // ---------- プリセット ----------
  function renderPresets() {
    const box = $('preset-list'); box.innerHTML = '';
    const names = Object.keys(Device.settings().presets);
    if (!names.length) box.append(el('span', { class: 'small' }, 'まだありません'));
    names.forEach(n => box.append(el('span', { class: 'chip' },
      el('button', { onclick: () => Device.applyPreset(n), title: '適用する' }, n),
      el('button', { class: 'x', title: '消す', onclick: () => { if (confirm(`プリセット「${n}」を消しますか？`)) Device.deletePreset(n); } }, '×'))));
    const sel = $('tag-preset'); sel.innerHTML = '';
    if (!names.length) sel.append(el('option', { value: '' }, '（先にプリセットを保存）'));
    names.forEach(n => sel.append(el('option', { value: n }, n)));
  }
  $('preset-save').onclick = () => {
    const n = $('preset-name').value.trim();
    if (!n) { $('preset-name').focus(); return; }
    Device.savePreset(n); $('preset-name').value = '';
  };

  // ---------- 接続 ----------
  const S = Device.settings;
  $('baud').value = String(S().baud);
  $('baud').onchange = e => Device.setOption('baud', Number(e.target.value));
  $('ws-url').value = S().wsUrl;
  $('btn-serial').onclick = () => Device.connectSerial();
  $('btn-ws').onclick = () => Device.connectWS($('ws-url').value.trim());
  $('btn-disconnect').onclick = () => Device.disconnect();
  if (!Device.serialSupported()) {
    $('btn-serial').disabled = true;
    $('btn-serial').title = 'このブラウザは USB シリアル（Web Serial）に対応していません';
  }

  // ---------- チャンネル一覧 ----------
  function renderChannels() {
    const tb = $('channel-table').querySelector('tbody'); tb.innerHTML = '';
    const names = Object.keys(Device.channels);
    if (!names.length) { tb.append(el('tr', {}, el('td', { colspan: 4, class: 'empty' }, 'まだ何も届いていません'))); return; }
    names.forEach(n => {
      const c = Device.channels[n], isNum = typeof c.value === 'number';
      const range = isNum && isFinite(c.min) ? `${round(c.min)}〜${round(c.max)}` : '—';
      const action = isNum
        ? el('button', { onclick: () => Device.addMapping(n) }, '→ パラメータ')
        : el('button', { onclick: () => { $('tag-channel').value = n; $('tag-value').value = c.value; $('tag-value').focus(); } }, '→ タグ');
      tb.append(el('tr', {}, el('td', {}, n), el('td', {}, isNum ? round(c.value) : c.value), el('td', {}, range), el('td', {}, action)));
    });
  }
  const round = v => Math.round(v * 100) / 100;

  // ---------- 数値の対応づけ ----------
  function paramSelect(cur, onchange) {
    const s = el('select', { onchange: e => onchange(e.target.value) });
    Params.defs.forEach(d => s.append(el('option', { value: d.id, selected: d.id === cur }, `${d.label}（${d.en}）`)));
    return s;
  }
  const liveEls = {};
  function renderMappings() {
    const box = $('map-list'); box.innerHTML = '';
    const list = S().mappings;
    if (!list.length) box.append(el('p', { class: 'small' }, 'まだありません'));
    list.forEach(m => {
      const num = (key, step) => el('input', { type: 'number', step, value: m[key],
        onchange: e => Device.updateMapping(m.id, { [key]: parseFloat(e.target.value) || 0 }) });
      const live = el('span', { class: 'live' });
      liveEls[m.id] = live;
      box.append(el('div', { class: 'map' + (m.enabled ? '' : ' off') },
        el('div', { class: 'row' },
          el('label', {}, el('input', { type: 'checkbox', checked: m.enabled,
            onchange: e => Device.updateMapping(m.id, { enabled: e.target.checked }) }), ' '),
          el('b', {}, m.channel), '→', paramSelect(m.param, v => Device.updateMapping(m.id, { param: v })),
          el('button', { class: 'ghost del', onclick: () => Device.removeMapping(m.id) }, '削除')),
        el('div', { class: 'row' }, '入力の範囲', num('inMin', 'any'), '〜', num('inMax', 'any'),
          el('label', {}, el('input', { type: 'checkbox', checked: m.invert,
            onchange: e => Device.updateMapping(m.id, { invert: e.target.checked }) }), ' 逆向き')),
        el('div', { class: 'row' }, 'なめらかさ', num('smooth', '0.05'), '秒', live)));
    });
  }
  $('map-add').onclick = () => {
    const ch = $('map-channel').value.trim();
    if (!ch) { $('map-channel').focus(); return; }
    Device.addMapping(ch); $('map-channel').value = '';
  };

  // ---------- タグの対応づけ ----------
  function renderTags() {
    const box = $('tag-list'); box.innerHTML = '';
    const list = S().tagMaps;
    if (!list.length) box.append(el('p', { class: 'small' }, 'まだありません'));
    list.forEach(t => box.append(el('div', { class: 'map' },
      el('div', { class: 'row' }, el('b', {}, t.channel), '＝', el('code', {}, t.tag), '→', `「${t.preset}」`,
        el('button', { class: 'ghost del', onclick: () => Device.removeTagMap(t.id) }, '削除')))));
  }
  $('tag-add').onclick = () => {
    const ch = $('tag-channel').value.trim(), tag = $('tag-value').value.trim(), p = $('tag-preset').value;
    if (!ch || !tag || !p) { alert('チャンネル・タグの値・プリセットをすべて入れてください'); return; }
    Device.addTagMap(ch, tag, p); $('tag-value').value = '';
  };

  // ---------- テスト入力 ----------
  $('test-send').onclick = () => Device.feedLine($('test-line').value);
  $('test-line').addEventListener('keydown', e => { if (e.key === 'Enter') Device.feedLine(e.target.value); });
  $('test-slider').oninput = e => { $('test-val').textContent = e.target.value; Device.feedLine(`test:${e.target.value}`); };

  // ---------- 出力 ----------
  $('opt-send-params').checked = S().sendParams;
  $('opt-send-beat').checked = S().sendBeat;
  $('opt-send-params').onchange = e => Device.setOption('sendParams', e.target.checked);
  $('opt-send-beat').onchange = e => Device.setOption('sendBeat', e.target.checked);
  Shape.onBeat(() => { if (S().sendBeat) Device.send({ beat: 1 }); });

  // ---------- ログ ----------
  const logLines = [];
  function log(s) {
    logLines.push(s); if (logLines.length > 60) logLines.shift();
    logDirty = true;
  }
  let logDirty = false;

  // ---------- 設定ファイル ----------
  $('cfg-export').onclick = () => {
    const blob = new Blob([Device.exportJSON()], { type: 'application/json' });
    const a = el('a', { href: URL.createObjectURL(blob), download: 'itamino-v2-device-settings.json' });
    document.body.append(a); a.click(); a.remove();
  };
  $('cfg-import').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { Device.importJSON(await f.text()); alert('読み込みました'); }
    catch (err) { alert('読み込めませんでした：' + err.message); }
    e.target.value = '';
  };

  // ---------- デバイスからの知らせ ----------
  let channelsDirty = true;
  Device.on((type, data) => {
    if (type === 'status') { $('dev-status').textContent = data; log('● ' + data); }
    if (type === 'raw') log('← ' + data);
    if (type === 'sent') log('→ ' + data);
    if (type === 'channels') channelsDirty = true;
    if (type === 'settings') { renderMappings(); renderTags(); renderPresets(); }
    $('conn-badge').hidden = Device.connection() === 'none';
  });
  renderMappings(); renderTags(); renderPresets(); renderChannels();

  // ---------- 玉をドラッグで回す ----------
  const cv = $('ball');
  let drag = null;
  cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const k = 0.008;
    Shape.rotateBy((e.clientX - drag.x) * k, (e.clientY - drag.y) * k);
    drag = { x: e.clientX, y: e.clientY };
  });
  ['pointerup', 'pointercancel'].forEach(t => cv.addEventListener(t, () => { drag = null; }));

  // ---------- 毎フレーム ----------
  Shape.init(cv);
  let last = performance.now(), slow = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    Device.tick(dt);
    Shape.update(dt);
    Shape.render();
    $('pulse-bar').style.width = (Shape.state.pulse * 100).toFixed(1) + '%';
    // 表やログは毎フレーム書き換えると重いので、0.2秒ごと
    slow += dt;
    if (slow > 0.2) {
      slow = 0;
      if (channelsDirty) { renderChannels(); channelsDirty = false; }
      if (logDirty) { const L = $('dev-log'); L.textContent = logLines.join('\n'); L.scrollTop = L.scrollHeight; logDirty = false; }
      S().mappings.forEach(m => { if (liveEls[m.id]) liveEls[m.id].textContent = `今：${fmt(Params.def(m.param) || {}, Params.get(m.param) ?? 0)}`; });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // コンソールから試す用（例：itamino.feed('distance:40')）
  window.itamino = { Params, Device, Shape, feed: s => Device.feedLine(s) };
})();
