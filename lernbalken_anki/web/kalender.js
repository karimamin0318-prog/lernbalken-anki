/* Kalender rechts neben der Deckliste: Monate untereinander, Mausrad runter = Zukunft, hoch = Vergangenheit.
   Pruefungen (aus dem Semester-Plan) rot, die zwei Wochen davor gelb als Lernphase, heute lila.
   Daten kommen aus window.LB_SEM (wie beim Semester-Plan), Aenderungen dort kommen als Ereignis 'lb-sem'.
   Ein-/ausgeklappt steht in der Sammlung (kalenderZu), damit es auch nach einem Neustart stimmt. */
(function (los) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los); else los();
})(function () {
  'use strict';
  var D = window.LB_SEM;
  if (!D || window.lbKalender) return;
  window.lbKalender = true;

  var LERNTAGE = 14;
  var TAG = 86400000;
  var SVG = {
    kalender: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></g></svg>',
    klapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 5h16v14H4zM14.5 5v14"/></svg>',
    heute: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/></g></svg>'
  };
  var MONATE = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  var box, liste, tip, erster, letzter;   // erster/letzter: gezeichnete Monate als {j, m}
  var marken = {};                        // 'JJJJ-MM-TT' -> {pruef: [...], lern: [...]}
  var kommende = [];                      // alle noch kommenden Termine offener LVs, sortiert
  // Jede LV bekommt eine eigene Farbe (Punkte im Kalender, Liste oben), damit man sieht, welche Pruefung welche ist
  var FARBEN = ['#38bdf8', '#22c55e', '#f97316', '#ec4899', '#14b8a6', '#a78bfa', '#84cc16', '#06b6d4', '#f472b6', '#fb923c'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function tag(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function iso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function tageBis(i) { return Math.round((tag(i) - tag(D.heute)) / TAG); }
  function plusMonat(x, n) { var d = new Date(x.j, x.m + n, 1); return { j: d.getFullYear(), m: d.getMonth() }; }

  // Welche Tage sind Pruefung, welche Lernphase?
  // Alle Termine stehen im Kalender. Angemeldet (fix) faellt auf, die anderen sind nur umrandet.
  // Die Lernphase haengt am angemeldeten Termin, sonst am fruehesten noch kommenden.
  function schluessel(t) { return t.datum + (t.zeit || '99'); }
  function markieren() {
    marken = {}; kommende = [];
    var naechste = null, n = 0;
    function mark(i) { return marken[i] || (marken[i] = { pruef: [], lern: [] }); }
    D.lvs.forEach(function (l) {
      if (!l.termine.length) return;
      var farbe = FARBEN[n++ % FARBEN.length];
      var fix = l.fix && l.termine.filter(function (t) { return t.id === l.fix; })[0];
      l.termine.forEach(function (t) {
        var p = { name: l.name, zeit: t.zeit, notiz: t.notiz, farbe: farbe, erledigt: !!l.status, datum: t.datum,
                  fix: fix === t, andere: !!fix && fix !== t };
        mark(t.datum).pruef.push(p);
        if (!l.status && tageBis(t.datum) >= 0) kommende.push(p);
      });
      if (l.status) return;   // geschafft / nicht geschafft: keine Lernphase, kein Countdown
      var kommend = fix ? (tageBis(fix.datum) >= 0 ? fix : null)
        : l.termine.filter(function (t) { return tageBis(t.datum) >= 0; })
          .sort(function (a, b) { return schluessel(a).localeCompare(schluessel(b)); })[0];
      if (!kommend) return;
      var ende = tag(kommend.datum);
      for (var k = 1; k <= LERNTAGE; k++) {
        mark(iso(new Date(ende.getFullYear(), ende.getMonth(), ende.getDate() - k))).lern.push({ name: l.name, noch: k });
      }
      if (!naechste || schluessel(kommend) < schluessel(naechste)) {
        naechste = { name: l.name, datum: kommend.datum, zeit: kommend.zeit, fix: !!fix };
      }
    });
    kommende.sort(function (a, b) { return schluessel(a).localeCompare(schluessel(b)); });
    return naechste;
  }

  // Aufbau
  //////////////////////////////////////////////////////////////////////////

  function bauen() {
    box = document.createElement('aside');
    box.id = 'lb-kal';
    box.innerHTML =
      '<div class="lb-kal-kopf"></div>' +
      '<div class="lb-kal-woche">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(function (w, i) {
        return '<span' + (i > 4 ? ' class="we"' : '') + '>' + w + '</span>';
      }).join('') + '</div>' +
      '<div class="lb-kal-liste" tabindex="-1"></div>' +
      '<div class="lb-kal-fuss">' +
      '<span class="lb-kal-legende"><i class="p"></i>Registered<i class="m"></i>Open<i class="l"></i>Study</span>' +
      '<button type="button" class="lb-kal-klapp" data-k="klapp" title="Hide calendar">' + SVG.klapp + '</button></div>' +
      '<button type="button" class="lb-kal-streifen" data-k="klapp" title="Show calendar"></button>';
    document.body.appendChild(box);
    document.body.classList.add('lb-kal-an');
    liste = box.querySelector('.lb-kal-liste');
    tip = document.createElement('div');
    tip.className = 'lb-kal-tip';
    document.body.appendChild(tip);

    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-k]');
      if (!b) return;
      if (b.dataset.k === 'klapp') zuklappen(!box.classList.contains('zu'), true);
      else if (b.dataset.k === 'heute') zuHeute(true);
      else if (b.dataset.k === 'tag') zuTag(b.dataset.d);
    });
    liste.addEventListener('scroll', nachladen, { passive: true });
    liste.addEventListener('scroll', kopfMonat, { passive: true });
    liste.addEventListener('mouseover', tipZeigen);
    liste.addEventListener('mouseleave', function () { tip.classList.remove('an'); });
    liste.addEventListener('scroll', function () { tip.classList.remove('an'); }, { passive: true });
    zuklappen(!!D.kalenderZu, false);
  }

  function zuklappen(zu, speichern) {
    box.classList.toggle('zu', zu);
    document.body.classList.toggle('lb-kal-zu', zu);
    tip.classList.remove('an');
    if (!zu && liste.children.length) zuHeute(false);
    if (speichern) {
      D.kalenderZu = zu;
      try { pycmd('lb_sem:' + JSON.stringify({ art: 'kalender', zu: zu })); } catch (e) {}
    }
  }

  function kopfZeichnen(n) {
    var h = '<div class="lb-kal-titel"><small>' + SVG.kalender + 'Calendar</small><b class="lb-kal-monat"></b></div>' +
      '<button type="button" class="lb-kal-heute" data-k="heute" title="Back to today">' + SVG.heute + 'Today</button>';
    var s = SVG.kalender;
    if (n) {
      var t = tageBis(n.datum);
      var zahl = t === 0 ? 'Today' : t === 1 ? 'Tomorrow' : t;
      h += '<div class="lb-kal-count' + (t <= LERNTAGE ? ' lernen' : '') + (t <= 3 ? ' bald' : '') + '">' +
        '<span class="lb-kal-count-zahl">' + zahl + (t > 1 ? '<small>days</small>' : '') + '</span>' +
        '<span class="lb-kal-count-was"><small>until next exam</small><b>' + esc(n.name) + '</b>' +
        '<span>' + tag(n.datum).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) +
        (n.zeit ? ' · ' + esc(n.zeit) : '') + (n.fix ? '' : ' · not fixed') + '</span></span></div>';
      h += kommendeHtml();
      s += '<span class="lb-kal-streifen-zahl' + (t <= LERNTAGE ? ' lernen' : '') + '">' + t + '<small>d</small></span>';
    } else {
      h += '<p class="lb-kal-leer">No upcoming exams. Add dates to a course on the left.</p>';
    }
    box.querySelector('.lb-kal-kopf').innerHTML = h;
    box.querySelector('.lb-kal-streifen').innerHTML = s;
  }

  // Die naechsten Termine untereinander: was kommt zuerst?
  function kommendeHtml() {
    var zeigen = kommende.slice(0, 4), rest = kommende.length - zeigen.length;
    return '<ul class="lb-kal-kommend">' + zeigen.map(function (p) {
      var t = tageBis(p.datum);
      return '<li><button type="button" data-k="tag" data-d="' + p.datum + '" class="' + (p.fix ? 'fix' : p.andere ? 'andere' : '') + '">' +
        '<i style="background:' + p.farbe + '"></i><span class="n">' + esc(p.name) + '</span>' +
        '<span class="d">' + tag(p.datum).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</span>' +
        '<span class="t">' + (t === 0 ? 'today' : t + 'd') + '</span></button></li>';
    }).join('') + (rest > 0 ? '<li class="mehr">+' + rest + ' more</li>' : '') + '</ul>';
  }

  // Monate
  //////////////////////////////////////////////////////////////////////////

  function monatHtml(x) {
    var start = new Date(x.j, x.m, 1), tage = new Date(x.j, x.m + 1, 0).getDate();
    var leer = (start.getDay() + 6) % 7;   // Woche beginnt Montag
    var h = '<section class="lb-kal-m" data-m="' + x.j + '-' + x.m + '"><h4>' + MONATE[x.m] +
      (x.j !== tag(D.heute).getFullYear() ? ' <span>' + x.j + '</span>' : '') + '</h4><div class="lb-kal-tage">';
    for (var i = 0; i < leer; i++) h += '<span class="leer"></span>';
    for (var d = 1; d <= tage; d++) {
      var i_ = iso(new Date(x.j, x.m, d)), mk = marken[i_], k = [];
      var wt = (leer + d - 1) % 7;
      if (wt > 4) k.push('we');
      if (i_ < D.heute) k.push('vorbei');
      if (mk && mk.lern.length) {
        k.push('lern');
        // Lernphase als durchgehendes Band: Anfang und Ende rund, Zeilenwechsel auch
        var vor = marken[iso(new Date(x.j, x.m, d - 1))], nach = marken[iso(new Date(x.j, x.m, d + 1))];
        if (!(vor && vor.lern.length) || wt === 0 || d === 1) k.push('lern-a');
        if (!(nach && (nach.lern.length || nach.pruef.length)) || wt === 6 || d === tage) k.push('lern-e');
      }
      var punkte = '';
      if (mk && mk.pruef.length) {
        var offen = mk.pruef.filter(function (p) { return !p.erledigt; });
        k.push(!offen.length ? 'pruef erledigt' : offen.some(function (p) { return p.fix; }) ? 'pruef'
          : offen.some(function (p) { return !p.andere; }) ? 'pruef moeglich' : 'pruef andere');
        var farben = [];
        mk.pruef.forEach(function (p) { if (farben.indexOf(p.farbe) < 0) farben.push(p.farbe); });
        punkte = '<em>' + farben.slice(0, 3).map(function (f) { return '<i style="background:' + f + '"></i>'; }).join('') + '</em>';
      }
      if (i_ === D.heute) k.push('heute');
      h += '<span class="' + k.join(' ') + '" data-d="' + i_ + '"><b>' + d + '</b>' + punkte + '</span>';
    }
    return h + '</div></section>';
  }

  function alleZeichnen() {
    var h = '', x = erster;
    while (true) {
      h += monatHtml(x);
      if (x.j === letzter.j && x.m === letzter.m) break;
      x = plusMonat(x, 1);
    }
    liste.innerHTML = h;
  }

  // Nahe am Rand weitere Monate dazu; oben so, dass nichts springt
  function nachladen() {
    if (liste.scrollTop < 300) {
      var alt = liste.scrollHeight, h = '';
      for (var i = 6; i >= 1; i--) h += monatHtml(plusMonat(erster, -i));
      erster = plusMonat(erster, -6);
      liste.insertAdjacentHTML('afterbegin', h);
      liste.scrollTop += liste.scrollHeight - alt;
    }
    if (liste.scrollHeight - liste.scrollTop - liste.clientHeight < 300) {
      var h2 = '';
      for (var k = 1; k <= 6; k++) h2 += monatHtml(plusMonat(letzter, k));
      letzter = plusMonat(letzter, 6);
      liste.insertAdjacentHTML('beforeend', h2);
    }
  }

  // Oben steht der Monat, der gerade ganz oben zu sehen ist
  function kopfMonat() {
    var feld = box.querySelector('.lb-kal-monat');
    if (!feld) return;
    var oben = liste.getBoundingClientRect().top + 24, ms = liste.children, m = ms[0];
    for (var i = 0; i < ms.length; i++) {
      if (ms[i].getBoundingClientRect().top > oben) break;
      m = ms[i];
    }
    if (!m) return;
    var p = m.dataset.m.split('-');
    feld.textContent = MONATE[+p[1]] + ' ' + p[0];
  }

  function zuHeute(weich) {
    var h = tag(D.heute);
    var m = liste.querySelector('[data-m="' + h.getFullYear() + '-' + h.getMonth() + '"]');
    if (!m) return;
    var ziel = m.offsetTop - liste.offsetTop - 4;
    if (weich && liste.scrollTo) liste.scrollTo({ top: ziel, behavior: 'smooth' }); else liste.scrollTop = ziel;
    var z = liste.querySelector('.heute');
    if (weich && z) { z.classList.remove('blink'); void z.offsetWidth; z.classList.add('blink'); }
    kopfMonat();
  }

  function zuTag(i) {
    var d = tag(i);
    var m = liste.querySelector('[data-m="' + d.getFullYear() + '-' + d.getMonth() + '"]');
    if (!m) {   // weit weg: so lange nachladen, bis der Monat da ist
      for (var n = 0; n < 40 && !m; n++) {
        if (d < new Date(erster.j, erster.m, 1)) { var h = ''; for (var i_ = 6; i_ >= 1; i_--) h += monatHtml(plusMonat(erster, -i_)); erster = plusMonat(erster, -6); liste.insertAdjacentHTML('afterbegin', h); }
        else { var h2 = ''; for (var k = 1; k <= 6; k++) h2 += monatHtml(plusMonat(letzter, k)); letzter = plusMonat(letzter, 6); liste.insertAdjacentHTML('beforeend', h2); }
        m = liste.querySelector('[data-m="' + d.getFullYear() + '-' + d.getMonth() + '"]');
      }
      if (!m) return;
    }
    var z = liste.querySelector('[data-d="' + i + '"]');
    var ziel = (z ? z.offsetTop - liste.clientHeight / 3 : m.offsetTop) - liste.offsetTop;
    if (liste.scrollTo) liste.scrollTo({ top: ziel, behavior: 'smooth' }); else liste.scrollTop = ziel;
    if (z) { z.classList.remove('blink'); void z.offsetWidth; z.classList.add('blink'); }
  }

  // Eigener Tooltip im Stil der Seite
  function tipZeigen(e) {
    var zelle = e.target.closest('[data-d]'), mk = zelle && marken[zelle.dataset.d];
    var istHeute = zelle && zelle.dataset.d === D.heute;
    if (!zelle || (!mk && !istHeute)) { tip.classList.remove('an'); return; }
    var d = tag(zelle.dataset.d), h = '<b>' + d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) +
      (istHeute ? ' · today' : '') + '</b>';
    if (mk) {
      mk.pruef.forEach(function (p) {
        h += '<span class="p' + (p.erledigt || p.andere ? ' x' : '') + '"><i style="background:' + p.farbe + '"></i>' + esc(p.name) +
          (p.zeit ? ' · ' + esc(p.zeit) : '') + (p.notiz ? ' · ' + esc(p.notiz) : '') +
          (p.erledigt ? '' : p.fix ? ' <u>registered</u>' : p.andere ? ' (other date)' : ' (not registered)') + '</span>';
      });
      mk.lern.forEach(function (l) {
        h += '<span class="l"><i></i>Study for ' + esc(l.name) + ' · ' + l.noch + (l.noch === 1 ? ' day' : ' days') + ' left</span>';
      });
    }
    tip.innerHTML = h;
    var r = zelle.getBoundingClientRect();
    tip.classList.add('an');
    var b = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - b / 2, innerWidth - b - 8)) + 'px';
    tip.style.top = (r.top - tip.offsetHeight - 8 < 8 ? r.bottom + 8 : r.top - tip.offsetHeight - 8) + 'px';
  }

  function zeichnen(neuAufbauen) {
    kopfZeichnen(markieren());
    if (neuAufbauen) {
      var h = tag(D.heute);
      erster = plusMonat({ j: h.getFullYear(), m: h.getMonth() }, -6);
      letzter = plusMonat({ j: h.getFullYear(), m: h.getMonth() }, 12);
      alleZeichnen();
      zuHeute(false);
    } else {
      var oben = liste.scrollTop;
      alleZeichnen();
      liste.scrollTop = oben;
      kopfMonat();
    }
  }

  bauen();
  zeichnen(true);
  document.addEventListener('lb-sem', function (e) { D = e.detail; zeichnen(false); });
});
