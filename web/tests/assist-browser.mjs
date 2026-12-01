import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.READER_TEST_URL || 'http://127.0.0.1:8091';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
try {
  const context = await browser.newContext({viewport:{width:1280,height:900}});
  const page = await context.newPage();
  const errors = [], commands = [], screens = [];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/v1/commands',async route=>{
    const payload = route.request().postDataJSON();
    commands.push(payload);
    if (!payload.focus) {
      await route.fulfill({json:{status:'ok',action:'ask_selection',message:'请先在原文中选中要理解的一段文字，再发指令。'}});
      return;
    }
    await route.fulfill({json:{status:'ok',action:'answer',mode:'example',plain:'合成解释',contextual:'合成上下文',example:'合成例子'}});
  });
  await page.route('**/api/v1/screen/interpret',async route=>{
    const payload = route.request().postDataJSON();
    screens.push({question:payload.question,bytes:Math.round(payload.image.length*0.75),prefix:payload.image.slice(0,22)});
    await route.fulfill({json:{status:'ok',plain:'图中是一段缓存说明',contextual:'合成图像解释',example:'',transcript:'缓存',uncertainty:'无'}});
  });
  await page.goto(base,{waitUntil:'networkidle'});
  await page.getByRole('heading',{name:'把难懂的，慢慢读懂。'}).waitFor();
  await page.getByRole('button',{name:'试读一篇示例'}).click();
  await page.getByRole('heading',{name:'为什么第二次打开网页更快？',exact:true}).waitFor();
  await page.getByRole('heading',{name:'语音与屏幕助手',exact:true}).waitFor();

  await page.getByRole('button',{name:'发送指令',exact:true}).click();
  await page.getByText('请先说一句指令').waitFor();
  assert.equal(commands.length,0);

  await page.getByLabel('指令文字').fill('解释这段话');
  await page.getByRole('button',{name:'发送指令',exact:true}).click();
  await page.getByText('请先在原文中选中要理解的一段文字').waitFor();
  assert.equal(commands.length,1);
  assert.equal(commands[0].focus,'');

  await page.locator('#paragraph-2').evaluate(element=>{
    const node = element.firstChild;
    const range = document.createRange();
    range.setStart(node,0);
    range.setEnd(node,Math.min(4,node.textContent.length));
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.getByText(/当前选段：/).waitFor();
  await page.getByLabel('指令文字').fill('举个例子');
  await page.getByRole('button',{name:'发送指令',exact:true}).click();
  await page.getByText('合成例子').waitFor();
  assert.equal(commands.length,2);
  assert.ok(commands[1].focus.length>0 && commands[1].context.includes(commands[1].focus));
  assert.equal(commands[1].command,'举个例子');

  const dataUrl = await page.evaluate(()=>{
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 360;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,640,360);
    ctx.fillStyle = '#000000'; ctx.font = '28px sans-serif'; ctx.fillText('缓存：保存已下载的文件',40,120);
    return canvas.toDataURL('image/png');
  });
  const buffer = Buffer.from(dataUrl.split(',')[1],'base64');
  await page.locator('.file-button input').setInputFiles({name:'shot.png',mimeType:'image/png',buffer});
  await page.getByAltText(/待确认的截图预览/).waitFor();
  assert.equal(screens.length,0,'no image may be sent before explicit confirmation');

  await page.getByRole('button',{name:'确认并请求解释',exact:true}).click();
  await page.getByText('合成图像解释').waitFor();
  assert.equal(screens.length,1);
  assert.equal(screens[0].prefix,'data:image/jpeg;base64');
  assert.ok(screens[0].bytes<=2_000_000);

  await page.getByRole('button',{name:'全部停止',exact:true}).click();
  await page.getByText(/已停止语音与屏幕/).waitFor();
  assert.equal(await page.locator('.shot-preview').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);

  await page.setViewportSize({width:390,height:844});
  await page.getByRole('heading',{name:'语音与屏幕助手',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile layout must not overflow');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({status:'passed',commands:commands.length,screens:screens.length,viewports:[1280,390]}));
  await context.close();
} finally {
  await browser.close();
}
