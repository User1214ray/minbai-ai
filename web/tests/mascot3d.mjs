/**
 * 刘看山 3D 形象的验收。
 *
 * 关注四件事：模型能加载、动效真的在动、减少动效时静止、加载失败时退回静态图。
 * 动画是否在动，用两次截图的字节是否一致来判断，避免依赖 WebGL 内部状态。
 */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';

import {readFileSync} from 'node:fs';

const glb = readFileSync(new URL('../public/models/liukanshan-rigged.glb', import.meta.url));
const jsonEnd = 20 + glb.readUInt32LE(12);
const rig = JSON.parse(glb.toString('utf8', 20, jsonEnd));
assert.ok(!rig.animations.some(clip => clip.name === 'TailPlay'));
const greet = rig.animations.find(clip => clip.name === 'Greet');
assert.deepEqual(greet.channels.filter(channel => channel.target.path === 'rotation')
  .map(channel => rig.nodes[channel.target.node].name).sort(), ['Head','Shoulder.R','Wrist.R']);
const shoulderChannel = greet.channels.find(channel => rig.nodes[channel.target.node].name === 'Shoulder.R');
const shoulderKeys = rig.accessors[greet.samplers[shoulderChannel.sampler].output];
const shoulderStart = jsonEnd + 8 + rig.bufferViews[shoulderKeys.bufferView].byteOffset;
const shoulderLift = key => -2 * Math.asin(glb.readFloatLE(shoulderStart + key * 16 + 8));
const waveTimes = rig.accessors[greet.samplers[shoulderChannel.sampler].input];
assert.ok(waveTimes.max[0] <= 1.5, 'The full greeting should finish within a beat and a half');
assert.ok(shoulderLift(17) - shoulderLift(16) > .035, 'Carry the lift through the first wave');
for (const peak of [24, 40]) {
  assert.ok(shoulderLift(peak) - shoulderLift(peak - 8) > Math.PI / 9);
  assert.ok(shoulderLift(peak) - shoulderLift(peak + 8) > Math.PI / 9);
}
const wristChannel = greet.channels.find(channel => rig.nodes[channel.target.node].name === 'Wrist.R');
const wristKeys = rig.accessors[greet.samplers[wristChannel.sampler].output];
const wristStart = jsonEnd + 8 + rig.bufferViews[wristKeys.bufferView].byteOffset;
// The palm faces inward (+X) at rest. Its normal should point toward the camera (+Z) during both waves.
for (let key = 16; key <= 48; key++) {
  const y = glb.readFloatLE(wristStart + key * 16 + 4);
  const w = glb.readFloatLE(wristStart + key * 16 + 12);
  assert.ok(-2 * y * w > .95, 'The greeting should show the palm throughout the wave');
}
const greeting = 'hello，今天想要怎么了解世界？';
for (const mesh of rig.meshes) {
  const arm = mesh.name.startsWith('ArmMesh.');
  const attrs = mesh.primitives[0].attributes;
  const indices = rig.accessors[attrs.JOINTS_0];
  const weights = rig.accessors[attrs.WEIGHTS_0];
  const offset = accessor => jsonEnd + 8 + rig.bufferViews[accessor.bufferView].byteOffset;
  for (let i = 0; i < indices.count * 4; i++) {
    if (glb.readFloatLE(offset(weights) + i * 4) <= 0) continue;
    const joint = glb.readUInt16LE(offset(indices) + i * 2);
    const name = rig.nodes[rig.skins[0].joints[joint]].name;
    assert.equal(/^(Shoulder|Elbow|Wrist)\./.test(name), arm, mesh.name + ': ' + name);
    if (arm) assert.equal(name.slice(-2), mesh.name.slice(-2));
  }
}

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.READER_TEST_URL || 'http://127.0.0.1:8091';
const executablePath = process.env.CHROMIUM_EXECUTABLE || undefined;

const browser = await chromium.launch({
  executablePath,
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist']
});

const digest = buffer => createHash('sha1').update(buffer).digest('hex');
const results = [];

async function open(context, {blockModel = false} = {}) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (blockModel) await page.route('**/models/*.glb', route => route.abort());
  await page.goto(base, {waitUntil: 'load'});
  return {page, errors};
}

try {
  // 1. 桌面端：模型就位、canvas 有实际像素尺寸、动画在跑
  {
    const context = await browser.newContext({viewport: {width: 1280, height: 900}, deviceScaleFactor: 2});
    const {page, errors} = await open(context);
    await page.waitForSelector('.hero-stage[data-live="true"]', {timeout: 25000});
    await page.waitForFunction(
      () => Number(getComputedStyle(document.querySelector('.hero-canvas')).opacity) > 0.9,
      null,
      {timeout: 5000}
    );
    const state = await page.evaluate(() => {
      const stage = document.querySelector('.hero-stage');
      const canvas = document.querySelector('.hero-canvas');
      const rect = stage.getBoundingClientRect();
      return {
        buffer: [canvas.width, canvas.height],
        css: [Math.round(rect.width), Math.round(rect.height)],
        motion: stage.dataset.motion,
        poster: Number(getComputedStyle(document.querySelector('.hero-poster')).opacity),
        canvasOpacity: Number(getComputedStyle(canvas).opacity),
        role: stage.getAttribute('role'),
        label: stage.getAttribute('aria-label')
      };
    });
    assert.ok(state.buffer[0] > 200 && state.buffer[1] > 200, `画布尺寸过小：${state.buffer}`);
    assert.equal(state.motion, 'full');
    assert.ok(state.canvasOpacity > 0.9, `3D 未显示：opacity ${state.canvasOpacity}`);
    assert.ok(state.poster < 0.1, `静态图未隐藏：${state.poster}`);
    assert.equal(state.role, 'img');
    assert.ok(state.label && state.label.length > 0, '缺少可访问名称');

    await page.waitForTimeout(600);
    const a = await page.locator('.hero-stage').screenshot();
    await page.waitForTimeout(420);
    const b = await page.locator('.hero-stage').screenshot();
    assert.notEqual(digest(a), digest(b), '待机动效没有帧变化');
    assert.deepEqual(errors, [], `页面报错：${errors.join(' / ')}`);

    // 点击应当触发一次跳跃，并且不产生异常
    await page.locator('.hero-canvas').click({position: {x: 90, y: 120}});
    await page.waitForTimeout(240);
    await page.screenshot({path: '../test-artifacts-ui/hero-3d-desktop.png'});
    assert.deepEqual(errors, []);
    results.push('desktop: 模型加载 / 待机动效 / 点击反应');
    await context.close();
  }

  // 2. 减少动效：照常渲染一帧，但不再变化
  {
    const context = await browser.newContext({
      viewport: {width: 1280, height: 900},
      reducedMotion: 'reduce'
    });
    const {page, errors} = await open(context);
    await page.waitForSelector('.hero-stage[data-live="true"]', {timeout: 25000});
    const motion = await page.getAttribute('.hero-stage', 'data-motion');
    assert.equal(motion, 'reduced');
    const canvas = page.locator('canvas');
    const frame = () => canvas.evaluate(el => el.toDataURL());
    const a = await frame();
    await page.waitForTimeout(500);
    const b = await frame();
    assert.equal(digest(a), digest(b), '减少动效下画面仍在动');
    assert.equal(await page.locator('.welcome-bubble').textContent(), greeting);
    await page.locator('#start-text').fill('test');
    assert.equal(await page.locator('canvas').getAttribute('data-pose'), 'Listen');
    assert.equal(await page.locator('.welcome-bubble').count(), 0);
    await page.getByRole('button', {name:'试读一篇示例'}).click();
    await page.getByRole('button', {name:'返回',exact:true}).click();
    await page.waitForSelector('canvas[data-pose="Greet"]');
    assert.equal(await page.locator('.welcome-bubble').textContent(), greeting);
    const box = await canvas.boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.waitForSelector('canvas[data-turning="true"]');
    const front = await frame();
    await page.mouse.move(cx + box.width / 4, cy);
    const side = await frame();
    assert.notEqual(digest(front), digest(side), 'Dragging should turn the rendered model');
    await page.mouse.up();
    assert.equal(await canvas.getAttribute('data-pose'), 'Idle');
    assert.equal(digest(await frame()), digest(side), 'The chosen direction should persist on release');
    await page.reload();
    await page.waitForSelector('canvas[data-pose="Greet"]');
    let previous;
    for (let round = 0; round < 2; round++) {
      const seen = new Set();
      for (let i = 0; i < 4; i++) {
        await page.mouse.click(cx, cy);
        const pose = await canvas.getAttribute('data-pose');
        const coloredPixels = await canvas.evaluate(el => {
          const copy = document.createElement('canvas');
          copy.width = el.width;
          copy.height = el.height;
          const ctx = copy.getContext('2d');
          ctx.drawImage(el,0,0);
          const {data} = ctx.getImageData(0,0,copy.width,copy.height);
          let colored = 0;
          for (let j = 0; j < data.length; j += 4) {
            const channels = [data[j],data[j+1],data[j+2]];
            if (Math.max(...channels)-Math.min(...channels) > 52 && data[j+3] > 200) colored++;
          }
          return colored;
        });
        assert.equal(coloredPixels > 8, pose === 'OfferFlower', 'Only the flower pose should show a colorful bloom');
        assert.notEqual(pose, previous);
        previous = pose;
        seen.add(pose);
      }
      assert.deepEqual([...seen].sort(), ['Comfort','Hug','Jump','OfferFlower']);
    }
    assert.deepEqual(errors, []);
    results.push('reduced-motion: 静态渲染');
    await context.close();
  }

  // 3. 模型加载失败：退回静态图，页面不受影响
  {
    const context = await browser.newContext({viewport: {width: 1280, height: 900}});
    const {page} = await open(context, {blockModel: true});
    await page.waitForTimeout(1500);
    const state = await page.evaluate(() => {
      const stage = document.querySelector('.hero-stage');
      return {
        live: stage.dataset.live,
        poster: Number(getComputedStyle(document.querySelector('.hero-poster')).opacity)
      };
    });
    assert.equal(state.live, 'false', '模型失败时不应标记为已就绪');
    assert.ok(state.poster > 0.9, '模型失败时静态图应保持可见');
    await page.locator('.hero-stage').screenshot({path: '../test-artifacts-ui/hero-3d-fallback.png'});
    results.push('fallback: 静态图兜底');
    await context.close();
  }

  // 4. 移动端：形象不溢出、不压住标题
  {
    const context = await browser.newContext({
      viewport: {width: 390, height: 844},
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true
    });
    const {page, errors} = await open(context);
    await page.waitForSelector('.hero-stage[data-live="true"]', {timeout: 25000});
    const state = await page.evaluate(() => {
      const stage = document.querySelector('.hero-stage').getBoundingClientRect();
      const heading = document.querySelector('.start h1').getBoundingClientRect();
      return {
        width: Math.round(stage.width),
        overlap: Math.round(stage.bottom - heading.top),
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    });
    assert.ok(state.width >= 120, `移动端形象过小：${state.width}`);
    assert.ok(state.overlap <= 0, `形象压住标题：${state.overlap}px`);
    assert.ok(state.overflow <= 0, `页面横向溢出：${state.overflow}px`);
    await page.screenshot({path: '../test-artifacts-ui/hero-3d-mobile.png'});
    assert.deepEqual(errors, []);
    results.push('mobile: 尺寸 / 布局');
    await context.close();
  }

  console.log(results.map(line => `✓ ${line}`).join('\n'));
} finally {
  await browser.close();
}
