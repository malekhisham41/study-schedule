/* Malek's Schedule - cross-device sync (v3).
   Keeps ticks, remaining time, edited durations and running timers the same on
   every device. Each field of each card is merged on its own: the newest change
   to that field wins, and a device that never had a value for it can never
   clear it. Nothing is ever replaced wholesale. */
(function () {
  var TOPIC = (location.hash.match(/topic=([A-Za-z0-9_-]+)/) || [0, 'malek-study-sync-v2-8t3m5r'])[1];
  var URLB = 'https://ntfy.sh/' + TOPIC;
  var NL = String.fromCharCode(10);
  var V = {};
  DAYS.forEach(function (d) { d.cards.forEach(function (c) { V[c.id] = 1; }); });
  ['chal-rbio','chal-rphysio','chal-rpharma'].forEach(function (k) { V[k] = 1; });   /* challenge: practicals that have no card */
  var MT = (S.mt = S.mt || {});            /* per card: [done, left, durs, run] last change */
  var ready = false, busy = false, pushT = null, lastSig = null, prev = null;

  function n(x) { return (typeof x === 'number' && isFinite(x)) ? x : null; }
  function t4(k) { var a = MT[k]; if (!a || a.length !== 4) { a = [0, 0, 0, 0]; MT[k] = a; } return a; }

  function cell(k, i) {                    /* this device's value for one field */
    var r;
    if (i === 0) return S.done[k] ? 1 : 0;
    if (i === 1) { r = n(S.left[k]); return r === null ? null : Math.round(r); }
    if (i === 2) return n(S.durs[k]);
    r = run[k]; return (r && isFinite(r.end)) ? r.end : null;
  }
  function setCell(k, i, v) {
    if (i === 0) { if (v) S.done[k] = true; else delete S.done[k]; return; }
    if (i === 1) { if (v === null) delete S.left[k]; else S.left[k] = v; return; }
    if (i === 2) { if (v === null) delete S.durs[k]; else S.durs[k] = v; return; }
    if (v === null) delete run[k]; else run[k] = { end: v };
  }
  function vals() {
    var o = {}, k, i, a;
    for (k in V) { a = []; for (i = 0; i < 4; i++) a.push(cell(k, i)); o[k] = a; }
    return o;
  }
  function sig() { return JSON.stringify(vals()); }
  function has(k) { return !!(S.done[k] || n(S.left[k]) !== null || n(S.durs[k]) !== null || run[k]); }
  function card(k) { var f = null; DAYS.forEach(function (d) { d.cards.forEach(function (x) { if (x.id === k) f = x; }); }); return f; }
  function total(k) { try { var c = card(k); return c ? eff(c) * 60 : null; } catch (e) { return null; } }

  /* real progress: ticked, edited, running, or a timer that actually moved */
  function progress(k) {
    if (S.done[k]) return true;
    if (n(S.durs[k]) !== null) return true;
    if (run[k] && isFinite(run[k].end)) return true;
    var l = n(S.left[k]), t = total(k);
    return (l !== null && t) ? l < t * 0.99 : false;
  }

  function badge(txt, off) {
    var b = document.getElementById('sch-sync-badge');
    if (!b) {
      b = document.createElement('div');
      b.id = 'sch-sync-badge';
      b.style.cssText = 'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:99;color:#f6efdc;font:600 12px system-ui,Tahoma,sans-serif;padding:8px 14px;border-radius:99px;box-shadow:0 4px 14px rgba(0,0,0,.18);opacity:.95;cursor:pointer;direction:rtl';
      b.onclick = function () { pull(); };
      document.body.appendChild(b);
    }
    b.textContent = txt;
    b.style.background = off ? '#b45309' : '#14342f';
  }

  /* progress already on this device is marked "known but old": it reaches a
     device that has nothing for that field and never beats a real change. A
     nearly untouched timer is not marked at all. */
  function migrate() {
    var k, a, i, ch = false;
    for (k in V) if (progress(k)) {
      a = t4(k);
      if (!a[0] && !a[1] && !a[2] && !a[3]) { for (i = 0; i < 4; i++) a[i] = 1; ch = true; }
    }
    if (ch) save();
  }

  /* note when each field of each card changed on this device */
  function stamp() {
    var now = vals(), k, i, ch = false, a;
    if (!prev) { prev = now; return false; }
    for (k in now) for (i = 0; i < 4; i++) {
      if (now[k][i] !== prev[k][i]) { a = t4(k); a[i] = Date.now(); ch = true; }
    }
    prev = now;
    if (ch) save();
    return ch;
  }

  function pack() {
    var p = { v: 3, t: Date.now(), done: {}, left: {}, durs: {}, run: {}, mt: {} }, k, v, a;
    for (k in V) {
      if (S.done[k]) p.done[k] = true;
      v = n(S.left[k]); if (v !== null) p.left[k] = Math.max(0, Math.round(v));
      v = n(S.durs[k]); if (v !== null) p.durs[k] = v;
      v = run[k]; if (v && isFinite(v.end)) p.run[k] = { end: v.end };
      a = t4(k);
      if (a[0] || a[1] || a[2] || a[3]) p.mt[k] = [a[0], a[1], a[2], a[3]];
    }
    return p;
  }

  function merge(r) {
    if (!r || r.v !== 3 || !r.mt) return false;
    var ch = false, k, i, rt, lt, rv, a;
    for (k in r.mt) {
      if (!V[k] || !r.mt[k]) continue;
      a = t4(k);
      for (i = 0; i < 4; i++) {
        rt = n(r.mt[k][i]) || 0;
        lt = n(a[i]) || 0;
        if (rt <= 0 || rt <= lt) continue;
        if (i === 0) rv = (r.done && r.done[k]) ? 1 : 0;
        else if (i === 1) rv = (r.left && n(r.left[k]) !== null) ? Math.round(r.left[k]) : null;
        else if (i === 2) rv = (r.durs && n(r.durs[k]) !== null) ? r.durs[k] : null;
        else rv = (r.run && r.run[k] && isFinite(r.run[k].end)) ? r.run[k].end : null;
        if (cell(k, i) !== rv) { setCell(k, i, rv); ch = true; }
        a[i] = rt;
      }
    }
    if (ch) { save(); render(); prev = vals(); }
    return ch;
  }

  function push() {
    clearTimeout(pushT);
    pushT = setTimeout(function () {
      lastSig = sig();
      fetch(URLB, { method: 'POST', body: JSON.stringify(pack()) })
        .then(function (r) { badge(r && r.ok ? 'متزامن على كل أجهزتك' : 'مش متزامن، هيحاول تاني', !(r && r.ok)); })
        .catch(function () { badge('مش متزامن، هيحاول تاني', 1); });
    }, 700);
  }

  function pull() {
    if (busy) return;
    busy = true;
    fetch(URLB + '/json?poll=1&since=all', { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        var states = [], best = null, changed = false, known = {}, k, unshared = false;
        txt.split(NL).forEach(function (l) {
          if (!l.trim()) return;
          try {
            var j = JSON.parse(l);
            if (!j || j.event !== 'message' || !j.message) return;
            var st = JSON.parse(j.message);
            if (!st || typeof st !== 'object') return;
            states.push(st);
            if (st.v === 3 && (!best || (+st.t || 0) > (+best.t || 0))) best = st;
          } catch (e) {}
        });
        states.sort(function (a, b) { return (+a.t || 0) - (+b.t || 0); });
        for (var i = 0; i < states.length; i++) if (merge(states[i])) changed = true;
        ready = true; busy = false;
        badge('متزامن على كل أجهزتك', 0);
        states.forEach(function (st) {
          if (st.v !== 3 || !st.mt) return;
          for (k in st.mt) {
            var a = st.mt[k] || [];
            if ((+a[0] || 0) + (+a[1] || 0) + (+a[2] || 0) + (+a[3] || 0) > 0) known[k] = 1;
          }
        });
        for (k in V) if (has(k) && !known[k]) { unshared = true; break; }
        if (!best || changed || unshared) push(); else lastSig = sig();
      })
      .catch(function () { busy = false; ready = true; badge('مش متزامن، هيحاول تاني', 1); });
  }

  function tick() {
    stamp();
    if (!ready) return;
    var s = sig();
    if (s !== lastSig) { lastSig = s; push(); }
  }

  migrate();
  prev = vals();
  pull();
  setInterval(pull, 20000);
  setInterval(tick, 1500);
})();
