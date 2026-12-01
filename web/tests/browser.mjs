import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {performance} from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.READER_TEST_URL || 'http://127.0.0.1:8091';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
const widths = [1280, 390, 320];
try {
  for (const width of widths) {
    const mobile = width < 500;
    const context = await browser.newContext({viewport:{width,height:mobile ? 844 : 900}, hasTouch:mobile, isMobile:mobile});
    const page = await context.newPage();
    const requests = [], errors = [];
    page.on('request', req=>{if(req.method()==='POST') requests.push(req);});
    page.on('pageerror',error=>errors.push(error.message));
    const started = performance.now();
    await page.goto(base,{waitUntil:'networkidle'});
    await page.getByRole('heading',{name:'为什么第二次打开网页更快？',exact:true}).waitFor();
    const loadMs = Math.round(performance.now() - started);
    const term = page.locator('#paragraph-1 button').filter({hasText:/^缓存$/}).first();
    if (mobile) await term.tap(); else await term.hover();
    const card = page.getByRole('dialog').filter({hasText:'缓存'}).last();
    await card.waitFor();
    if (!mobile) {await card.hover(); await page.waitForTimeout(450); assert.equal(await card.isVisible(), true);}
    assert.equal(requests.length,0);
    const bounds = await card.boundingBox();
    assert.ok(bounds.width <= width && bounds.height < (mobile ? 844 : 900)*.85);
    if (mobile) {
      const anchor = await term.boundingBox();
      assert.ok(bounds.y + bounds.height <= anchor.y || bounds.y >= anchor.y + anchor.height,
        'The selected term must remain visible beside its card');
    }
    if (mobile) await card.getByRole('button',{name:/关闭/}).first().tap();
    else await page.keyboard.press('Escape');
    await card.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if (!mobile) {
      await term.focus();
      await page.keyboard.press('Enter');
      await card.waitFor();
      await page.keyboard.press('Escape');
      assert.ok(await term.evaluate(element=>element===document.activeElement));
      await page.locator('#paragraph-2').evaluate(element=>{
        const start = element.firstChild;
        const range = document.createRange();
        range.setStart(start,0);
        range.setEnd(start,4);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      });
      await page.getByRole('button',{name:'解释选中文字'}).click();
      const modes = [];
      await page.route('**/api/explain', async route=>{
        const payload=route.request().postDataJSON();
        assert.ok(payload.context.includes(payload.focus));
        assert.ok(!payload.context.includes('开发者需要'));
        modes.push(payload.mode);
        await route.fulfill({json:{status:'ok',plain:'Synthetic test explanation',contextual:'Synthetic context',example:'Synthetic example'}});
      });
      await page.getByRole('button',{name:'请求 AI 解释'}).click();
      await page.getByRole('button',{name:'还不明白'}).click();
      await page.getByRole('button',{name:'需要举例'}).click();
      await page.getByRole('button',{name:'已经明白'}).click();
      assert.deepEqual(modes,['plain','simpler','example']);
      requests.length=0;
    }
    await page.getByRole('button',{name:/导入文章/}).click();
    let dialog = page.getByRole('dialog');
    await dialog.getByLabel('文章标题').fill('隐私测试稿');
    await dialog.getByLabel('原文',{exact:true}).fill('第一个私密段落。\n\n第二个私密段落。');
    await dialog.getByRole('button',{name:'开始阅读'}).click();
    await page.getByRole('heading',{name:'隐私测试稿'}).waitFor();
    await page.getByText(/文章结构图 · 2 段/).click();
    assert.equal(await page.locator('.outline li').count(),2);
    await page.getByRole('link',{name:/第 2 段/}).click();
    assert.equal(new URL(page.url()).hash,'#paragraph-2');
    assert.equal(await page.locator('#paragraph-2').count(),1);
    assert.equal(requests.length,0);
    await page.getByRole('button',{name:'隐私与数据'}).click();
    await page.getByRole('button',{name:'清空本次阅读数据'}).click();
    await page.getByRole('heading',{name:'打开一篇文章'}).waitFor();
    assert.equal(await page.getByText('隐私测试稿').count(),0);
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,mobile,loadMs,status:'passed'}));
    await context.close();
  }
} finally {
  await browser.close();
}
