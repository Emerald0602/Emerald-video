const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');

const OLD = 'https://emeraldx.lovable.app';
const NEW = 'https://emerald-x.pages.dev';
const wait = ms => new Promise(r => setTimeout(r, ms));

async function scroll(page, seconds) {
  await page.evaluate(ms => new Promise(done => {
    document.documentElement.style.scrollBehavior = 'auto';
    const max = document.documentElement.scrollHeight - innerHeight;
    let start;
    requestAnimationFrame(function step(t) {
      start ??= t;
      const p = Math.min((t - start) / ms, 1);
      scrollTo(0, max * (0.5 - Math.cos(Math.PI * p) / 2));
      p < 1 ? requestAnimationFrame(step) : done();
    });
  }), seconds * 1000);
}

const show = async loc => {
  await loc.evaluate(e => e.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  await wait(1800);
};
const click = async loc => {
  await loc.scrollIntoViewIfNeeded();
  await loc.hover();
  await wait(400);
  await loc.click();
  await wait(1600);
};
const section = (page, text) => page.locator('section', { has: page.locator('h1,h2', { hasText: text }) }).first();

async function drag(page, value) {
  const slider = page.locator('input[type=range]').first();
  const from = Number(await slider.inputValue());
  for (let i = 1; i <= 60; i++) {
    const v = Math.round((from + (value - from) * i / 60) / 50) * 50;
    await slider.evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, v);
    await wait(25);
  }
  await wait(1800);
}

const clips = [
  ['01-old-home', OLD, p => scroll(p, 14)],
  ['02-old-portfolio', OLD + '/portfolio', p => scroll(p, 8)],
  ['03-new-home', NEW, p => scroll(p, 18)],
  ['04-new-portfolio', NEW + '/#work', async p => {
    await scroll(p, 10);
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }));
    await wait(1500);
    await click(p.getByRole('button', { name: /preview/i }).first());
    await wait(5000);
  }],
  ['05-pricing', NEW + '/#pricing', async p => {
    await p.locator('input[type=range]').first().scrollIntoViewIfNeeded();
    await wait(1000);
    for (const v of [200, 700, 2000]) await drag(p, v);
  }],
  ['06-platform', NEW, async p => {
    const s = section(p, 'Which platform');
    await show(s);
    for (const t of ['Sell products online', 'Take bookings or memberships'])
      await click(s.getByText(t).first());
  }],
  ['07-devices', NEW, async p => {
    const s = section(p, 'One website');
    await show(s);
    await wait(4000);
    for (const t of ['Laptop', 'Mobile', 'TV'])
      await click(s.getByRole('button', { name: t }).first());
  }],
  ['08-theme', NEW, async p => {
    const toggle = () => p.getByRole('button', { name: /switch to (light|dark)|light \/ dark/i }).first();
    await click(toggle());
    await click(toggle());
  }],
];

(async () => {
  fs.mkdirSync('clips', { recursive: true });
  const browser = await chromium.launch({
    headless: false,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--kiosk', '--window-position=0,0', '--window-size=1920,1080'],
  });
  const log = [];
  for (const [name, url, actions] of clips) {
    const context = await browser.newContext({ viewport: null, colorScheme: 'light' });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    let rec;
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 60000 });
      await wait(4000);
      await page.screenshot({ path: `clips/${name}.png` });
      rec = spawn('ffmpeg', ['-y', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', '60',
        '-video_size', '1920x1080', '-i', process.env.DISPLAY, '-c:v', 'libx264',
        '-preset', 'ultrafast', '-crf', '18', '-pix_fmt', 'yuv420p', `clips/${name}.mp4`],
        { stdio: ['pipe', 'ignore', 'ignore'] });
      await wait(1000);
      await actions(page);
      await wait(1000);
      log.push(`${name}: ok`);
    } catch (e) {
      log.push(`${name}: FAILED ${e.message.split('\n')[0]}`);
    }
    if (rec) {
      const closed = new Promise(r => rec.on('close', r));
      rec.stdin.write('q');
      await closed;
    }
    await context.close();
  }
  await browser.close();
  fs.writeFileSync('clips/log.txt', log.join('\n') + '\n');
  console.log(log.join('\n'));
})();
