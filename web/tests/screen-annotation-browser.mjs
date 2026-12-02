import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';

const useWebKit = process.env.READER_TEST_BROWSER === 'webkit';
const browser = useWebKit ? await webkit.launch() :
  await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE || undefined});
try {
  const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const page = await context.newPage();
  await page.addInitScript(()=>{
    window.SpeechRecognition = class {
      start() {window.mic=this;this.onstart();}
      abort() {window.mic=null;queueMicrotask(()=>this.onend());}
    };
  });
  const requests = [];
  let textRequests = 0;
  await page.route('**/api/explain',route=>{textRequests++;return route.abort();});
  await page.route('**/api/v1/screen/interpret',route=>{
    requests.push(route.request().postDataJSON());
    return route.fulfill({json:{status:'ok',plain:'这是圈出来的内容。',contextual:'它说的是缓存。'}});
  });
  await page.goto(process.env.READER_TEST_URL || 'http://127.0.0.1:8091');
  await page.getByRole('button',{name:'试读一篇示例'}).tap();
  await page.getByRole('button',{name:'问明白 AI'}).tap();
  await page.getByRole('button',{name:'开启语音唤醒'}).tap();
  await page.getByRole('button',{name:'等待唤醒'}).waitFor();
  await page.evaluate(()=>window.mic.onresult({
    resultIndex:0,results:[{isFinal:true,0:{transcript:'明白 AI，给我解释一下这个是什么意思'}}],
  }));
  const dialog = page.getByRole('dialog',{name:'圈出想了解的地方'});
  const confirm = dialog.getByRole('button',{name:'确认并解释'});
  await dialog.waitFor();
  assert.equal(await confirm.isEnabled(),false);
  assert.equal(textRequests,0);
  assert.equal(requests.length,0);
  await dialog.getByRole('button',{name:'绿色'}).tap();
  await dialog.getByLabel('粗细').selectOption('10');

  const cdp = useWebKit ? null : await context.newCDPSession(page);
  const paragraph = await page.locator('#paragraph-1').boundingBox();
  const x = Math.round(paragraph.x+12), y = Math.round(paragraph.y+8);
  async function draw(offset) {
    if (!cdp) {
      await page.mouse.move(x,y+offset);
      await page.mouse.down();
      await page.mouse.move(x+115,y+offset);
      await page.mouse.move(x+115,y+22+offset);
      await page.mouse.move(x,y+22+offset);
      await page.mouse.up();
      return;
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:y+offset}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+115,y:y+offset}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+115,y:y+22+offset}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:y+22+offset}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }
  await draw(0);
  await draw(30);
  await dialog.locator('polyline').nth(1).waitFor();
  assert.equal(await dialog.locator('polyline').count(),2);
  await dialog.getByRole('button',{name:'撤销'}).click();
  await dialog.locator('polyline').nth(1).waitFor({state:'detached'});
  assert.equal(await dialog.locator('polyline').count(),1);
  assert.equal(await dialog.locator('polyline').getAttribute('stroke-width'),'10');
  assert.equal(requests.length,0);
  await confirm.click();
  await page.getByText('这是圈出来的内容。',{exact:false}).waitFor();
  assert.equal(await dialog.count(),0);
  assert.equal(requests.length,1);
  assert.equal(requests[0].question,'给我解释一下这个是什么意思');
  const pixels = await page.evaluate(async src=>{
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(image,0,0);
    const {data} = ctx.getImageData(0,0,canvas.width,canvas.height);
    let green=0, black=0;
    for (let i=0;i<data.length;i+=4) {
      if (data[i+1]>data[i]+34 && data[i+1]>data[i+2]+16) green++;
      if (data[i]<70 && data[i+1]<70 && data[i+2]<70) black++;
    }
    return {width:canvas.width,height:canvas.height,green,black};
  },requests[0].image);
  assert.ok(pixels.width<350 && pixels.height<170,'upload should be cropped to the stroke');
  if (process.env.READER_TEST_IMAGE) {
    writeFileSync(process.env.READER_TEST_IMAGE,Buffer.from(requests[0].image.split(',')[1],'base64'));
  }
  assert.ok(pixels.green>100 && pixels.black>10,'upload should contain the ink and article '+JSON.stringify(pixels));
  await page.getByRole('button',{name:'标注当前屏幕'}).click();
  await dialog.getByRole('button',{name:'取消'}).click();
  await dialog.waitFor({state:'detached'});
  assert.equal(requests.length,1);
  console.log('Screen annotation: wake-up, mobile ink, undo, explicit upload, crop pixels and cancel passed.');
} finally {
  await browser.close();
}
