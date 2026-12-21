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
    // The first six groups contain animated hulls. The last contains
    // mercury drops. Both renderers trace the same coloured drop rims.
    const proto=CanvasRenderingContext2D.prototype;
    const draw=proto.drawImage, arc=proto.arc;
    window.hullFrames=new Set();
    window.dropFrames=new Map();
    window.shaderDrops=0;
    window.fusionFrames=new Set();
    window.hullSizes=new Map();
    // Look at hull scale separately from the equation, which stays 18px.
    let hullHeight=1;
    const rounded=proto.roundRect;
    proto.roundRect=function(...args) {
      if(this.canvas.isConnected)hullHeight=this.getTransform().d;
      return rounded.apply(this,args);
    };
    proto.drawImage=function(source,...args) {
      if (source instanceof HTMLCanvasElement && source.width===480 && source.height===256 &&
          this.canvas.isConnected) {
        hullHeight=this.getTransform().d;
        window.fusionFrames.add(hullHeight);
      }
      if (source instanceof HTMLCanvasElement && source.width===1152 && source.height===2016) {
        if(args[1]>=1728)window.shaderDrops++;
        else if(this.canvas.isConnected) {
          hullHeight=this.getTransform().d;
          window.hullFrames.add(args[0]+','+args[1]);
        }
      }
      return draw.call(this,source,...args);
    };
    proto.arc=function(x,y,r,...args) {
      if(r===0.93) {
        const time=performance.now();
        window.dropFrames.set(time,(window.dropFrames.get(time)||0)+1);
      }
      return arc.call(this,x,y,r,...args);
    };
    // Read the first equation the game paints without relying on compiler names.
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
      if (/^\d+ [−+×/] \d+$/.test(text)) {
        window.firstEquation ??= text;
        window.hullSizes.set(text,hullHeight);
      }
      return paint.call(this, text, ...args);
    };
  }, gpu);
  await page.clock.install({time:new Date('2026-01-01T12:00:00Z')});
  await page.goto(url);
  await page.locator('#euclid-nav').click();
  await page.locator('button.sketch-card').filter({hasText:'Add Venture'}).click();
  const layer = page.locator('[data-venture-gpu]');
  if (gpu) await layer.waitFor({state:'visible', timeout:10000});
  // Constrain the two-lane test to a single lane so the next ship
  // crosses the spray. Desktop still exercises ordinary random spawns.
  if(mobile)await page.evaluate(()=>{
    let seed=13;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/8589934592);
  });
  await page.locator('#venture-pause[aria-label="Start"]').click();
  await page.locator('#venture-pause[aria-label="Pause"]').waitFor();
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));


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
      let ring = 0, hull = 0, blue=0, violet=0;
      for (let i=0; i<10000; i++) {
        const r = Math.hypot(i%100-50, Math.floor(i/100)-50);
        if (r>29 && r<46) {
          const red=pixels[4*i], green=pixels[4*i+1], b=pixels[4*i+2];
          if(b>160)ring++;
          if(b>160 && b>red+65)blue++;
          if(b>160 && red>green+45)violet++;
        }
        if (r<22 && pixels[4*i]>100 && pixels[4*i+1]>145) hull++;
      }
      return {ring, hull, blue, violet};
    }, frame.toString('base64'));
  }
  async function readiness(arc,nova) {
    assert.equal(await page.locator('#venture-arc').isEnabled(),arc);
    assert.equal(await page.locator('#venture-nova').isEnabled(),nova);
    const pixels=await highlights();
    assert.ok(pixels.hull>145,'player remains visible independently of the ring');
    assert.equal(pixels.blue>90,arc,'blue mercury follows Twin Arc readiness');
    assert.equal(pixels.violet>65,nova,'violet mercury follows Nova readiness');
    if(!arc)assert.ok(pixels.ring<20,'no ring when specials cannot fire');
  }
  await page.clock.runFor(1800);
  await readiness(false,false);
  await page.clock.runFor(2800);
  await readiness(true,false);
  await page.clock.runFor(2900);
  await readiness(true,true);
  const reflections = await page.evaluate(() => window.hullFrames.size);
  const peakDrops = () => page.evaluate(() => {
    const count=Math.max(0,...window.dropFrames.values());
    window.dropFrames.clear();
    return count;
  });
  assert.equal(reflections>10, gpu, 'WebGPU samples the moving metal finish');
  const [a, op, b] = (await page.evaluate(() => window.firstEquation)).split(' ');
  const answer = {'+':Number(a)+Number(b), '−':a-b, '×':a*b, '/':a/b}[op];
  const travel = {'+':550, '−':220, '×':650, '/':750}[op];
  const shields = page.locator('#venture-status-shields');
  const score = page.locator('#venture-status-score');
  await page.keyboard.type('99');
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  assert.equal(await shields.textContent(), '◆3');
  assert.ok(await peakDrops()>0, 'incoming mercury droplets');
  await page.keyboard.press('p');
  await page.clock.runFor(1000);
  assert.ok((await highlights()).ring < 10, 'paused overlay is clear');
  assert.equal(await shields.textContent(), '◆3');
  assert.equal(await peakDrops(),0,'paused flight emits no drops');
  await page.keyboard.press('p');
  await page.clock.runFor(travel);
  assert.equal(await shields.textContent(), '◆2');
  assert.ok(await peakDrops()>=20,'shield returns a spray at contact');
  await page.clock.runFor(600);
  await readiness(true,false);
  await peakDrops();
  const neighbour=await page.evaluate(()=>[...window.hullSizes.keys()][1]);
  await page.keyboard.type(String(answer));
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  assert.equal(await score.textContent(), '★0');
  const inFlight=await peakDrops();
  assert.ok(inFlight>=2 && inFlight<=7,'a player drop and a short trail before impact');
  await page.clock.runFor(165);
  assert.equal(await score.textContent(), '★110');
  const count=await peakDrops();
  assert.ok(count>=40 && count<=47,'a hull and the incoming drop split into separate beads');
  assert.equal(await page.evaluate(() => window.shaderDrops>0),gpu);
  await page.clock.runFor(200);
  assert.ok(await peakDrops()>=18,'rebounding drops persist after impact');
  await page.clock.runFor(1300);
  await peakDrops();
  await page.clock.runFor(90);
  assert.equal(await peakDrops(),0,'the spray fully clears');
  if(mobile) {
    const size=await page.evaluate(name=>window.hullSizes.get(name),neighbour);
    const stages=await page.evaluate(()=>window.fusionFrames.size);
    if(gpu)assert.ok(stages>3,'the live mercury surface grows across multiple frames');
    else assert.equal(stages,0);
    assert.ok(size>1 && size<=1.116,'survivor retains a bounded amount of mercury');
    assert.equal(await score.textContent(),'★110');
    assert.equal(await shields.textContent(),'◆2');
    const [x,operator,y]=neighbour.split(' ');
    await page.keyboard.type(String({'+':Number(x)+Number(y),'−':x-y,'×':x*y,'/':x/y}[operator]));
    await page.keyboard.press('Enter');
    await page.clock.runFor(270);
    assert.equal(await score.textContent(),'★230','absorbing ship still takes its original answer');
    await page.clock.runFor(1800);
    await readiness(true,false);
    await page.keyboard.press('q');
    await page.clock.runFor(1200);
    assert.equal(await shields.textContent(),'◆1');
    await readiness(false,false);
  }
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
