import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch();
try {
 for (const width of [1280,390]) {
  const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<500,isMobile:width<500});
  const calls=[], errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/v1/capabilities',r=>r.fulfill({json:{text:true,zhihu:true}}));
  await page.route('**/api/v1/auth/zhihu',r=>r.fulfill({json:{configured:false}}));
  await page.route('**/api/grounded-explain', async route=>{
   const data=route.request().postDataJSON(); calls.push(data);
   assert.ok(data.context.includes(data.focus)); assert.ok(data.query.includes(data.focus));
   if(data.focus==='利率') {
    await new Promise(r=>setTimeout(r,700));
    await route.fulfill({json:{status:'ok',plain:'旧词语的迟到解释',contextual:'旧内容',example:'旧例子',grounding:'unavailable',sources:[],sourceNotice:'未引用知乎'}}).catch(()=>{}); return;
   }
   await route.fulfill({json:{status:'ok',plain:'知乎摘要支持的复利解释',contextual:'与原文的联系',example:'新的例子',grounding:'zhihu',sourceNotice:'AI 结合知乎摘要；非全文',sources:[{id:'1',title:'复利来源',url:'https://www.zhihu.com/answer/123',summary:'利息继续计息'}]}});
  });
  await page.goto(process.env.READER_TEST_URL || 'http://127.0.0.1:5190/');
  await page.getByRole('button',{name:'利息为什么也能产生利息？',exact:true}).click();
  const interest=page.getByRole('button',{name:'利率',exact:true});
  const compound=page.getByRole('button',{name:'复利',exact:true});
  if(width>500) {await compound.hover(); await page.locator('#concept-card').waitFor(); assert.equal(calls.length,0);}
  await interest.click();
  if(width<500) await page.getByRole('button',{name:'关闭',exact:true}).click();
  await compound.click();
  await page.getByText('知乎摘要支持的复利解释',{exact:true}).waitFor();
  await page.waitForTimeout(900);
  assert.equal(await page.getByText('旧词语的迟到解释',{exact:true}).count(),0);
  assert.equal(await page.getByRole('link',{name:'[1] 复利来源 ↗'}).getAttribute('href'),'https://www.zhihu.com/answer/123');
  await page.getByText('查看引用摘要（非全文）',{exact:true}).click();
  await page.getByText('利息继续计息',{exact:true}).waitFor();
  await page.getByRole('button',{name:'再简单一点',exact:true}).click();
  await page.getByRole('button',{name:'再简单一点',exact:true}).waitFor();
  assert.equal(calls.at(-1).mode,'simpler');
  assert.deepEqual(errors,[]);console.log('passed grounded flow and stale response protection',width);
  await page.close();
 }
} finally {await browser.close();}
