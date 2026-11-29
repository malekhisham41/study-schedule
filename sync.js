/* Malek's Schedule - cross-device sync. Same timer, ticks and durations on every device. */
(function () {
  var TOPIC = (location.hash.match(/topic=([A-Za-z0-9_-]+)/) || [0, 'malek-study-sync-v2-8t3m5r'])[1];
  var URLB = 'https://ntfy.sh/' + TOPIC;
  var lastSig = '', lastLocal = 0, ready = false, pushT = null, busy = false;
  function ids() {
    var s = {};
    DAYS.forEach(function (d) { d.cards.forEach(function (c) { s[c.id] = 1; }); });
    return s;
  }
  function pack() {
    var V = ids(), done = {}, left = {}, durs = {}, runp = {}, k, e;
    for (k in (S.done || {})) if (V[k] && S.done[k]) done[k] = true;
    for (k in (S.left || {})) if (V[k] && typeof S.left[k] === 'number' && isFinite(S.left[k])) left[k] = Math.max(0, S.left[k]);
    for (k in (S.durs || {})) if (V[k] && typeof S.durs[k] === 'number' && isFinite(S.durs[k])) durs[k] = S.durs[k];
    for (k in (S.run || {})) { e = S.run[k]; if (V[k] && e && isFinite(e.end)) runp[k] = { end: e.end }; }
    return { t: lastLocal, done: done, left: left, durs: durs, run: runp };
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
  function push() {
    clearTimeout(pushT);
    pushT = setTimeout(function () {
      fetch(URLB, { method: 'POST', body: JSON.stringify(pack()) })
        .then(function (r) { badge(r && r.ok ? 'متزامن على كل أجهزتك' : 'مش متزامن، هيحاول تاني', !(r && r.ok)); })
        .catch(function () { badge('مش متزامن، هيحاول تاني', 1); });
    }, 700);
  }
  function apply(r) {
    if (!r || typeof r !== 'object') return false;
    var t = +r.t || 0;
    if (!(t > lastLocal)) return false;
    var V = ids(), done = {}, left = {}, durs = {}, k, e;
    for (k in (r.done || {})) if (V[k] && r.done[k]) done[k] = true;
    for (k in (r.left || {})) if (V[k] && typeof r.left[k] === 'number' && isFinite(r.left[k])) left[k] = Math.max(0, r.left[k]);
    for (k in (r.durs || {})) if (V[k] && typeof r.durs[k] === 'number' && isFinite(r.durs[k])) durs[k] = r.durs[k];
    for (k in run) delete run[k];
    for (k in (r.run || {})) { e = r.run[k]; if (V[k] && e && isFinite(e.end)) run[k] = { end: e.end }; }
    S.done = done; S.left = left; S.durs = durs;
    lastLocal = t;
    lastSig = sig();
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (err) {}
    render();
    return true;
  }
  function pull() {
    if (busy) return;
    busy = true;
    fetch(URLB + '/json?poll=1&since=all', { cache: 'no-store' })
      .then(function (r) { return r.text(); })
      .then(function (txt) {
        ready = true;
        var best = null, NL = String.fromCharCode(10);
        txt.split(NL).forEach(function (l) {
          if (!l.trim()) return;
          try {
            var j = JSON.parse(l);
            if (j && j.event === 'message' && j.message) {
              var st = JSON.parse(j.message);
              if (st && typeof st === 'object' && (!best || (+st.t || 0) > (+best.t || 0))) best = st;
            }
          } catch (err) {}
        });
        badge('متزامن على كل أجهزتك', 0);
        if (best) apply(best);
        else if (hasData() && lastSig === '') { lastSig = sig(); lastLocal = Date.now(); push(); }
        busy = false;
      })
      .catch(function () { busy = false; ready = true; badge('مش متزامن، هيحاول تاني', 1); });
  }
  function sig() {
    var p = pack();
    return JSON.stringify({ done: p.done, left: p.left, durs: p.durs, run: p.run });
  }
  function hasData() {
    var p = pack();
    return !!(Object.keys(p.done).length || Object.keys(p.left).length || Object.keys(p.durs).length || Object.keys(p.run).length);
  }
  function watch() {
    if (!ready) return;
    var s = sig();
    if (lastSig === '') { lastSig = s; return; }
    if (s !== lastSig) { lastSig = s; lastLocal = Date.now(); push(); }
  }
  pull();
  setInterval(pull, 20000);
  setInterval(watch, 1500);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pull(); });
})();
