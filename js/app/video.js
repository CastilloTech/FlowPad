/* LosSoulx FlowPad — the lyric video: a finished mix with its words lighting up as they're rapped,
 * drawn on a canvas and recorded on the device (MediaRecorder) in real time — a vertical video to
 * post. lines: FP.kit.lyricLines (each word on the mix's clock).
 */
'use strict';

/** The video type this browser records: MP4 where it can (it plays everywhere), else WebM. */
function videoType() {
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return null;
  return ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find((m) => MediaRecorder.isTypeSupported(m)) || null;
}

/**
 * Draw one frame at time t (seconds into the mix). The line being rapped is big in the middle, its
 * words lit as they're reached (the one on now in the accent colour); the line before fades above,
 * the next waits below. The section's name sits over its first line; a dot pulses on the beat.
 */
function drawLyricFrame(g, W, H, t, { lines, title, sub, bpm, duration, colors }) {
  g.fillStyle = colors.bg;
  g.fillRect(0, 0, W, H);
  // a soft glow that breathes with the beat
  const beat = bpm ? (t * bpm) / 60 : 0, pulse = bpm ? Math.max(0, 1 - (beat % 1) * 2.5) : 0;
  const grd = g.createRadialGradient(W / 2, H * 0.48, 0, W / 2, H * 0.48, W * 0.9);
  grd.addColorStop(0, colors.glow);
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.5 + 0.25 * pulse;
  g.fillStyle = grd;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;
  // title and what it is
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = colors.text;
  g.font = `700 ${Math.round(W * 0.052)}px ${colors.font}`;
  g.fillText(title, W / 2, H * 0.1, W * 0.86);
  if (sub) { g.fillStyle = colors.dim; g.font = `500 ${Math.round(W * 0.032)}px ${colors.font}`; g.fillText(sub, W / 2, H * 0.1 + W * 0.055, W * 0.86); }
  // the line on now: the last one started (held a moment past its bar), else the next one coming
  let i = -1;
  for (let k = 0; k < lines.length; k++) if (lines[k].words[0].t - 0.15 <= t) i = k;
  const now = i >= 0 ? lines[i] : null;
  const next = lines[i + 1] || null;
  const size = Math.round(W * 0.075), lh = size * 1.25;
  const wrap = (words, font) => {
    g.font = font;
    const out = [[]];
    let w = 0;
    const space = g.measureText(' ').width, max = W * 0.84;
    words.forEach((x, i) => {
      const ww = g.measureText(x.text).width;
      if (w && w + space + ww > max) { out.push([]); w = 0; }
      out[out.length - 1].push({ ...x, w: ww, i });
      w += (w ? space : 0) + ww;
    });
    return { rows: out, space };
  };
  const block = (line, y, mode) => {
    const font = `${mode === 'now' ? 800 : 600} ${mode === 'now' ? size : Math.round(size * 0.62)}px ${colors.font}`;
    const { rows, space } = wrap(line.words, font);
    const h = mode === 'now' ? lh : lh * 0.62;
    let yy = y - ((rows.length - 1) * h) / 2;
    if (mode === 'now' && line.label) {
      g.font = `700 ${Math.round(W * 0.034)}px ${colors.font}`;
      g.fillStyle = colors.accent;
      g.textAlign = 'center';
      g.fillText(line.label.toUpperCase(), W / 2, yy - size * 1.1);
      g.font = font;
    }
    g.textAlign = 'left';
    for (const r of rows) {
      const tw = r.reduce((a, x) => a + x.w, 0) + space * (r.length - 1);
      let x = (W - tw) / 2;
      for (const wd of r) {
        if (mode === 'now') {
          const after = line.words.slice(wd.i + 1).find((q) => q.t > wd.t);
          const on = t >= wd.t && (!after || t < after.t) && t < line.t1 + 0.2;
          g.fillStyle = on ? colors.accent : t >= wd.t ? colors.text : colors.dim;
        } else g.fillStyle = mode === 'prev' ? colors.faint : colors.dim;
        g.fillText(wd.text, x, yy);
        x += wd.w + space;
      }
      yy += h;
    }
  };
  const mid = H * 0.5;
  if (i > 0 && t < lines[i].t1 + 0.5) block(lines[i - 1], mid - lh * 2.4, 'prev');
  if (now && t < now.t1 + 1.2) block(now, mid, 'now');
  else if (next) block(next, mid, 'now');
  if (next && (now && t < now.t1 + 1.2)) block(next, mid + lh * 2.4, 'next');
  // the beat, and how far through
  g.fillStyle = colors.accent;
  g.globalAlpha = 0.35 + 0.65 * pulse;
  g.beginPath();
  g.arc(W / 2, H * 0.9, W * (0.012 + 0.006 * pulse), 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  g.fillStyle = colors.faint;
  g.fillRect(W * 0.08, H * 0.94, W * 0.84, Math.max(2, W * 0.004));
  g.fillStyle = colors.accent;
  g.fillRect(W * 0.08, H * 0.94, W * 0.84 * Math.min(1, t / (duration || 1)), Math.max(2, W * 0.004));
}

/**
 * Make the lyric video: buffer (the mix, an AudioBuffer), lines, title, sub, bpm, name (the file,
 * without its extension), onDone after it's saved or shared.
 */
function lyricVideo({ buffer, lines, title, sub = '', bpm = 0, name, onDone }) {
  const type = videoType();
  if (!type) { toast('This browser can’t make videos'); return; }
  const W = 720, H = 1280, css = getComputedStyle(document.body);
  const v = (k, d) => (css.getPropertyValue(k) || '').trim() || d;
  const colors = {
    bg: '#0d0d10', text: '#f4f4f6', dim: 'rgba(244,244,246,0.42)', faint: 'rgba(244,244,246,0.16)',
    accent: v('--accent', '#ff4d6d'), glow: 'rgba(255,255,255,0.07)', font: v('--font', 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif'),
  };
  const opts = { lines, title, sub, bpm, duration: buffer.duration, colors };
  const sh = sheet({
    title: 'Lyric video',
    html: `<div class="lv"><canvas id="lvc" width="${W}" height="${H}"></canvas></div>
      <p class="msg" id="lvm">Recording in real time — ${fmtDur(buffer.duration)}. Keep this screen open.</p>
      <div class="mbar"><i id="lvp" style="animation:none;width:0"></i></div>
      <div class="sheet-actions" id="lva"><button class="btn" data-close>Cancel</button></div>`,
  });
  const cv = $('#lvc', sh.el), g = cv.getContext('2d');
  drawLyricFrame(g, W, H, 0, opts);
  const ctx = audio.ensure(), dest = ctx.createMediaStreamDestination(), src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(dest);
  const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mr = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 3500000, audioBitsPerSecond: 192000 });
  const chunks = [];
  let raf = 0, t0 = 0, cancelled = false, done = false;
  mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  const frame = () => {
    const t = ctx.currentTime - t0;
    drawLyricFrame(g, W, H, Math.max(0, t), opts);
    const p = $('#lvp', sh.el);
    if (p) p.style.width = `${Math.min(100, (t / buffer.duration) * 100)}%`;
    raf = requestAnimationFrame(frame);
  };
  // the canvas is only sent on change: a timer keeps frames coming when the screen's rAF is throttled
  const keep = setInterval(() => { if (!done) drawLyricFrame(g, W, H, Math.max(0, ctx.currentTime - t0), opts); }, 1000 / 15);
  const stop = () => { cancelAnimationFrame(raf); clearInterval(keep); try { src.stop(); } catch (e) { /* not started */ } stream.getTracks().forEach((x) => x.stop()); };
  mr.onstop = () => {
    stop();
    if (cancelled) return;
    done = true;
    const ext = /mp4/.test(type) ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type: type.split(';')[0] });
    const fname = `${name} (lyric video).${ext}`;
    const file = window.File && new File([blob], fname, { type: blob.type });
    const canShare = navigator.canShare && file && navigator.canShare({ files: [file] });
    $('#lvm', sh.el).textContent = `${fname} · ${(blob.size / 1048576).toFixed(1)} MB`;
    $('#lva', sh.el).innerHTML = `${canShare ? '<button class="btn" data-a="lvshare">Share</button>' : ''}<button class="btn primary" data-a="lvsave">Download</button>`;
    sh.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'lvsave') { sh.close(); download(fname, blob); if (onDone) onDone(); }
      if (b.dataset.a === 'lvshare') { sh.close(); navigator.share({ files: [file], title: fname }).catch(() => {}); if (onDone) onDone(); }
    });
    S.lastVideo = { name: fname, size: blob.size, type: blob.type, blob }; // for the tests: what was made
  };
  sh.onclose = () => { if (!done) { cancelled = true; if (mr.state !== 'inactive') mr.stop(); else stop(); } };
  src.onended = () => setTimeout(() => { if (mr.state !== 'inactive') mr.stop(); }, 300);
  mr.start(500);
  t0 = ctx.currentTime + 0.15;
  src.start(t0);
  frame();
}
lyricVideo.supported = () => !!videoType() && !!HTMLCanvasElement.prototype.captureStream;
