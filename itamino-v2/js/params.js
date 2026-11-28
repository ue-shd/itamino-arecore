// ============================================================
//  params.js — パラメータの定義（調整するときは主にここを編集）
// ============================================================
//  1つのパラメータ = 1つのオブジェクト。
//    id       : プログラム内とデバイス通信で使う名前（英数字）
//    label    : 画面に出す名前
//    quality  : 対応する「質的言葉」
//    min/max  : とりうる範囲
//    value    : 最初の値
//    step     : スライダーの刻み
//    unit     : 表示用の単位
//    low/high : スライダーの両端に出すことば
//    log      : true なら対数目盛（間隔のように、短い側を細かく調整したいもの）
//    note     : 説明（スライダーの下に表示）
//    group    : 画面での見出し（PARAM_GROUPS の id）
//    ref      : 参考にした先行研究（画面に小さく表示。詳しくは 仕様書.md の「先行研究」）
//
//  値は「どこから来ても」 Params.set(id, 値, 出どころ) で変える。
//  出どころは 'ui'（スライダー）か 'device'（物理デバイス）。
// ============================================================

// 画面での見出し。並び順もこの順。
const PARAM_GROUPS = [
  { id: 'look',  label: '強さの見た目', sub: 'Rao（2015）の4つの視覚変数。どれも右へ動かすほど強い痛みに見える' },
  { id: 'shape', label: '痛みのカタチ', sub: '楠見ら（2010）の痛みの次元（強さ・広さ・鋭さ）をもとにした変形' },
  { id: 'time',  label: '時間',         sub: '楠見ら（2010）の「時間間隔」「断続性」をもとにしたリズム' },
];

const PARAM_DEFS = [
  { id: 'speed',      label: '速さ',       en: 'speed',      quality: 'behavior・rhythm',
    min: 0,    max: 3,   value: 0.6, step: 0.01, unit: '',  low: 'ゆっくり', high: 'はやい',
    note: 'トゲが伸び縮みしてうごめく速さと、玉がゆっくり回る速さ',
    group: 'look', ref: 'Rao 2015：速さ（speed）' },
  { id: 'size',       label: '大きさ',     en: 'size',       quality: 'shape',
    min: 0.4,  max: 1.8, value: 1.0, step: 0.01, unit: '',  low: 'ちいさい', high: 'おおきい',
    note: '玉そのものの半径。大きくすると画面の枠からはみ出す',
    group: 'look', ref: 'Rao 2015：大きさ（size）／強い版は枠からはみ出す' },
  { id: 'focus',      label: 'ピント',     en: 'focus',      quality: 'texture',
    min: 0,    max: 1,   value: 1,   step: 0.01, unit: '',  low: 'ぼやける', high: 'くっきり',
    note: 'ピントの合い具合。1 でくっきり、下げるほどぼやける',
    group: 'look', ref: 'Rao 2015：ピント（focus）。強い＝ピントが合う' },
  { id: 'saturation', label: '彩度',       en: 'saturation', quality: 'color',
    min: 0,    max: 1,   value: 0.5, step: 0.01, unit: '',  low: 'はい色',   high: 'あざやか',
    note: '玉の色のあざやかさ（色相は CONFIG.hue で固定）',
    group: 'look', ref: 'Rao 2015：彩度（saturation）' },
  { id: 'strength',   label: '波全体値',   en: 'strength',   quality: '強さ',
    min: 0,    max: 1,   value: 0.5, step: 0.01, unit: '',  low: 'よわい',   high: 'つよい',
    note: '変形全体の大きさ。0 にすると玉は丸いまま',
    group: 'shape', ref: '楠見ら 2010：身体感覚 第1主成分「全般的な強さ」' },
  { id: 'spread',     label: '波変形分布', en: 'spread',     quality: '広がり',
    min: 0.05, max: 1,   value: 1.0, step: 0.01, unit: '',  low: '一点',     high: 'ぜんたい',
    note: '変形が玉のどの範囲に出るか。1 = 全体、小さいほど正面の一点に集まる',
    group: 'shape', ref: '楠見ら 2010：「面積」、身体感覚 第2主成分（広い表面／狭く深い）' },
  { id: 'sharpness',  label: '波の高さ',   en: 'sharpness',  quality: '鋭さ',
    min: 0,    max: 1,   value: 0.5, step: 0.01, unit: '',  low: 'にぶい',   high: 'するどい',
    note: 'トゲの高さと先のとがり具合。小さいと丸いこぶ、大きいと細く高いトゲ',
    group: 'shape', ref: '楠見ら 2010：SD尺度「鋭い–鈍い」、認知的評価 第2主成分「鋭利痛」' },
  { id: 'interval',   label: '間隔',       en: 'interval',   quality: 'rhythm（痛みを繰り返す間隔）',
    min: 0.15, max: 4,   value: 1.2, step: 0.01, unit: '秒', low: 'みじかい', high: 'ながい', log: true,
    note: '痛みの波が1回くり返すのにかかる時間',
    group: 'time', ref: '楠見ら 2010：「時間間隔」（長い＝断続的／短い＝連続的）' },
  { id: 'detail',     label: '細かさ',     en: 'detail',     quality: '変化する痛みのカタチの数',
    min: 1,    max: 80,  value: 14,  step: 1,    unit: '個', low: 'あらい',   high: 'こまかい',
    note: '玉の表面に出るトゲ（こぶ）の数',
    group: 'shape', ref: '3本の資料に直接対応する項目なし' },
  // ↓ 質的言葉の「途切れ」に対応する変数がリストに無かったため、仮に追加したもの。
  //   不要ならこのブロックを消せば、画面からも計算からも外れる（無いときは 0.7 として扱う）。
  { id: 'gap',        label: '途切れ',     en: 'gap',        quality: '途切れ（仮に追加）',
    min: 0,    max: 1,   value: 0.7, step: 0.01, unit: '',  low: 'つづく',   high: 'とぎれる',
    note: '波の谷でどこまで痛みが引くか。1 = 毎回ゼロまで引く、0 = ずっと続く',
    group: 'time', ref: '楠見ら 2010：身体感覚 第3主成分「断続性」' },
];

// 見た目の固定設定（パラメータにはしていないもの）
const CONFIG = {
  hue: 0,            // 玉の色相（0 = 赤、210 = 青 など。度）
  maxBlurPx: 14,     // ピント 0（いちばんぼやけた状態）のぼかし量（ピクセル）
  sphereSegments: [180, 135],   // 玉の分割数（多いほどトゲがなめらか、重くなる）
};

// ------------------------------------------------------------
//  Params：現在の値を持ち、変化を知らせる小さな仕組み
// ------------------------------------------------------------
const Params = (() => {
  const values = {};
  const source = {};          // 最後に値を変えたのは 'ui' か 'device' か
  const listeners = [];
  PARAM_DEFS.forEach(d => { values[d.id] = d.value; source[d.id] = 'ui'; });

  const def = id => PARAM_DEFS.find(d => d.id === id);
  const clamp = (d, v) => Math.min(d.max, Math.max(d.min, v));

  function set(id, v, from = 'ui') {
    const d = def(id);
    if (!d || typeof v !== 'number' || !isFinite(v)) return false;
    v = clamp(d, v);
    if (d.step >= 1) v = Math.round(v);
    values[id] = v;
    source[id] = from;
    listeners.forEach(fn => fn(id, v, from));
    return true;
  }
  const get = id => (id in values ? values[id] : undefined);

  // 0〜1 の割合 ⇔ 実際の値（スライダーとデバイスの対応づけで使う）
  function fromRatio(id, r) {
    const d = def(id); r = Math.min(1, Math.max(0, r));
    return d.log ? d.min * Math.pow(d.max / d.min, r) : d.min + (d.max - d.min) * r;
  }
  function toRatio(id, v) {
    const d = def(id);
    return d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : (v - d.min) / (d.max - d.min);
  }

  function snapshot() { return { ...values }; }
  function reset() { PARAM_DEFS.forEach(d => set(d.id, d.value, 'ui')); }

  return { defs: PARAM_DEFS, groups: PARAM_GROUPS, def, set, get, fromRatio, toRatio, snapshot, reset,
           sourceOf: id => source[id], onChange: fn => listeners.push(fn) };
})();
