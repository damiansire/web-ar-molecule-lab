import { chromium } from 'playwright';
const [name, port] = [process.argv[2], process.argv[3]];
const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream'] });
for (const mode of ['hand', 'head']) {
  const c = await b.newContext({ viewport: { width: 1000, height: 620 }, locale: 'en-US', permissions: ['camera'] }); const out = []; const t00 = Date.now();
  await c.route((u) => !/^(localhost|storage\.googleapis\.com)$/.test(new URL(u).hostname), (r) => { out.push(Math.round((Date.now() - t00) / 1000) + 's ' + r.request().method() + ' ' + r.request().url() + ' ' + (r.request().postDataBuffer()?.length ?? 0) + 'B'); return r.abort(); });
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => /error|warn/.test(m.type()) && !/frame-ancestors|GL Driver|gl_context|landmark_proj|Blit/.test(m.text()) && errs.push(m.text().slice(0, 200)));
  await p.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = class { start() {} stop() {} abort() {} }; const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const g = cv.getContext('2d'); let n = 0; setInterval(() => { g.fillStyle = n++ % 2 ? '#5b6472' : '#5c6573'; g.fillRect(0, 0, 640, 360); }, 66); window.an = 0; const RW = Worker; window.Worker = class extends RW { constructor(...a) { super(...a); this.addEventListener('message', (e) => { if (e.data?.type === 'result') an++; }); } }; navigator.mediaDevices.getUserMedia = async () => cv.captureStream(15); });
  await p.goto('http://localhost:' + port + '/web-ar-molecule-lab/atoms/'); await p.waitForTimeout(800);
  // A worker of this script that calls outside: if this is not seen, nothing below means anything.
  await p.evaluate(() => new Promise((done) => { const w = new Worker(URL.createObjectURL(new Blob(["fetch('https://control.example/').catch(() => 0).then(() => postMessage(1))"]))); w.onmessage = done; setTimeout(done, 4000); }));
  await p.click('.way.' + mode); await p.waitForTimeout(800); await p.click('#spoken button[lang=en]');
  const started = await p.waitForFunction(() => document.body.classList.contains('playing'), null, { timeout: 120000 }).then(() => true, () => false);
  const n0 = await p.evaluate(() => an); await p.waitForTimeout(150000); const n1 = await p.evaluate(() => an);
  console.log(name, mode, 'started', started, 'answers in 150 s', n1 - n0, 'outside', JSON.stringify(out), 'console', JSON.stringify([...new Set(errs)])); await c.close();
}
await b.close();
