// Run against a served production build with Chrome and Playwright installed.
import assert from 'node:assert/strict';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({channel: 'chrome'});
const url = process.env.EUCLID_URL || 'http://127.0.0.1:8132/';

async function combat(mobile, gpu) {
  const viewport = mobile ? {width:390, height:844} : {width:1280, height:800};
  const page = await browser.newPage({viewport, hasTouch:mobile, isMobile:mobile});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(useGPU => {
    if (!useGPU) Object.defineProperty(navigator, 'gpu', {value:undefined});
    // Read the first equation the game paints without relying on compiler names.
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
      if (/^\d+ [−+×/] \d+$/.test(text)) window.firstEquation ??= text;
      return paint.call(this, text, ...args);
    };
  }, gpu);
  await page.clock.install({time:new Date('2026-01-01T12:00:00Z')});
  await page.goto(url);
  await page.locator('#euclid-nav').click();
  await page.locator('button.sketch-card').filter({hasText:'Add Venture'}).click();
  const layer = page.locator('[data-venture-gpu]');
  if (gpu) await layer.waitFor({state:'visible', timeout:10000});
  await page.locator('#venture-pause[aria-label="Start"]').click();
  await page.locator('#venture-pause[aria-label="Pause"]').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));
  await page.clock.runFor(5400);

  // Sample the shield annulus outside the ship, excluding text and keypad.
  const clip = {x:viewport.width/2-50, y:viewport.height-(mobile?130:125)-50, width:100, height:100};
  async function highlights() {
    const frame = await page.screenshot({clip});
    return page.evaluate(async data => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + data;
      await img.decode();
      const ctx = new OffscreenCanvas(100,100).getContext('2d');
      ctx.drawImage(img,0,0);
      const pixels = ctx.getImageData(0,0,100,100).data;
      let n = 0;
      for (let i=0; i<10000; i++) {
        const r = Math.hypot(i%100-50, Math.floor(i/100)-50);
        if (r>29 && r<46 && pixels[4*i+1]>175) n++;
      }
      return n;
    }, frame.toString('base64'));
  }
  assert.ok(await highlights() > 150, 'silver shield visible between shots');
  const [a, op, b] = (await page.evaluate(() => window.firstEquation)).split(' ');
  const answer = {'+':Number(a)+Number(b), '−':a-b, '×':a*b, '/':a/b}[op];
  const travel = {'+':550, '−':220, '×':650, '/':750}[op];
  const shields = page.locator('#venture-status-shields');
  const score = page.locator('#venture-status-score');
  await page.keyboard.type('99');
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  assert.equal(await shields.textContent(), '◆3');
  await page.keyboard.press('p');
  await page.clock.runFor(1000);
  assert.ok(await highlights() < 10, 'paused overlay is clear');
  assert.equal(await shields.textContent(), '◆3');
  await page.keyboard.press('p');
  await page.clock.runFor(travel);
  assert.equal(await shields.textContent(), '◆2');
  await page.keyboard.type(String(answer));
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  assert.equal(await score.textContent(), '★0');
  await page.clock.runFor(165);
  assert.equal(await score.textContent(), '★110');
  assert.equal(await layer.isVisible(), gpu);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Passed', viewport, gpu ? 'WebGPU' : 'Canvas');
}

try {
  await combat(false, true);
  await combat(true, true);
  await combat(true, false);
} finally {
  await browser.close();
}
