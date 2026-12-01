export const DEFAULT_PREFS = {
  fontSize:18, lineHeight:1.8, paragraphGap:'normal', background:'white',
  focus:false, tracking:false, rate:'normal', hints:true,
};

export const FONT_PRESETS = [['标准',18],['大',22],['更大',26]];
export const LINE_HEIGHTS = [['标准',1.6],['宽松',1.8],['更宽',2.2]];
export const PARAGRAPH_GAPS = [['标准','normal'],['更宽','wide']];
export const BACKGROUNDS = [['白色','white'],['柔和米色','beige'],['高对比','contrast']];
export const RATES = [['慢','slow'],['正常','normal'],['快','fast']];
export const RATE_VALUES = {slow:0.8,normal:1,fast:1.2};

const KEY = 'mingbai-reader-prefs';

export function loadPrefs(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return {...DEFAULT_PREFS};
    const value = JSON.parse(raw);
    const prefs = {...DEFAULT_PREFS};
    for (const key of Object.keys(DEFAULT_PREFS)) if (key in value) prefs[key] = value[key];
    prefs.fontSize = Math.min(32,Math.max(16,Math.round(Number(prefs.fontSize) || 18)));
    prefs.lineHeight = LINE_HEIGHTS.some(([,value]) => value === prefs.lineHeight) ? prefs.lineHeight : DEFAULT_PREFS.lineHeight;
    prefs.rate = RATE_VALUES[prefs.rate] ? prefs.rate : 'normal';
    return prefs;
  } catch { return {...DEFAULT_PREFS}; }
}

export function savePrefs(prefs, storage = globalThis.localStorage) {
  try { storage.setItem(KEY, JSON.stringify(prefs)); } catch { /* storage unavailable */ }
}

export function clearPrefs(storage = globalThis.localStorage) {
  try { storage.removeItem(KEY); } catch { /* storage unavailable */ }
}
