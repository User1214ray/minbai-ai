import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {planPlainReading} from '../src/plainReading.js';

const url = process.env.READER_TEST_URL || 'http://127.0.0.1:8091';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
try {
  const context = await browser.newContext({viewport:{width:320,height:780},isMobile:true,hasTouch:true});
  const page = await context.newPage();
  const errors = [];
  let textRequests = 0, imageRequests = 0;
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/explain',route=>{
    textRequests++;
    const payload = route.request().postDataJSON();
    assert.ok(payload.context.includes(payload.focus));
    return route.fulfill({json:{status:'ok',plain:'这是本段的一句话解释。',contextual:'更详细的说明。',example:'例子。'}});
  });
  await page.route('**/api/v1/screen/interpret',route=>{
    imageRequests++;
    return route.fulfill({json:{status:'ok',plain:'图像解释。'}});
  });
  await page.goto(url);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.activeElement?.id==='main');
  await page.getByRole('button',{name:'试读一篇示例'}).tap();
  const term = page.locator('button.concept-term').first();
  await term.tap();
  const sheet = page.locator('dialog.sheet[open]');
  await sheet.waitFor();
  assert.equal(await sheet.evaluate(el=>el.matches(':modal')),true);
  for (let i=0;i<12;i++) {
    await page.keyboard.press('Tab');
    assert.ok(await sheet.evaluate(el=>el.contains(document.activeElement) || document.activeElement===document.body));
  }
  await page.keyboard.press('Escape');
  await sheet.waitFor({state:'detached'});
  assert.ok(await term.evaluate(el=>el===document.activeElement));

  await page.getByRole('button',{name:'问明白 AI'}).click();
  await page.getByRole('button',{name:'标注当前屏幕'}).click();
  await page.getByText('不用画笔，选择段落',{exact:true}).focus();
  await page.keyboard.press('Enter');
  const number = page.getByRole('spinbutton',{name:'段落编号'});
  await number.focus();
  await page.keyboard.press('ArrowUp');
  assert.equal(await number.inputValue(),'2');
  await page.getByRole('button',{name:'解释所选段落'}).focus();
  await page.keyboard.press('Enter');
  await page.getByText('这是本段的一句话解释。',{exact:true}).waitFor();
  assert.equal(textRequests,1);
  assert.equal(imageRequests,0);
  await page.getByRole('button',{name:'收起助手'}).click();
  await page.getByRole('button',{name:'问明白 AI'}).click();
  await page.getByRole('button',{name:'标注当前屏幕'}).click();
  await page.getByText('不用拖动，设置矩形选区',{exact:true}).focus();
  await page.keyboard.press('Enter');
  const width = page.getByRole('slider',{name:'选区宽度'});
  await width.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await width.inputValue(),'60');
  await page.getByRole('button',{name:'添加矩形选区'}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.getByRole('button',{name:'确认并解释'}).isEnabled(),true);
  await page.keyboard.press('Escape');
  assert.equal(imageRequests,0);
  await page.getByRole('button',{name:'收起助手'}).click();

  await page.getByRole('button',{name:'阅读设置'}).click();
  await page.getByLabel(/记住阅读进度/).check();
  await page.getByRole('dialog').getByRole('button',{name:'关闭'}).click();
  await page.reload();
  await page.getByRole('button',{name:'继续上次阅读'}).click();
  await page.getByRole('heading',{name:'为什么第二次打开网页更快？'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
  await page.getByRole('button',{name:'隐私与数据'}).click();
  await page.getByRole('button',{name:'清空本次阅读数据'}).click();
  assert.equal(await page.getByRole('button',{name:'继续上次阅读'}).count(),0);
  assert.deepEqual(errors,[]);
  await context.close();

  const desktop = await browser.newPage({viewport:{width:1280,height:900}});
  await desktop.addInitScript(()=>{
    window.SpeechSynthesisUtterance = class {constructor(text) {this.text=text;}};
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{lang:'zh-CN',localService:true}],
      cancel() {},
      speak:utterance=>{window.spoken=utterance.text;},
    }});
  });
  await desktop.goto(url);
  const contrast = await desktop.locator('.start-form .primary').evaluate(button=>{
    const styles=getComputedStyle(button);
    const luminance=rgb=>rgb.match(/\d+/g).slice(0,3).map(Number).map(x=>x/255)
      .map(x=>x<=.04045 ? x/12.92 : ((x+.055)/1.055)**2.4)
      .reduce((sum,value,i)=>sum+value*[.2126,.7152,.0722][i],0);
    return (luminance(styles.color)+.05)/(luminance(styles.backgroundColor)+.05);
  });
  assert.ok(contrast>=4.5);
  const article = ['这是第一段。', '原文内容需要保留。'.repeat(980), '这是最后一段。'].join('\n');
  assert.ok(article.length>8000);
  await desktop.locator('#start-text').fill(article);
  await desktop.getByRole('button',{name:'开始阅读'}).click();
  await desktop.getByRole('button',{name:'朗读本段'}).click();
  assert.equal(await desktop.evaluate(()=>window.spoken),'这是第一段。');
  await desktop.getByRole('button',{name:'停止本段朗读'}).click();
  assert.ok(await desktop.getByRole('button',{name:'朗读全文'}).isVisible());
  let batches = 0;
  let unblock;
  const gate = new Promise(resolve=>{unblock=resolve;});
  await desktop.route('**/api/simplify',async route=>{
    const {text} = route.request().postDataJSON();
    assert.ok([...text].length<=6000);
    batches++;
    await gate;
    return route.fulfill({json:{status:'ok',paragraphs:text.split('\n').map((_,i)=>({
      index:i+1,text:i===0?'简写示例。':'',fallback:i!==0,
    }))}});
  });
  const original = desktop.getByRole('tab',{name:'原文',exact:true});
  await original.focus();
  await desktop.keyboard.press('ArrowRight');
  const simple = desktop.getByRole('tab',{name:/简明版/});
  assert.ok(await simple.evaluate(el=>el===document.activeElement));
  assert.equal(batches,0);
  await desktop.keyboard.press('Enter');
  await desktop.getByText('正在简化，仍可阅读原文。').waitFor();
  assert.equal(await desktop.locator('#paragraph-1').textContent(),'这是第一段。');
  assert.equal(await desktop.locator('#paragraph-3').textContent(),'这是最后一段。');
  unblock();
  await desktop.locator('#paragraph-1').getByText('简写示例。',{exact:true}).waitFor();
  const planned = planPlainReading(article).batches.length;
  assert.ok(planned>1);
  for (let i=1;i<planned;i++) {
    await desktop.getByRole('button',{name:'继续简化'}).click();
    await desktop.waitForFunction(()=>!document.querySelector('.ai-note')?.textContent.includes('正在简化'));
  }
  assert.equal(await desktop.getByRole('button',{name:'继续简化'}).count(),0);
  assert.equal(batches,planned);
  await original.click();
  assert.equal(await desktop.locator('#paragraph-1').textContent(),'这是第一段。');
  console.log('Accessibility: skip link, dialog focus return, keyboard paragraph selection, opt-in resume, desktop narration and long-article fallback passed.');
} finally {
  await browser.close();
}
