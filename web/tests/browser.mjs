import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {samples} from '../src/samples.js';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.READER_TEST_URL || 'http://127.0.0.1:8091';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
const widths = [1280, 390, 320];
try {
  for (const width of widths) {
    const mobile = width < 500;
    const context = await browser.newContext({viewport:{width,height:mobile ? 844 : 900},
      hasTouch:mobile, isMobile:mobile});
    const page = await context.newPage();
    const posts = [], errors = [];
    page.on('request', req=>{if(req.method()==='POST') posts.push(req);});
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/api/grounded-explain', route=>route.fulfill({json:{status:'ok',plain:'缓存的解释',contextual:'结合原文',example:'例子',grounding:'unavailable',sources:[],sourceNotice:'未引用知乎'}}));
    await page.route('**/api/simplify', async route=>{
      const payload = route.request().postDataJSON();
      assert.ok(payload.text.length > 10);
      await route.fulfill({json:{status:'ok',
        paragraphs:[{index:1,text:'简版第一段。'},{index:2,text:'简版第二段。'},
                   {index:3,text:'简版第三段。'},{index:4,text:'简版第四段。'}],
        rewritten:4, source_paragraphs:4}});
    });
    await page.goto(base,{waitUntil:'networkidle'});
    await page.getByRole('heading',{name:'把难懂的，慢慢读懂。'}).waitFor();
    await page.locator('#start-text').fill(samples[0].text);
    await page.locator('#start-title').fill(samples[0].title);
    await page.getByRole('button',{name:'开始阅读'}).click();
    await page.getByRole('heading',{name:samples[0].title,exact:true}).waitFor();

    assert.equal(posts.length,0,'reading alone sends no content');
    const term = page.locator('#paragraph-1 button').filter({hasText:/^缓存$/}).first();
    if (mobile) {
      // A mouse can hover even when touch is the primary input, including in a narrow pane.
      await term.hover();
      const hoverCard = page.locator('#concept-card');
      await hoverCard.waitFor({timeout:2500});
      assert.equal(await hoverCard.evaluate(el => getComputedStyle(el).position), 'fixed');
      await page.keyboard.press('Escape');
      await hoverCard.waitFor({state:'hidden'});
      await term.tap();
      const sheet = page.getByRole('dialog').filter({hasText:'在这篇文章里'}).first();
      await sheet.waitFor();
      assert.equal(await sheet.getAttribute('aria-labelledby'), 'card-title');
      assert.equal(await sheet.locator('#card-title').count(), 1);
      const avatar = await sheet.locator('#card-title img').evaluate(img => {
        const rect = img.getBoundingClientRect();
        const title = img.parentElement.getBoundingClientRect();
        return {width:rect.width,height:rect.height,fit:getComputedStyle(img).objectFit,
          centerOffset:Math.abs(rect.top+rect.height/2-title.top-title.height/2)};
      });
      assert.deepEqual(avatar, {width:24,height:24,fit:'contain',centerOffset:0});
      await sheet.getByRole('button',{name:/关闭/}).first().tap();
      await sheet.waitFor({state:'hidden'});
      assert.ok(await term.evaluate(element=>element===document.activeElement),
        'focus should return to the term that opened the sheet');
    } else {
      await term.hover();
      await page.waitForTimeout(600);
      const card = page.getByRole('dialog').filter({hasText:'缓存'}).last();
      await card.waitFor();
      await card.hover();
      await page.waitForTimeout(450);
      assert.equal(await card.isVisible(), true);
      await page.keyboard.press('Escape');
      await card.waitFor({state:'hidden'});
      await term.focus();
      await page.keyboard.press('Enter');
      await card.waitFor();
      await page.keyboard.press('Escape');
      assert.ok(await term.evaluate(element=>element===document.activeElement));
    }
    assert.equal(posts.filter(req=>req.url().endsWith('/api/grounded-explain')).length,1,'explicit term activation requests grounded explanation');
    posts.length=0;

    if (mobile) {
      await page.locator('.toolbar').waitFor();
      const toggle = page.getByRole('button',{name:'词语提示'});
      assert.equal(await toggle.getAttribute('aria-pressed'),'true');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'),'false');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'),'true');
    }

    if (!mobile) {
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
      const explanationMode = page.getByRole('combobox',{name:'解释方式'});
      await explanationMode.focus();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      assert.equal(await explanationMode.textContent(),'一句话说明');
      assert.equal(await explanationMode.getAttribute('aria-expanded'),'false');
      await explanationMode.click();
      await page.keyboard.press('Escape');
      assert.equal(await explanationMode.getAttribute('aria-expanded'),'false');
      await explanationMode.click();
      await page.getByRole('option',{name:'用熟悉的领域解释'}).click();
      await page.getByLabel('你熟悉的领域').waitFor();
      await explanationMode.click();
      await page.getByRole('option',{name:'通俗解释',exact:true}).click();
      const modes = [];
      await page.route('**/api/explain', async route=>{
        const payload=route.request().postDataJSON();
        assert.ok(payload.context.includes(payload.focus));
        modes.push(payload.mode);
        await route.fulfill({json:{status:'ok',plain:'Synthetic test explanation',contextual:'Synthetic context',example:'Synthetic example'}});
      });
      await page.getByRole('button',{name:'请求 AI 解释'}).click();
      await page.getByRole('button',{name:'还不明白'}).click();
      await page.getByRole('button',{name:'需要举例'}).click();
      await page.getByRole('button',{name:'已经明白'}).click();
      assert.deepEqual(modes,['plain','simpler','example']);
    }

    await page.getByRole('tab',{name:/简明版/}).click();
    await page.getByText('简版第一段。').waitFor();
    assert.equal(await page.locator('#paragraph-1').textContent(),'简版第一段。');
    assert.ok(await page.getByText('简明版由 AI 整理').count() > 0);

    await page.getByRole('button',{name:'阅读设置'}).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button',{name:'大',exact:true}).click();
    const size = await page.evaluate(()=>getComputedStyle(document.querySelector('.article-prose')).fontSize);
    assert.equal(size,'22px');
    await dialog.getByRole('button',{name:'恢复默认'}).click();
    const reset = await page.evaluate(()=>getComputedStyle(document.querySelector('.article-prose')).fontSize);
    assert.equal(reset,'18px');
    await dialog.getByRole('button',{name:/关闭/}).click();
    await page.waitForTimeout(200);

    await page.getByRole('button',{name:'隐私与数据'}).click();
    await page.getByRole('button',{name:'清空本次阅读数据'}).click();
    await page.getByRole('heading',{name:'把难懂的，慢慢读懂。'}).waitFor();
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({width,mobile,status:'passed'}));
    await context.close();
  }
} finally {
  await browser.close();
}
