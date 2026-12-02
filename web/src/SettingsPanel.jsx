import React from 'react';
import {BACKGROUNDS, FONT_PRESETS, LINE_HEIGHTS, PARAGRAPH_GAPS, RATES} from './prefs.js';

function Segmented({name, options, value, onChange}) {
  return <div className="segmented" role="group" aria-label={name}>
    {options.map(([label,item])=><button key={String(item)} type="button" aria-pressed={value===item}
      onClick={()=>onChange(item)}>{label}</button>)}
  </div>;
}

function Switch({label, checked, onChange, hint}) {
  return <label className="setting-row"><span>{label}{hint && <small className="settings-hint">　{hint}</small>}</span>
    <input type="checkbox" checked={checked} onChange={event=>onChange(event.target.checked)}/></label>;
}

export default function SettingsPanel({prefs, onChange, onReset,remember,onRemember}) {
  const preview = '把难懂的内容，慢慢读懂。点击词语，还能查看解释。';
  return <div className="settings">
    <section aria-label="字号">
      <h3>字号</h3>
      <Segmented name="字号预设" options={FONT_PRESETS} value={prefs.fontSize}
        onChange={size=>onChange({fontSize:size})}/>
      <div className="font-stepper" role="group" aria-label="精细调整字号">
        <button type="button" aria-label="减小字号" disabled={prefs.fontSize<=16}
          onClick={()=>onChange({fontSize:Math.max(16,prefs.fontSize-1)})}>A−</button>
        <output aria-label="当前字号">{prefs.fontSize}</output>
        <button type="button" aria-label="增大字号" disabled={prefs.fontSize>=32}
          onClick={()=>onChange({fontSize:Math.min(32,prefs.fontSize+1)})}>A+</button>
        <input type="range" min="16" max="32" step="1" value={prefs.fontSize} aria-label="字号滑块"
          onChange={event=>onChange({fontSize:Number(event.target.value)})}/>
      </div>
      <div className="preview-box" aria-label="字号预览">
        <p style={{fontSize:prefs.fontSize+'px',lineHeight:prefs.lineHeight}}>预览：{preview}</p>
      </div>
    </section>
    <section aria-label="排版">
      <h3>行间距</h3>
      <Segmented name="行间距" options={LINE_HEIGHTS} value={prefs.lineHeight}
        onChange={value=>onChange({lineHeight:value})}/>
      <h3>段落间距</h3>
      <Segmented name="段落间距" options={PARAGRAPH_GAPS} value={prefs.paragraphGap}
        onChange={value=>onChange({paragraphGap:value})}/>
      <h3>阅读底色</h3>
      <Segmented name="阅读底色" options={BACKGROUNDS} value={prefs.background}
        onChange={value=>onChange({background:value})}/>
    </section>
    <section aria-label="阅读辅助">
      <h3>阅读辅助</h3>
      <p className="settings-hint">不同方式适合不同的人，你可以逐项试试。</p>
      <Switch label="专注阅读" hint="收起非必要导航，只保留正文和工具" checked={prefs.focus}
        onChange={value=>onChange({focus:value})}/>
      <Switch label="阅读定位" hint="柔和突出当前段落" checked={prefs.tracking}
        onChange={value=>onChange({tracking:value})}/>
      <Switch label="词语提示" hint="在原文中标记可能难懂的词" checked={prefs.hints}
        onChange={value=>onChange({hints:value})}/>
      {onRemember && <Switch label="记住阅读进度" hint="在当前标签页保存原文和段落位置" checked={remember}
        onChange={onRemember}/>}
      <h3>朗读语速</h3>
      <Segmented name="朗读语速" options={RATES} value={prefs.rate}
        onChange={value=>onChange({rate:value})}/>
    </section>
    <div className="actions">
      <button type="button" onClick={onReset}>恢复默认</button>
    </div>
    <p className="settings-hint">设置即时生效，只保存在这台设备的浏览器里。</p>
  </div>;
}
