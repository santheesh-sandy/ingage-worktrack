// Renders the real sound code (note lists → oscillators → gains) to audio samples, checks pitch / loudness / length, and can write WAV previews.
// Usage: node tests/sounds.js [port]      PREVIEW_DIR=./sound-previews node tests/sounds.js   (writes .wav files you can play)
const fs = require('fs'), path = require('path');
const { makeClient, startServer } = require('./_client');
const PORT = process.argv[2] || 3219, SR = 22050;
let pass = 0, bad = 0; const ok = (c, m) => { c ? pass++ : bad++; console.log(c ? '  PASS' : '  FAIL', m) };
class Param { constructor(v) { this.value = v; this.ev = [] } setValueAtTime(v, t) { this.ev.push(['set', v, t]) } exponentialRampToValueAtTime(v, t) { this.ev.push(['exp', v, t]) } linearRampToValueAtTime(v, t) { this.ev.push(['lin', v, t]) }
  at(t) { let pv = this.value, pt = 0; for (const [k, v, et] of this.ev) { if (t < et) { if (k === 'set') return pv; const f = (t - pt) / (et - pt); return k === 'exp' ? pv * Math.pow(v / pv, f) : pv + (v - pv) * f } pv = v; pt = et } return pv } }
class Rec { constructor() { this.state = 'running'; this.currentTime = 0; this.destination = { dest: 1 }; this.osc = [] }
  createOscillator() { const o = { type: 'sine', frequency: new Param(440), connect(n) { this.out = n }, start(t) { this.t0 = t }, stop(t) { this.t1 = t } }; this.osc.push(o); return o }
  createGain() { return { gain: new Param(1), connect(n) { this.out = n } } } }
function render(rec) {
  const end = Math.max(...rec.osc.map(o => o.t1)) + .05, out = new Float32Array(Math.ceil(end * SR));
  rec.osc.forEach(o => { const chain = []; for (let n = o.out; n && !n.dest; n = n.out) chain.push(n);
    const i0 = Math.floor(o.t0 * SR), i1 = Math.min(out.length, Math.ceil(o.t1 * SR));
    for (let i = i0; i < i1; i++) { const t = i / SR, ph = 2 * Math.PI * o.frequency.at(t) * (t - o.t0); let w = Math.sin(ph); if (o.type === 'triangle') w = 2 / Math.PI * Math.asin(w);
      let a = 1; chain.forEach(g => { a *= g.gain.at(t) }); out[i] += w * a } });
  return out;
}
function goertzel(x, f, i0, i1) { let c = 2 * Math.cos(2 * Math.PI * f / SR), s1 = 0, s2 = 0; for (let i = i0; i < i1; i++) { const s = x[i] + c * s1 - s2; s2 = s1; s1 = s } return Math.sqrt(s1 * s1 + s2 * s2 - c * s1 * s2) / (i1 - i0) * 2 }
function wav(x) { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32000), 44 + i * 2); return b }
(async () => {
  const srv = await startServer(PORT);
  try {
    const c = makeClient(0); await c.login('abinesh', 'emp123');
    const NAMES = { n: 'notification', m: 'meeting', k: 'call-ring', b: 'ringback' }, R = {}, SPEC = c.run('SPEC');
    for (const k of Object.keys(NAMES)) {
      const rec = new Rec(); c.ctx.__rec = rec; c.run('window._ac=__rec'); const dur = c.run('playK("' + k + '")');
      ok(rec.osc.length > 0 && dur > 0, NAMES[k] + ': plays (' + rec.osc.length + ' oscillators, ' + dur + ' s)');
      const x = render(rec); R[k] = x; let pk = 0, e = 0; for (const v of x) { pk = Math.max(pk, Math.abs(v)); e += v * v }
      const secs = x.length / SR; ok(secs >= SPEC[k].len * .75 && secs <= SPEC[k].len + .3, NAMES[k] + ': length ' + secs.toFixed(2) + ' s matches its note list');
      ok(pk > .1 && pk < .85, NAMES[k] + ': loud enough and no clipping (peak ' + pk.toFixed(2) + ')');
      let hits = 0, tot = 0; SPEC[k].notes.filter(n => !n[5]).forEach(n => { const i0 = Math.floor((n[1] + .03 + .02) * SR), i1 = i0 + Math.floor(Math.min(.1, n[2] - .04) * SR), want = goertzel(x, n[0], i0, i1), off = goertzel(x, n[0] * 1.19, i0, i1) + goertzel(x, n[0] * .84, i0, i1) + 1e-6; tot++; if (want > off * 3 && want > .005) hits++ });
      ok(hits === tot, NAMES[k] + ': every note is heard at its pitch (' + hits + '/' + tot + ')');
      if (process.env.PREVIEW_DIR) { fs.mkdirSync(process.env.PREVIEW_DIR, { recursive: true }); const loop = k === 'k' || k === 'm' || k === 'b' ? 2 : 1, parts = []; const gap = new Float32Array(Math.floor(SR * (k === 'k' ? .5 : k === 'm' ? .8 : k === 'b' ? 2.8 : 0)));
        for (let i = 0; i < loop; i++) { parts.push(x); if (gap.length) parts.push(gap) } const all = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; parts.forEach(p => { all.set(p, o); o += p.length }); fs.writeFileSync(path.join(process.env.PREVIEW_DIR, NAMES[k] + '.wav'), wav(all)) }
    }
    const first = k => SPEC[k].notes.filter(n => !n[5])[0][0], mel = k => SPEC[k].notes.filter(n => !n[5] && n[3] >= .1).map(n => Math.round(n[0])).join();
    ok(new Set(['n', 'm', 'k', 'b'].map(mel)).size === 4, 'the four sounds are four different melodies');
    ok(R.k.length / SR > R.m.length / SR && R.k.length / SR > 2, 'call ring is a longer phrase than the meeting ring');
    console.log('Your own sound files');
    c.run('CUSTOM.k={duration:2.5}'); const rec2 = new Rec(); c.ctx.__rec = rec2; c.run('window._ac=__rec; __rec.createBufferSource=function(){return{connect:function(){},start:function(){__bs++}}}'); c.ctx.__bs = 0;
    const d = c.run('playK("k")'); ok(d === 2.5 && rec2.osc.length === 0, 'a file in the sounds folder replaces the built-in sound'); c.run('CUSTOM={}');
  } catch (e) { bad++; console.log('ERROR', e) }
  srv.kill(); console.log('\n' + pass + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
})();
