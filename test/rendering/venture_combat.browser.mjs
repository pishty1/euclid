// Run against a served production build with Chrome and Playwright installed.
import assert from 'node:assert/strict';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({channel: 'chrome'});
const url = process.env.EUCLID_URL || 'http://127.0.0.1:8132/';

async function combat(mobile, gpu, earn=false) {
  const viewport = mobile ? {width:390, height:844} : {width:1280, height:800};
  const page = await browser.newPage({viewport, hasTouch:mobile, isMobile:mobile});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(useGPU => {
    if (!useGPU) Object.defineProperty(navigator, 'gpu', {value:undefined});
    // Sample actual hull pixels before any impacts. Use a separate
    // offscreen surface so the test never alters the game canvas.
    const proto=CanvasRenderingContext2D.prototype;
    const draw=proto.drawImage, arc=proto.arc;
    window.hullFrames=new Set();
    window.dropFrames=new Map();
    window.shotRadii=[];
    window.visible=new Map();
    window.shaderDrops=0;
    window.fusionFrames=new Set();
    window.wetFrames=new Set();
    window.hullSizes=new Map();
    window.centres=new Map();
    window.tracks=[];
    // Look at hull scale separately from the equation, which stays 18px.
    let hullHeight=1;
    const sample=new OffscreenCanvas(72,36).getContext('2d',{willReadFrequently:true});
    proto.drawImage=function(source,...args) {
      if(source instanceof HTMLCanvasElement && this.canvas.isConnected) {
        const fallback=source.width===144 && source.height===72;
        const live=source.width===480 && source.height===256;
        if(live || fallback) {
          hullHeight=this.getTransform().d;
          (live?window.fusionFrames:window.wetFrames).add(hullHeight);
          if(window.hullFrames.size<48) {
            sample.clearRect(0,0,72,36);
            sample.drawImage(source,0,0,72,36);
            const pixels=sample.getImageData(0,0,72,36).data;
            let hash=0;
            for(let i=3;i<pixels.length;i+=4)hash=(Math.imul(hash,31)+pixels[i])|0;
            if(hash)window.hullFrames.add(hash);
          }
        }
        if(source.width===44 && source.height===44)window.shaderDrops++;
      }
      return draw.call(this,source,...args);
    };
    proto.arc=function(x,y,r,...args) {
      if(r===0.93) {
        const time=performance.now();
        if(this.strokeStyle==='#65ffdf') {
          const {a,b,c,d}=this.getTransform();
          window.shotRadii.push(Math.sqrt(Math.abs(a*d-b*c)));
        }
        const m=this.getTransform();
        if(window.tracks.at(-1)?.time!==time) {
          window.tracks.push({time,drops:[]});
          if(window.tracks.length>2)window.tracks.shift();
        }
        window.tracks.at(-1).drops.push({x:m.e,y:m.f,r:Math.sqrt(Math.abs(m.a*m.d-m.b*m.c))});
        window.dropFrames.set(time,(window.dropFrames.get(time)||0)+1);
      }
      return arc.call(this,x,y,r,...args);
    };
    // Read the first equation the game paints without relying on compiler names.
    const paint = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
      if (/^\d+ [−+×/] \d+$/.test(text)) {
        window.firstEquation ??= text;
        if(this.getTransform().f>0)window.visible.set(text,performance.now());
        window.hullSizes.set(text,hullHeight);
        const {e:x,f:y}=this.getTransform();
        window.centres.set(text,{x,y});
      }
      return paint.call(this, text, ...args);
    };
  }, gpu);
  await page.clock.install({time:new Date('2026-01-01T12:00:00Z')});
  await page.goto(url);
  await page.locator('#euclid-nav').click();
  await page.locator('.sketch-card').filter({hasText:'Add Venture'}).click();
  const layer = page.locator('[data-venture-gpu]');
  if (gpu) await layer.waitFor({state:'visible', timeout:10000});
  // Constrain the two-lane test to a single lane so the next ship
  // crosses the spray. Desktop still exercises ordinary random spawns.
  if(mobile)await page.evaluate(()=>{
    let seed=13;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/8589934592);
  });
  // Start on a fixed clock tick. Even one extra frame changes the
  // fracture seed and whether the second shot passes through a drop.
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'));
  await page.locator('#venture-pause[aria-label="Start"]').evaluate(button=>button.click());
  await page.clock.runFor(64);
  await page.locator('#venture-pause[aria-label="Pause"]').waitFor();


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
      // A drifting droplet can be bright inside the annulus. A ready
      // ring spans many angles even when a few beads cross the rim.
      let hull=0, leftJet=0, rightJet=0, gap=0;
      const blue=new Set(), violet=new Set();
      const coloured=new Set();
      for (let i=0; i<10000; i++) {
        const r = Math.hypot(i%100-50, Math.floor(i/100)-50);
        if (r>29 && r<46) {
          const red=pixels[4*i], green=pixels[4*i+1], b=pixels[4*i+2];
          const sector=Math.floor(12*Math.atan2(Math.floor(i/100)-50,i%100-50)/Math.PI);
          if(b>160)coloured.add(sector);
          if(b>160 && b>red+65)blue.add(sector);
          if(b>160 && red>green+45)violet.add(sector);
        }
        const x=i%100-50, y=Math.floor(i/100)-50;
        if(y>=13 && y<=20 && pixels[4*i+1]>135 && pixels[4*i+2]>130) {
          if(Math.abs(x+8)<=3)leftJet++;
          if(Math.abs(x-8)<=3)rightJet++;
          if(Math.abs(x)<=2)gap++;
        }
        if (r<22 && pixels[4*i]>100 && pixels[4*i+1]>145) hull++;
      }
      return {ring:coloured.size, hull, leftJet,rightJet,gap, blue:blue.size, violet:violet.size};
    }, frame.toString('base64'));
  }
  async function readiness(arc,nova) {
    assert.equal(await page.locator('#venture-arc').isEnabled(),arc);
    assert.equal(await page.locator('#venture-nova').isEnabled(),nova);
    const pixels=await highlights();
    assert.ok(pixels.hull>145,'player remains visible independently of the ring');
    assert.equal(pixels.blue>=8,arc,'blue mercury follows Twin Arc readiness');
    assert.equal(pixels.violet>=8,nova,'violet mercury follows Nova readiness');
    if(!arc)assert.ok(pixels.ring<10,'no ring when specials cannot fire');
  }
  await page.clock.runFor(1800);
  await readiness(false,false);
  const idle=await highlights();
  assert.ok(idle.leftJet>=6 && idle.rightJet>=6 && idle.gap<4,
    'two separate engines are visible before a weapon is ready');
  const shields = page.locator('#venture-status-shields');
  const score = page.locator('#venture-status-score');
  const charge = page.locator('#venture-status-charge');
  await page.keyboard.press('q');
  await page.keyboard.press('w');
  await page.clock.runFor(32);
  assert.equal(await shields.textContent(),'◆3','too few targets, no shields spent');
  if(earn) {
    for(let n=1;n<=8;n++) {
      let equation;
      for(let i=0;i<10 && !equation;i++) {
        await page.clock.runFor(500);
        equation=await page.evaluate(()=>[...window.visible].find(([,time])=>performance.now()-time<35)?.[0]);
      }
      assert.ok(equation,'another equation entered the field');
      const [x,op,y]=equation.split(' ');
      await page.keyboard.type(String({'+':Number(x)+Number(y),'−':x-y,'×':x*y,'/':x/y}[op]));
      await page.keyboard.press('Enter');
      await page.clock.runFor(250);
      assert.equal(await charge.textContent(),(n%8)+'/8');
      assert.equal(await shields.textContent(),n<6?'◆3':n<8?'◆4':'◆5',
        'perfect first wave and eighth correct answer each award one shield');
    }
    await page.clock.runFor(5600);
    await readiness(true,true);
    await page.locator('#venture-nova').tap();
    await page.clock.runFor(450);
    assert.equal(await shields.textContent(),'◆3');
    assert.equal(await charge.textContent(),'0/8');
    assert.equal(await score.textContent(),'★1310');
    await readiness(false,false);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Passed shield rewards and Nova button');
    return;
  }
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
  assert.ok(reflections>32,'unstruck hulls have more than 32 distinct silhouettes');
  const [a, op, b] = (await page.evaluate(() => window.firstEquation)).split(' ');
  const answer = {'+':Number(a)+Number(b), '−':a-b, '×':a*b, '/':a/b}[op];
  const travel = {'+':550, '−':220, '×':650, '/':750}[op];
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
  const lingering=await peakDrops();
  assert.ok(lingering>0,'reflected spray survives the old timeout');
  const neighbour=await page.evaluate(()=>[...window.hullSizes.keys()][1]);
  await page.keyboard.type(String(answer));
  await page.keyboard.press('Enter');
  await page.clock.runFor(100);
  assert.equal(await score.textContent(), '★0');
  const inFlight=await peakDrops();
  assert.ok(inFlight>=2 && inFlight<=lingering+7,'a player drop and a short trail before impact');
  await page.clock.runFor(165);
  assert.equal(await score.textContent(), '★110');
  const count=await peakDrops();
  assert.ok(count>=40 && count<=lingering+47,'a hull and the incoming drop split into separate beads');
  assert.equal(await page.evaluate(() => window.shaderDrops>0),gpu);
  await page.clock.runFor(200);
  assert.ok(await peakDrops()>=18,'rebounding drops persist after impact');
  // The new wake changes the fracture silhouette. Fire on a crossing
  // instead of assuming a parcel is on the firing line at a fixed time.
  let wait=mobile?300:1300;
  await page.clock.runFor(wait);
  await peakDrops();
  await page.clock.runFor(90);
  assert.ok(await peakDrops()>0,'loose mercury stays in play after the impact clears');
  if(mobile) {
    const crossing=()=>page.evaluate(name=>{
      const [prev,now]=window.tracks;
      if(!prev || now.time-prev.time>30)return false;
      const {x,y}=window.centres.get(name);
      const sx=innerWidth/2, sy=innerHeight-130;
      const length=Math.hypot(x-sx,y-sy), ux=(x-sx)/length, uy=(y-sy)/length;
      for(const d of now.drops) {
        if(d.r<1)continue;
        const last=prev.drops.find(p=>Math.abs(p.r-d.r)<0.001 && Math.hypot(d.x-p.x,d.y-p.y)<8);
        if(!last)continue;
        const along=(d.x-sx)*ux+(d.y-sy)*uy;
        if(along<50 || along>length-75)continue;
        const frames=180*(along-24)/(length-45)/(now.time-prev.time);
        const aheadX=d.x-sx+(d.x-last.x)*frames, aheadY=d.y-sy+(d.y-last.y)*frames;
        // Allow 3px for the player shot, inside its narrowest cross section.
        if(Math.abs(aheadX*uy-aheadY*ux)<d.r+3)return true;
      }
      return false;
    },neighbour);
    while(wait<1850 && !await crossing()) {
      await page.clock.runFor(16);
      wait+=16;
    }
    assert.ok(wait<1850,'loose mercury crosses the firing line');
    const size=await page.evaluate(name=>window.hullSizes.get(name),neighbour);
    const stages=await page.evaluate(()=>window.fusionFrames.size);
    if(gpu)assert.ok(stages>3,'the live mercury surface grows across multiple frames');
    else {
      assert.equal(stages,0);
      assert.ok(await page.evaluate(()=>window.wetFrames.size>3),'Canvas follows the simulated rim');
    }
    assert.ok(size>1 && size<=1.401,'survivor retains a bounded amount of mercury');
    assert.equal(await score.textContent(),'★110');
    assert.equal(await shields.textContent(),'◆2');
    const [x,operator,y]=neighbour.split(' ');
    await page.keyboard.type(String({'+':Number(x)+Number(y),'−':x-y,'×':x*y,'/':x/y}[operator]));
    await page.keyboard.press('Enter');
    await page.evaluate(()=>window.shotRadii=[]);
    await page.clock.runFor(270);
    assert.ok(await page.evaluate(()=>Math.max(...window.shotRadii)>8.11),
      'the next player shot grows as it crosses loose mercury');
    assert.equal(await score.textContent(),'★230','absorbing ship still takes its original answer');
    await page.clock.runFor(3100-wait);
    await readiness(true,false);
    if(gpu)await page.keyboard.press('q');
    else await page.locator('#venture-arc').tap();
    await page.clock.runFor(1200);
    assert.equal(await charge.textContent(),'2/8','specials preserve charge');
    assert.equal(await score.textContent(),'★330');
    assert.equal(await shields.textContent(),'◆1');
    await readiness(false,false);
    await page.keyboard.press('q');
    await page.keyboard.type('99');
    await page.keyboard.press('Enter');
    await page.clock.runFor(80);
    assert.equal(await shields.textContent(),'◆1','Arc cannot spend the last shield');
    assert.equal(await charge.textContent(),'0/8','wrong answer resets shield progress');
  } else {
    await page.clock.runFor(4000);
    await readiness(true,false);
    await page.keyboard.press('w');
    await page.clock.runFor(50);
    assert.equal(await shields.textContent(),'◆2','Nova must leave a shield in reserve');
  }
  assert.equal(await layer.isVisible(), gpu);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Passed', viewport, gpu ? 'WebGPU' : 'Canvas');
}

try {
  await combat(true, false, true);
  await combat(false, true);
  await combat(true, true);
  await combat(true, false);
} finally {
  await browser.close();
}
