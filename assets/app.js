import { WebR } from '../webr/webr.js';

const CHAPTERS = ['home', 'tsa1', 'tsa2', 'tsa3'];
const TITLES = { home: 'หน้าแรก', tsa1: 'TSA 1', tsa2: 'TSA 2', tsa3: 'TSA 3' };
const SITE = 'TSA 1-3 [student]';
const DATA = ['mishkin.csv', 'bmw.csv', 'cpi_ip.csv', 'rf.csv', 'hstarts.csv', 'icecream.csv', 'incomeuk.csv',
  'crspday.csv', 'sp500.csv', 'irates.csv', 'frozenjuice.csv', 'usmacrog.csv', 'weekint.csv', 'nelsonplosser.csv', 'ex1i.csv', 'ex2a.csv'];
const engineEl = document.getElementById('engine');
const engineText = document.getElementById('engineText');
const main = document.getElementById('main');

/* ---------- R engine ---------- */
let webR = null;
let ready = false;
const readyWaiters = [];
let queue = Promise.resolve();

async function loadData() {
  for (const f of DATA) {
    const r = await fetch('data/' + f);
    if (!r.ok) throw new Error('โหลดข้อมูล ' + f + ' ไม่สำเร็จ (' + r.status + ')');
    await webR.FS.writeFile('/tmp/' + f, new Uint8Array(await r.arrayBuffer()));
  }
}

async function startR() {
  try {
    webR = new WebR({ baseUrl: new URL('../webr/', import.meta.url).href, channelType: 3 });
    await webR.init();
    await loadData();
    await webR.evalRVoid(window.TSA_PRELUDE);
    await webR.evalRVoid('options(width = 80, digits = 7); set.seed(1)');
    ready = true;
    engineEl.classList.add('ready');
    engineText.textContent = 'R พร้อมใช้งาน (webR ' + (webR.version || '') + ')';
    readyWaiters.splice(0).forEach(f => f());
    document.querySelectorAll('button[data-needs-r]').forEach(b => (b.disabled = false));
  } catch (e) {
    engineEl.classList.add('fail');
    engineText.textContent = 'โหลด R ไม่สำเร็จ: ' + (e && e.message ? e.message : e);
    console.error(e);
  }
}
function whenReady() { return ready ? Promise.resolve() : new Promise(r => readyWaiters.push(r)); }

function runR(code, w, h) {
  const job = queue.then(async () => {
    await whenReady();
    const shelter = await new webR.Shelter();
    try {
      const res = await shelter.captureR(code, {
        withAutoprint: true,
        captureStreams: true,
        captureConditions: false,
        captureGraphics: { width: w, height: h }
      });
      return { output: res.output.map(o => ({ type: o.type, text: String(o.data) })), images: res.images };
    } catch (e) {
      return { output: [{ type: 'error', text: 'Error: ' + (e && e.message ? e.message : e) }], images: [] };
    } finally {
      shelter.purge();
    }
  });
  queue = job.catch(() => {});
  return job;
}

/* ---------- คำตอบของผู้เรียน ---------- */
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { /* เบราว์เซอร์ไม่อนุญาตให้บันทึก */ } }
};

/* ---------- code cells ---------- */
function fill(template, vals) {
  return template.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vals ? vals[k] : m));
}
function autosize(ta) { ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 4) + 'px'; }

function buildCell(el) {
  const src = el.querySelector('textarea');
  const template = src.value.replace(/^\n+|\s+$/g, '');
  const title = el.dataset.title || 'R';
  const w = +(el.dataset.w || 760), h = +(el.dataset.h || 400);
  const params = el.dataset.params ? JSON.parse(el.dataset.params) : null;
  const vals = {};
  const saveKey = el.dataset.save ? 'tsa13-student:' + el.dataset.save : null;   // เก็บคำตอบไว้ในเบราว์เซอร์นี้
  el.innerHTML = '';

  const bar = document.createElement('div'); bar.className = 'bar';
  bar.innerHTML = '<span class="ttl"></span>';
  bar.querySelector('.ttl').textContent = title;
  const runBtn = document.createElement('button'); runBtn.className = 'run'; runBtn.textContent = '▶ รัน';
  const resetBtn = document.createElement('button'); resetBtn.textContent = '↺ คืนค่าเดิม';
  runBtn.dataset.needsR = '1'; runBtn.disabled = !ready;
  bar.append(runBtn, resetBtn); el.append(bar);

  let ta;
  const out = document.createElement('div'); out.className = 'out';
  let timer = null;

  if (params) {
    const box = document.createElement('div'); box.className = 'params';
    params.forEach(p => {
      vals[p.name] = p.value;
      const lab = document.createElement('label');
      const inp = document.createElement('input');
      inp.type = 'range'; inp.min = p.min; inp.max = p.max; inp.step = p.step; inp.value = p.value;
      const o = document.createElement('output'); o.textContent = p.value;
      lab.append(document.createTextNode(p.label + ' '), inp, o);
      inp.addEventListener('input', () => {
        vals[p.name] = inp.value; o.textContent = inp.value;
        ta.value = fill(template, vals); autosize(ta);
        clearTimeout(timer);
        if (ready) timer = setTimeout(run, 350);
      });
      box.append(lab);
    });
    el.append(box);
  }

  ta = document.createElement('textarea');
  ta.spellcheck = false; ta.value = (saveKey && store.get(saveKey)) || fill(template, vals);
  ta.setAttribute('aria-label', 'โค้ด R: ' + title);
  el.append(ta);
  const hint = document.createElement('div'); hint.className = 'hint';
  hint.textContent = 'แก้โค้ดได้ · กด Ctrl/⌘ + Enter เพื่อรัน';
  if (saveKey) hint.textContent += ' · บันทึกคำตอบในเบราว์เซอร์นี้โดยอัตโนมัติ';
  el.append(hint, out);
  requestAnimationFrame(() => autosize(ta));
  ta.addEventListener('input', () => { autosize(ta); if (saveKey) store.set(saveKey, ta.value); });
  ta.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); }
    if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.setRangeText('  ', s, ta.selectionEnd, 'end'); if (saveKey) store.set(saveKey, ta.value); }
  });

  async function run() {
    runBtn.disabled = true; runBtn.textContent = '… กำลังรัน';
    const res = await runR(ta.value, w, h);
    out.innerHTML = '';
    let buf = null, bufType = null;
    const flush = () => { if (buf !== null) { const pre = document.createElement('pre'); pre.className = bufType; pre.textContent = buf; out.append(pre); buf = null; } };
    res.output.forEach(o => {
      const cls = o.type === 'error' ? 'err' : (o.type === 'stderr' ? 'msg' : '');
      if (cls !== bufType) flush();
      bufType = cls; buf = (buf === null ? '' : buf + '\n') + o.text;
    });
    flush();
    res.images.forEach(img => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.style.width = Math.min(img.width, 760) + 'px';
      c.getContext('2d').drawImage(img, 0, 0); out.append(c);
    });
    runBtn.disabled = false; runBtn.textContent = '▶ รัน';
  }
  runBtn.addEventListener('click', run);
  resetBtn.addEventListener('click', () => {
    if (saveKey) {
      if (ta.value !== template && !resetBtn.dataset.sure) {
        resetBtn.dataset.sure = '1'; resetBtn.textContent = 'ลบคำตอบ? กดอีกครั้ง';
        setTimeout(() => { delete resetBtn.dataset.sure; resetBtn.textContent = '↺ คืนค่าเดิม'; }, 4000);
        return;
      }
      store.set(saveKey, null);
    }
    out.innerHTML = '';
    if (params) {
      el.querySelectorAll('.params input').forEach((inp, i) => { inp.value = params[i].value; vals[params[i].name] = params[i].value; inp.nextSibling.textContent = params[i].value; });
    }
    ta.value = fill(template, vals); autosize(ta);
  });
  el._run = run;
}

/* ---------- router ---------- */
const cache = {};
async function loadPage(id) {
  if (!cache[id]) {
    const r = await fetch('chapters/' + id + '.html');
    if (!r.ok) throw new Error('โหลดเนื้อหาไม่สำเร็จ (' + r.status + ')');
    cache[id] = await r.text();
  }
  return cache[id];
}

/* hidden self-test: #selftest runs every cell of every chapter and lists errors */
async function selfTest() {
  main.innerHTML = '<h1>Self-test</h1><pre id="st">กำลังรอ R …</pre>';
  const st = main.querySelector('#st');
  const lines = []; let nErr = 0, nCell = 0;
  await whenReady();
  for (const id of CHAPTERS) {
    const div = document.createElement('div'); div.innerHTML = await loadPage(id);
    for (const c of div.querySelectorAll('.rcell')) {
      const p = c.dataset.params ? JSON.parse(c.dataset.params) : [];
      const v = {}; p.forEach(q => (v[q.name] = q.value));
      const code = fill(c.querySelector('textarea').value, v);
      const res = await runR(code, 400, 300); nCell++;
      const bad = res.output.filter(o => o.type === 'error' || (o.type === 'stderr' && /Error|Warning/i.test(o.text)));
      if (bad.length) { nErr++; lines.push(`[${id}] ${c.dataset.title}\n   ` + bad.map(b => b.text).join('\n   ')); }
      st.textContent = `cells run: ${nCell}, with problems: ${nErr}\n\n` + lines.join('\n');
    }
  }
  st.textContent = `DONE. cells run: ${nCell}, with problems: ${nErr}\n\n` + lines.join('\n');
}

async function route() {
  if (location.hash === '#selftest') return selfTest();
  let id = (location.hash || '#home').slice(1);
  if (!CHAPTERS.includes(id)) id = 'home';
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + id));
  try {
    main.innerHTML = await loadPage(id);
  } catch (e) {
    main.innerHTML = '<h1>ขออภัย</h1><p></p>'; main.querySelector('p').textContent = e.message; return;
  }
  document.title = id === 'home' ? SITE : TITLES[id] + ' — ' + SITE;
  if (window.renderMathInElement) {
    renderMathInElement(main, { delimiters: [{ left: '$$', right: '$$', display: true }, { left: '\\(', right: '\\)', display: false }], throwOnError: false });
  }
  main.querySelectorAll('.rcell').forEach(buildCell);
  const runAll = main.querySelector('.runall');
  if (runAll) {
    runAll.dataset.needsR = '1'; runAll.disabled = !ready;
    runAll.addEventListener('click', async () => {
      runAll.disabled = true;
      for (const c of main.querySelectorAll('.rcell')) { if (c._run) await c._run(); }
      runAll.disabled = false;
    });
  }
  const i = CHAPTERS.indexOf(id);
  const nav = document.createElement('nav'); nav.className = 'chapnav';
  nav.innerHTML = (i > 0 ? `<a href="#${CHAPTERS[i - 1]}">← ${TITLES[CHAPTERS[i - 1]]}</a>` : '<span></span>') +
    (i < CHAPTERS.length - 1 ? `<a href="#${CHAPTERS[i + 1]}">${TITLES[CHAPTERS[i + 1]]} →</a>` : '<span></span>');
  main.append(nav);
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
route();
startR();
