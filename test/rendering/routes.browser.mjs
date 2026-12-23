// Serve dist/ via HTTP, then set EUCLID_URL to its root with a trailing slash.
import assert from 'node:assert/strict';
import routes from '../../src/routes.js';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.EUCLID_URL || 'http://127.0.0.1:8147/apps/euclid/';
const browser = await chromium.launch({channel:'chrome'});

async function check(mobile) {
  const page = await browser.newPage({
    viewport: mobile ? {width:390,height:844} : {width:1280,height:800},
    hasTouch:mobile, isMobile:mobile
  });
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  const active = async name => {
    await page.locator('body[data-sketch="'+name+'"] #sketch canvas').first().waitFor();
    assert.equal(await page.title(), routes.title(name));
  };
  const bundle = () => page.locator('script[src*="js/main-"]').evaluate(el=>el.src);
  assert.equal((await page.goto(root)).status(), 200);
  await page.waitForSelector('body[data-sketch="Add Venture"]');
  const script = await bundle();
  await page.evaluate(()=>{window.sameEuclid = true;});
  for (const slug of ['cellular-origins','geometry']) {
    await page.click('#euclid-nav');
    assert.equal(await page.locator('a.sketch-card').count(),routes.pages.length);
    assert.ok((await page.locator('a.sketch-card').first().getAttribute('href')).endsWith('/add-venture/'));
    await page.click('a.sketch-card[href$="/'+slug+'/"]');
    await active(routes.pages.find(p=>p.slug===slug).name);
    assert.equal(page.url(),root+slug+'/');
  }
  await page.click('#euclid-nav');
  await page.click('.restart-sketch');
  await page.goBack();
  await active('Cellular Origins');
  await page.goBack();
  assert.equal(page.url(),root);
  await page.waitForSelector('body[data-sketch="Add Venture"]');
  await page.goForward();
  await active('Cellular Origins');
  assert.equal(await page.evaluate(()=>window.sameEuclid),true);
  await page.reload();
  await active('Cellular Origins');
  for (const {slug,name} of routes.pages) {
    const response = await page.goto(root+slug+'/?utm_source=share');
    assert.equal(response.status(),200);
    const html = await response.text();
    assert.ok(html.includes('<link rel="canonical" href="'+routes.home+slug+'/"'));
    assert.ok(html.includes('<title>'+routes.title(name)+'</title>'));
    if (slug==='add-venture') {
      assert.ok(html.includes('name="twitter:card" content="summary_large_image"'));
      assert.ok(html.includes('property="og:image" content="'+routes.home+'images/add-venture.jpg"'));
      assert.equal((await page.request.get(root+'images/add-venture.jpg')).status(),200);
    }
    await active(name);
    assert.equal(await bundle(),script);
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('Passed direct links, menu, restart, history, reload and shared script',mobile?'phone':'desktop',script);
}

try { await check(false); await check(true); }
finally { await browser.close(); }
