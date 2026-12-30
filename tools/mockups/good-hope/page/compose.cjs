// Takes the pictures of the page mockups: node compose.cjs [screen ...]
const path = require('path'), { pathToFileURL } = require('url'), { chromium } = require('playwright');
const REPO = path.join(__dirname, '..', '..', '..', '..'), OUT = process.env.MOCKUP_OUT || path.join(REPO, 'docs', 'previews');
const PICTURES = pathToFileURL(path.join(process.env.MOCKUP_WORK || path.join(REPO, '.cache', 'mockups'), 'pictures')).href; // made by publish.py
const ALL = { outside: 'page-1-outside', walk: 'page-2-walk-around', floor: 'page-3-look-inside', inside: 'page-4-inside', phones: 'phones', routes: 'routes' };
(async () => {
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  for (const s of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(ALL)) {
    const big = s === 'phones', size = big ? { width: 1536, height: 1080 } : { width: 1440, height: 810 };
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: big ? 1.25 : 4 / 3 }); // 1920 pixels wide
    page.on('console', m => m.type() === 'error' && console.error(s, m.text())); page.on('pageerror', e => console.error(s, e.message));
    await page.goto(pathToFileURL(path.join(__dirname, 'index.html')) + `?screen=${s}&pictures=${encodeURIComponent(PICTURES)}`); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, `good-hope-mockup-${ALL[s]}.jpg`), type: 'jpeg', quality: 90 }); console.log(ALL[s]); await page.close();
  }
  await browser.close();
})();
