/* Semester-Plan links neben der Deckliste: LVs des Semesters, Fortschritt, naechste Pruefung.
   Klick auf eine LV oeffnet ihr Fenster: Status, verbundene Decks, Pruefungstermine.
   Daten kommen als window.LB_SEM, Aenderungen gehen als pycmd('lb_sem:{...}') zurueck. */
(function (los) {
  // Die Daten stehen erst im Body (nach der Tabelle), dieses Skript laedt schon im Kopf
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', los); else los();
})(function () {
  'use strict';
  var D = window.LB_SEM;
  if (!D || window.lbSemester) return;
  window.lbSemester = true;

  var SVG = {
    haken: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    kreuz: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" d="M7 7l10 10M17 7L7 17"/></svg>',
    links: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M14.5 6l-6 6 6 6"/></svg>',
    rechts: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M9.5 6l6 6-6 6"/></svg>',
    klapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 5h16v14H4zM9.5 5v14"/></svg>',
    kalender: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></g></svg>',
    deck: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="3.5" y="7" width="14" height="13" rx="2.5"/><path d="M7 4h11.5A2.5 2.5 0 0 1 21 6.5V16"/></g></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 5v14M5 12h14"/></svg>',
    import: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/></g></svg>',
    kopie: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5A2 2 0 0 0 13.5 4H6.5A2.5 2.5 0 0 0 4 6.5v7a2 2 0 0 0 1.5 2"/></g></svg>',
    stern: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3.2l2.7 5.5 6 .9-4.35 4.25 1 6L12 17l-5.4 2.85 1-6L3.3 9.6l6-.9z"/></svg>'
  };

  var sicht = gemerkt('lbSemSicht', D.jetzt);
  var aside, modal;

  function gemerkt(k, standard) {
    try {
      var v = JSON.parse(localStorage.getItem(k) || 'null');
      if (v && Date.now() - v.t < 15 * 60 * 1000) return v.w;   // nur kurz merken (Neuzeichnen), nicht ueber Tage
    } catch (e) {}
    return standard;
  }
  function merken(k, w) {
    try { if (w == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify({ t: Date.now(), w: w })); } catch (e) {}
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function senden(a, cb) {
    pycmd('lb_sem:' + JSON.stringify(a), function (neu) {
      if (!neu) return;       // Python zeichnet die ganze Liste neu
      D = neu;
      document.dispatchEvent(new CustomEvent('lb-sem', { detail: D }));   // Kalender rechts zeichnet mit
      zeichnen();
      if (modal) modalZeichnen();
      if (cb) cb(neu);
      if (D.feier) feiern(D.feier);
      if (D.fragen) fragen(D.fragen);
    });
  }

  // Datum
  function tag(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function tageBis(iso) { return Math.round((tag(iso) - tag(D.heute)) / 86400000); }
  function datumText(iso, lang) {
    return tag(iso).toLocaleDateString('en-GB', lang
      ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
      : { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function inTagen(n) {
    if (n < 0) return n === -1 ? 'yesterday' : -n + ' days ago';
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    return 'in ' + n + ' days';
  }
  function semName(k) {
    for (var i = 0; i < D.sems.length; i++) if (D.sems[i].key === k) return D.sems[i].name;
    return k;
  }
  function semIndex(k) {
    for (var i = 0; i < D.sems.length; i++) if (D.sems[i].key === k) return i;
    return -1;
  }
  function lv(id) {
    for (var i = 0; i < D.lvs.length; i++) if (D.lvs[i].id === id) return D.lvs[i];
    return null;
  }
  function fixTermin(l) {
    if (!l.fix) return null;
    for (var i = 0; i < l.termine.length; i++) if (l.termine[i].id === l.fix) return l.termine[i];
    return null;
  }
  function sortiert(t) {
    return t.slice().sort(function (a, b) { return (a.datum + (a.zeit || '99')).localeCompare(b.datum + (b.zeit || '99')); });
  }

  // Seitenleiste
  //////////////////////////////////////////////////////////////////////////

  function bauen() {
    aside = document.createElement('aside');
    aside.id = 'lb-sem';
    document.body.appendChild(aside);
    document.body.classList.add('lb-sem-an');
    if (gemerktZu()) zuklappen(true);
    aside.addEventListener('click', function (e) {
      if (nachZug) { nachZug = false; e.stopPropagation(); return; }   // Loslassen nach dem Ziehen ist kein Klick
      klick(e);
    });
    ziehenAn();
    aside.addEventListener('submit', function (e) {
      e.preventDefault();
      var feld = aside.querySelector('.lb-sem-neu input');
      var name = feld.value.trim();
      if (!name) return;
      feld.value = '';
      senden({ art: 'lv_neu', sem: sicht, name: name }, function (neu) {
        var f = aside.querySelector('.lb-sem-neu input');
        if (f) f.focus();
        var li = neu.neu && aside.querySelector('[data-lv="' + neu.neu + '"]');
        if (li) li.classList.add('lb-sem-frisch');
      });
    });
  }
  // LVs per Ziehen umsortieren: die anderen rutschen weich zur Seite, beim Loslassen wird gespeichert
  var zug = null, nachZug = false;
  function lvIds() {
    return [].slice.call(aside.querySelectorAll('.lb-sem-lv')).map(function (b) { return b.dataset.lv; });
  }
  function ziehenAn() {
    aside.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('.lb-sem-lv');
      if (!b || e.button !== 0) return;
      zug = { li: b.parentNode, y0: e.clientY, an: false };
    });
    document.addEventListener('pointermove', function (e) {
      if (!zug) return;
      if (!zug.an) {
        if (Math.abs(e.clientY - zug.y0) < 5) return;
        zug.an = true;
        zug.vorher = lvIds().join();
        zug.li.classList.add('lb-sem-zieht');
        aside.classList.add('lb-sem-ordnen');
      }
      e.preventDefault();
      var ul = zug.li.parentNode, andere = [].slice.call(ul.children).filter(function (li) { return li !== zug.li; });
      var vor = null;
      for (var i = 0; i < andere.length; i++) {
        var r = andere[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { vor = andere[i]; break; }
      }
      if (zug.li.nextSibling === vor || (vor === null && ul.lastChild === zug.li)) return;
      var alt = andere.map(function (li) { return li.getBoundingClientRect().top; });
      ul.insertBefore(zug.li, vor);
      andere.forEach(function (li, k) {   // FLIP: von der alten Stelle zur neuen gleiten
        var d = alt[k] - li.getBoundingClientRect().top;
        if (!d) return;
        li.style.transition = 'none'; li.style.transform = 'translateY(' + d + 'px)';
        void li.offsetWidth;
        li.style.transition = 'transform .18s ease'; li.style.transform = '';
      });
    });
    var loslassen = function () {
      if (!zug) return;
      var z = zug;
      zug = null;
      if (!z.an) return;
      nachZug = true;
      setTimeout(function () { nachZug = false; }, 0);
      z.li.classList.remove('lb-sem-zieht');
      aside.classList.remove('lb-sem-ordnen');
      var reihe = lvIds();
      if (reihe.join() !== z.vorher) senden({ art: 'ordnen', sem: sicht, reihe: reihe });
    };
    document.addEventListener('pointerup', loslassen);
    document.addEventListener('pointercancel', loslassen);
  }

  function gemerktZu() {
    try { return localStorage.getItem('lbSemZu') === '1'; } catch (e) { return false; }
  }
  function zuklappen(zu) {
    aside.classList.toggle('zu', zu);
    document.body.classList.toggle('lb-sem-zu', zu);
    try { localStorage.setItem('lbSemZu', zu ? '1' : '0'); } catch (e) {}
  }

  function zeichnen() {
    if (semIndex(sicht) < 0) sicht = D.jetzt;
    var eigene = D.lvs.filter(function (l) { return l.sem === sicht; });
    var ok = eigene.filter(function (l) { return l.status === 'ok'; }).length;
    var zaehlen = eigene.filter(function (l) { return !(l.status === 'nein' && l.weiter); }).length;
    var i = semIndex(sicht);
    var h = '';

    h += '<div class="lb-sem-kopf">' +
      '<button type="button" class="lb-sem-rund" data-a="zurueck" title="Previous semester"' + (i <= 0 ? ' disabled' : '') + '>' + SVG.links + '</button>' +
      '<div class="lb-sem-titel"><small>' + (sicht === D.jetzt ? 'Current semester' : sicht < D.jetzt ? 'Past semester' : 'Upcoming') + '</small>' +
      '<b>' + esc(semName(sicht)) + '</b></div>' +
      '<button type="button" class="lb-sem-rund" data-a="vor" title="Next semester"' + (i >= D.sems.length - 1 ? ' disabled' : '') + '>' + SVG.rechts + '</button>' +
      '</div>';

    var n = D.naechste;
    if (n) {
      var zahl = n.tage === 0 ? 'Today' : n.tage === 1 ? 'Tomorrow' : n.tage;
      h += '<button type="button" class="lb-sem-count' + (n.tage <= 7 ? ' bald' : '') + '" data-lv="' + esc(n.lv) + '" data-a="lv">' +
        '<span class="lb-sem-count-label">' + SVG.kalender + 'Next exam</span>' +
        '<span class="lb-sem-count-zahl">' + zahl + (n.tage > 1 ? '<small>days</small>' : '') + '</span>' +
        '<span class="lb-sem-count-was"><b>' + esc(n.name) + '</b><span>' + datumText(n.datum) + (n.zeit ? ' · ' + esc(n.zeit) : '') + '</span></span>' +
        '</button>';
    }

    if (zaehlen) {
      var pct = Math.round(ok / zaehlen * 100);
      h += '<div class="lb-sem-stand' + (ok === zaehlen ? ' alles' : '') + '">' +
        '<div class="lb-sem-stand-text"><span><b>' + ok + '</b> of ' + zaehlen + ' passed</span><span>' + pct + '%</span></div>' +
        '<div class="lb-sem-spur"><div style="width:' + pct + '%"></div></div></div>';
    }

    h += '<ul class="lb-sem-lvs">';
    eigene.forEach(function (l) {
      var info = '', klasse = l.status || 'offen';
      if (l.status === 'ok') info = 'Passed';
      else if (l.status === 'nein') info = l.weiter ? '→ ' + esc(semName(l.weiter)) : 'Failed';
      else {
        var t = fixTermin(l);
        if (t) {
          var tg = tageBis(t.datum);
          info = '<span class="lb-sem-tage' + (tg >= 0 && tg <= 7 ? ' bald' : '') + '">' + (tg < 0 ? datumText(t.datum) : tg === 0 ? 'today' : tg === 1 ? 'tomorrow' : tg + ' d') + '</span>';
        } else if (l.termine.length) info = l.termine.length + (l.termine.length === 1 ? ' date' : ' dates');
      }
      var punkt = l.status === 'ok' ? SVG.haken : l.status === 'nein' ? SVG.kreuz : '';
      h += '<li><button type="button" class="lb-sem-lv ' + klasse + '" data-a="lv" data-lv="' + esc(l.id) + '">' +
        '<span class="lb-sem-punkt">' + punkt + '</span>' +
        '<span class="lb-sem-name">' + esc(l.name) + '</span>' +
        '<span class="lb-sem-info">' + info + '</span></button></li>';
    });
    h += '</ul>';
    if (!eigene.length) {
      h += '<p class="lb-sem-leer">' + (sicht === D.jetzt
        ? 'Add the courses you take this semester. Then link each one to its deck and add exam dates.'
        : 'No courses in ' + esc(semName(sicht)) + ' yet.') + '</p>';
    }
    h += '<form class="lb-sem-neu"><span class="lb-sem-plus">' + SVG.plus + '</span><input type="text" maxlength="120" placeholder="Add course" aria-label="Add course"></form>';
    h += '<button type="button" class="lb-sem-import" data-a="import">' + SVG.import + 'Import exam dates</button>';
    h += '<button type="button" class="lb-sem-klapp" data-a="klapp" title="Hide semester panel">' + SVG.klapp + '</button>';

    // Zugeklappt: nur ein schmaler Streifen mit dem Countdown
    h += '<button type="button" class="lb-sem-streifen" data-a="klapp" title="Show semester panel">' + SVG.klapp +
      (n ? '<span class="lb-sem-streifen-zahl">' + n.tage + '<small>d</small></span>' : '') + '</button>';
    aside.innerHTML = h;
  }

  function klick(e) {
    var b = e.target.closest('[data-a]');
    if (!b) return;
    var a = b.dataset.a;
    if (a === 'zurueck' || a === 'vor') {
      var i = semIndex(sicht) + (a === 'vor' ? 1 : -1);
      if (i < 0 || i >= D.sems.length) return;
      sicht = D.sems[i].key;
      merken('lbSemSicht', sicht === D.jetzt ? null : sicht);
      zeichnen();
    } else if (a === 'klapp') {
      zuklappen(!aside.classList.contains('zu'));
    } else if (a === 'lv') {
      oeffnen(b.dataset.lv);
    } else if (a === 'import') {
      importOeffnen();
    }
  }

  // Fenster einer LV
  //////////////////////////////////////////////////////////////////////////

  var offen = null, sicherWeg = false, waehlen = null;

  function oeffnen(id) {
    if (!lv(id)) return;
    offen = id; sicherWeg = false; waehlen = null;
    merken('lbSemOffen', id);
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'lb-semm';
      document.body.appendChild(modal);
      modal.addEventListener('mousedown', function (e) { if (e.target === modal) schliessen(); });
      modal.addEventListener('click', modalKlick);
      modal.addEventListener('change', modalAenderung);
      modal.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.stopPropagation(); schliessen(); }
        if (e.key === 'Enter' && e.target.closest('.lb-semm-termin-neu')) { e.preventDefault(); terminDazu(); }
        if (e.key === 'Enter' && e.target.classList.contains('lb-semm-name')) { e.preventDefault(); e.target.blur(); }
      });
      modal.addEventListener('focusout', function (e) {
        if (e.target.classList && e.target.classList.contains('lb-semm-name')) {
          var l = lv(offen), name = e.target.value.trim();
          if (l && name && name !== l.name) senden({ art: 'lv_name', lv: offen, name: name });
          else if (l) e.target.value = l.name;
        }
      });
    }
    modalZeichnen();
    modal.classList.add('offen');
    var k = modal.querySelector('.lb-semm-karte');
    if (k) k.focus();
  }

  function schliessen() {
    if (!modal) return;
    modal.classList.remove('offen');
    offen = null;
    merken('lbSemOffen', null);
  }

  function modalZeichnen() {
    var l = lv(offen);
    if (!l) { schliessen(); return; }
    var h = '<div class="lb-semm-karte ' + (l.status || 'offen') + '" role="dialog" aria-modal="true" tabindex="-1">';

    // Kopf
    h += '<div class="lb-semm-kopf">' +
      '<span class="lb-semm-punkt">' + (l.status === 'ok' ? SVG.haken : l.status === 'nein' ? SVG.kreuz : SVG.stern) + '</span>' +
      '<div class="lb-semm-kopftext"><input class="lb-semm-name" value="' + esc(l.name) + '" maxlength="120" aria-label="Course name" spellcheck="false">' +
      '<small>' + esc(semName(l.sem)) + (l.weiter ? ' · retake in ' + esc(semName(l.weiter)) : '') + '</small></div>' +
      '<button type="button" class="lb-semm-zu" data-m="zu" title="Close (Esc)" aria-label="Close">×</button></div>';

    h += '<div class="lb-semm-inhalt">';

    // Status
    h += '<div class="lb-semm-status" role="group" aria-label="Status">' +
      '<button type="button" data-m="status" data-s="" class="' + (!l.status ? 'an' : '') + '">In progress</button>' +
      '<button type="button" data-m="status" data-s="ok" class="ok' + (l.status === 'ok' ? ' an' : '') + '">' + SVG.haken + 'Passed</button>' +
      '<button type="button" data-m="status" data-s="nein" class="nein' + (l.status === 'nein' ? ' an' : '') + '">' + SVG.kreuz + 'Failed</button>' +
      '</div>';
    if (l.status === 'nein' && !l.weiter) {
      h += '<button type="button" class="lb-semm-hinweis" data-m="fragen">Add it to a later semester →</button>';
    }

    // Termine
    h += '<section><h3>' + SVG.kalender + 'Exam dates</h3>';
    var fix = fixTermin(l);
    var liste = sortiert(l.termine);
    if (fix) {
      var tg = tageBis(fix.datum);
      h += '<div class="lb-semm-fix"><div class="lb-semm-fix-text">' +
        '<small>' + SVG.haken + 'Registered</small><b>' + datumText(fix.datum, true) + '</b>' +
        '<span>' + [fix.zeit, fix.notiz].filter(Boolean).map(esc).join(' · ') + '</span></div>' +
        '<div class="lb-semm-fix-tage' + (tg >= 0 && tg <= 7 ? ' bald' : '') + '">' + (tg >= 2 ? '<b>' + tg + '</b>days' : '<b>' + inTagen(tg) + '</b>') + '</div>' +
        '<button type="button" class="lb-semm-leise" data-m="unfix" title="Not registered any more">Unregister</button></div>';
      var andere = liste.filter(function (t) { return t.id !== fix.id; });
      if (andere.length) h += '<p class="lb-semm-andere">Other dates</p>' + termineHtml(andere, false);
    } else if (liste.length) {
      if (liste.length > 1) h += '<p class="lb-semm-tipp">Not registered yet? Keep them all here and mark the one you register for.</p>';
      h += termineHtml(liste, true);
    } else {
      h += '<p class="lb-semm-tipp">No dates yet. Add them as soon as they are announced, or use “Import exam dates”.</p>';
    }
    h += '<div class="lb-semm-termin-neu">' +
      '<input type="date" class="lb-semm-datum" aria-label="Date">' +
      '<input type="time" class="lb-semm-zeit" aria-label="Time (optional)">' +
      '<input type="text" class="lb-semm-notiz" maxlength="80" placeholder="Note (room, 1st date …)" aria-label="Note">' +
      '<button type="button" class="lb-semm-haupt" data-m="termin">' + SVG.plus + 'Add</button></div>';
    h += '</section>';

    // Decks
    h += '<section><h3>' + SVG.deck + 'Decks</h3><div class="lb-semm-decks">';
    l.decks.forEach(function (did) {
      var st = D.deckstatus[String(did)];
      h += '<span class="lb-semm-deck' + (st ? ' ' + st : '') + '">' + (st === 'ok' ? SVG.haken : st === 'nein' ? SVG.kreuz : SVG.deck) +
        '<span>' + esc(D.decknamen[String(did)] || 'Deleted deck') + '</span>' +
        '<button type="button" data-m="deckweg" data-did="' + did + '" title="Unlink" aria-label="Unlink">×</button></span>';
    });
    var frei = D.sichtbar.filter(function (did) { return l.decks.indexOf(did) < 0; });
    if (frei.length) {
      h += '<select class="lb-semm-deckwahl" aria-label="Link a deck"><option value="">+ Link a deck</option>' +
        frei.map(function (did) { return '<option value="' + did + '">' + esc(D.decknamen[String(did)]) + '</option>'; }).join('') +
        '</select>';
    }
    h += '</div>';
    if (!l.decks.length) h += '<p class="lb-semm-tipp">Linked decks move along: right-click a deck → Passed, and this course turns green.</p>';
    h += '</section>';

    // Fuss
    h += '<div class="lb-semm-fuss"><button type="button" class="lb-semm-weg' + (sicherWeg ? ' sicher' : '') + '" data-m="weg">' +
      (sicherWeg ? 'Really delete?' : 'Delete course') + '</button></div>';

    h += '</div></div>';
    modal.innerHTML = h;
  }

  function termineHtml(liste, wahl) {
    return '<ul class="lb-semm-termine">' + liste.map(function (t) {
      var tg = tageBis(t.datum), vorbei = tg < 0;
      var knopf = wahl
        ? (waehlen === t.id
          ? '<button type="button" class="lb-semm-bestaetigen" data-m="fix" data-t="' + esc(t.id) + '">' + SVG.haken + 'Confirm</button>'
          : '<button type="button" class="lb-semm-leise" data-m="waehlen" data-t="' + esc(t.id) + '">Registered</button>')
        : '<button type="button" class="lb-semm-leise" data-m="fix" data-t="' + esc(t.id) + '" title="Registered for this date instead">Switch to this</button>';
      return '<li class="' + (vorbei ? 'vorbei' : '') + (waehlen === t.id ? ' gewaehlt' : '') + '">' +
        '<span class="lb-semm-tdatum"><b>' + datumText(t.datum) + '</b><small>' + [t.zeit, t.notiz].filter(Boolean).map(esc).join(' · ') + '</small></span>' +
        '<span class="lb-semm-tin">' + inTagen(tg) + '</span>' + knopf +
        '<button type="button" class="lb-semm-x" data-m="terminweg" data-t="' + esc(t.id) + '" title="Delete date" aria-label="Delete date">×</button></li>';
    }).join('') + '</ul>';
  }

  function terminDazu() {
    var datum = modal.querySelector('.lb-semm-datum').value;
    if (!datum) { modal.querySelector('.lb-semm-datum').focus(); return; }
    senden({ art: 'termin_neu', lv: offen, datum: datum, zeit: modal.querySelector('.lb-semm-zeit').value, notiz: modal.querySelector('.lb-semm-notiz').value });
  }

  function modalKlick(e) {
    var b = e.target.closest('[data-m]');
    if (!b) return;
    var m = b.dataset.m, l = lv(offen);
    if (m !== 'weg') sicherWeg = false;
    if (m === 'zu') schliessen();
    else if (m === 'status') {
      var s = b.dataset.s || null;
      if (s === (l.status || null)) return;
      if (s === 'ok') schliessen();   // Konfetti soll man sehen
      senden({ art: 'status', lv: offen, status: s });
    }
    else if (m === 'fragen') fragen(offen);
    else if (m === 'termin') terminDazu();
    else if (m === 'waehlen') { waehlen = b.dataset.t; modalZeichnen(); }
    else if (m === 'fix') { waehlen = null; senden({ art: 'termin_fix', lv: offen, termin: b.dataset.t }); }
    else if (m === 'unfix') senden({ art: 'termin_fix', lv: offen, termin: null });
    else if (m === 'terminweg') senden({ art: 'termin_weg', lv: offen, termin: b.dataset.t });
    else if (m === 'deckweg') {
      senden({ art: 'decks', lv: offen, decks: l.decks.filter(function (d) { return String(d) !== b.dataset.did; }) });
    }
    else if (m === 'weg') {
      if (!sicherWeg) { sicherWeg = true; modalZeichnen(); return; }
      var id = offen;
      schliessen();
      senden({ art: 'lv_weg', lv: id });
    }
  }

  function modalAenderung(e) {
    if (!e.target.classList.contains('lb-semm-deckwahl') || !e.target.value) return;
    var l = lv(offen);
    senden({ art: 'decks', lv: offen, decks: l.decks.concat([+e.target.value]) });
  }

  // Pruefungstermine importieren (Antwort einer KI auf Screenshots aus UNIGRAZonline)
  //////////////////////////////////////////////////////////////////////////

  var imp = null, impPlan = null, impUhr = null;

  function importOeffnen() {
    if (!imp) {
      imp = document.createElement('div');
      imp.className = 'lb-semm lb-semi';
      document.body.appendChild(imp);
      imp.addEventListener('mousedown', function (e) { if (e.target === imp) importZu(); });
      imp.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.stopPropagation(); importZu(); } });
      imp.addEventListener('input', function (e) {
        if (!e.target.classList.contains('lb-semi-text')) return;
        clearTimeout(impUhr);
        impUhr = setTimeout(vorschau, 250);
      });
      imp.addEventListener('change', function (e) { if (e.target.type === 'file') dateiLesen(e.target.files[0]); });
      imp.addEventListener('dragover', function (e) { e.preventDefault(); imp.classList.add('drop'); });
      imp.addEventListener('dragleave', function (e) { if (e.target === imp) imp.classList.remove('drop'); });
      imp.addEventListener('drop', function (e) {
        e.preventDefault(); imp.classList.remove('drop');
        if (e.dataTransfer.files[0]) dateiLesen(e.dataTransfer.files[0]);
      });
      imp.addEventListener('click', function (e) {
        var b = e.target.closest('[data-i]');
        if (!b) return;
        var i = b.dataset.i;
        if (i === 'zu') importZu();
        else if (i === 'kopieren') {
          pycmd('lb_sem:' + JSON.stringify({ art: 'ki_text' }), function () {
            b.classList.add('ok'); b.innerHTML = SVG.haken + 'Copied';
            setTimeout(function () { b.classList.remove('ok'); b.innerHTML = SVG.kopie + 'Copy AI prompt'; }, 2200);
          });
        }
        else if (i === 'datei') imp.querySelector('input[type=file]').click();
        else if (i === 'los' && impPlan && impPlan.length) {
          var text = imp.querySelector('.lb-semi-text').value;
          importZu();
          senden({ art: 'import', text: text, sem: sicht });
        }
      });
    }
    impPlan = null;
    imp.innerHTML = '<div class="lb-semm-karte" role="dialog" aria-modal="true" tabindex="-1">' +
      '<div class="lb-semm-kopf"><span class="lb-semm-punkt">' + SVG.import + '</span>' +
      '<div class="lb-semm-kopftext"><b class="lb-semi-titel">Import exam dates</b><small>into ' + esc(semName(sicht)) + '</small></div>' +
      '<button type="button" class="lb-semm-zu" data-i="zu" title="Close (Esc)" aria-label="Close">×</button></div>' +
      '<div class="lb-semm-inhalt">' +
      '<ol class="lb-semi-schritte">' +
      '<li><span>Copy the prompt and paste it into Claude, Gemini or ChatGPT, together with screenshots of the exam dates from UNIGRAZonline.</span>' +
      '<button type="button" class="lb-semm-leise lb-semi-kopie" data-i="kopieren">' + SVG.kopie + 'Copy AI prompt</button></li>' +
      '<li><span>Paste the answer below, or open the file it gave you.</span></li></ol>' +
      '<textarea class="lb-semi-text" spellcheck="false" placeholder="Paste the answer here (or drop a file)"></textarea>' +
      '<div class="lb-semi-zeile"><button type="button" class="lb-semm-leise" data-i="datei">Open file…</button>' +
      '<input type="file" accept=".json,.txt,application/json,text/plain" hidden></div>' +
      '<div class="lb-semi-vorschau"></div>' +
      '<div class="lb-semm-fuss"><button type="button" class="lb-semm-haupt" data-i="los" disabled>' + SVG.import + 'Import</button></div>' +
      '</div></div>';
    imp.classList.add('offen');
    imp.querySelector('.lb-semi-text').focus();
  }

  function importZu() { if (imp) imp.classList.remove('offen'); clearTimeout(impUhr); }

  function dateiLesen(f) {
    if (!f) return;
    var r = new FileReader();
    r.onload = function () { imp.querySelector('.lb-semi-text').value = r.result; vorschau(); };
    r.readAsText(f);
  }

  function vorschau() {
    var text = imp.querySelector('.lb-semi-text').value, feld = imp.querySelector('.lb-semi-vorschau');
    var los = imp.querySelector('[data-i=los]');
    impPlan = null; los.disabled = true;
    if (!text.trim()) { feld.innerHTML = ''; return; }
    pycmd('lb_sem:' + JSON.stringify({ art: 'import', vorschau: true, text: text, sem: sicht }), function (r) {
      if (!r || imp.querySelector('.lb-semi-text').value !== text) return;
      if (r.fehler) { feld.innerHTML = '<p class="lb-semi-fehler">That doesn’t look like the AI’s answer. Paste the whole code block.</p>'; return; }
      impPlan = r.vorschau;
      if (!impPlan.length) { feld.innerHTML = '<p class="lb-semm-tipp">Nothing new: all these dates are already there.</p>'; return; }
      los.disabled = false;
      los.innerHTML = SVG.import + 'Import ' + impPlan.reduce(function (n, p) { return n + p.termine.length; }, 0) + ' dates';
      feld.innerHTML = '<ul class="lb-semi-liste">' + impPlan.map(function (p) {
        var was = [];
        if (p.termine.length) was.push(p.termine.map(function (t) { return datumText(t.datum) + (t.zeit ? ' ' + esc(t.zeit) : ''); }).join(', '));
        if (p.fix) was.push('<em>' + SVG.haken + 'registered ' + datumText(p.fix) + '</em>');
        return '<li><b>' + esc(p.name) + (p.neu ? '<span class="lb-semi-neu">new course</span>' : '') + '</b><small>' + was.join(' · ') + '</small></li>';
      }).join('') + '</ul>';
    });
  }

  // Nicht geschafft: in welches Semester?
  //////////////////////////////////////////////////////////////////////////

  function fragen(id) {
    var l = lv(id);
    if (!l) return;
    var i = semIndex(l.sem);
    var ziele = [1, 2].map(function (n) { return D.sems[i + n] ? D.sems[i + n] : null; }).filter(Boolean);
    var f = document.createElement('div');
    f.className = 'lb-semm offen lb-semf';
    f.innerHTML = '<div class="lb-semm-karte nein" role="dialog" aria-modal="true" tabindex="-1">' +
      '<div class="lb-semf-symbol">' + SVG.kreuz + '</div>' +
      '<h2>Not this time.</h2><p><b>' + esc(l.name) + '</b> goes on your list again. When do you want to retake it?</p>' +
      '<div class="lb-semf-wahl">' + ziele.map(function (z, k) {
        return '<button type="button" data-z="' + z.key + '"><small>' + (k ? 'Semester after' : 'Next semester') + '</small><b>' + esc(z.name) + '</b></button>';
      }).join('') + '</div>' +
      '<button type="button" class="lb-semm-leise lb-semf-spaeter" data-z="">Decide later</button></div>';
    document.body.appendChild(f);
    var weg = function () { f.remove(); document.removeEventListener('keydown', esc_); };
    var esc_ = function (e) { if (e.key === 'Escape') weg(); };
    document.addEventListener('keydown', esc_);
    f.addEventListener('mousedown', function (e) { if (e.target === f) weg(); });
    f.addEventListener('click', function (e) {
      var b = e.target.closest('[data-z]');
      if (!b) return;
      weg();
      if (b.dataset.z) {
        if (modal && modal.classList.contains('offen')) schliessen();
        senden({ art: 'weiter', lv: id, ziel: b.dataset.z });
      }
    });
    var erster = f.querySelector('.lb-semf-wahl button');
    if (erster) erster.focus();
  }

  // Geschafft: ein bisschen Konfetti
  //////////////////////////////////////////////////////////////////////////

  function feiern(id) {
    var l = lv(id);
    if (!l) return;
    if (l.sem !== sicht) { sicht = l.sem; zeichnen(); }
    var zeile = aside.querySelector('.lb-sem-lv[data-lv="' + id + '"]');
    if (!zeile) return;
    zeile.classList.add('feier');
    var spur = aside.querySelector('.lb-sem-spur div');
    if (spur) {   // Balken waechst vom alten auf den neuen Stand
      var ziel = spur.style.width, eigene = D.lvs.filter(function (x) { return x.sem === l.sem && !(x.status === 'nein' && x.weiter); });
      var vorher = Math.round((eigene.filter(function (x) { return x.status === 'ok'; }).length - 1) / eigene.length * 100);
      spur.style.transition = 'none'; spur.style.width = Math.max(0, vorher) + '%';
      void spur.offsetWidth;
      spur.style.transition = ''; spur.style.width = ziel;
    }
    var r = zeile.getBoundingClientRect();
    var farben = ['#22c55e', '#4ade80', '#7c5cff', '#facc15', '#38bdf8', '#f472b6'];
    for (var i = 0; i < 26; i++) {
      var s = document.createElement('i');
      s.className = 'lb-konfetti';
      var w = Math.random() * Math.PI - Math.PI;   // nach oben gefaechert
      var weite = 50 + Math.random() * 90;
      s.style.left = (r.left + 22) + 'px';
      s.style.top = (r.top + r.height / 2) + 'px';
      s.style.background = farben[i % farben.length];
      s.style.setProperty('--x', Math.cos(w) * weite + 40 + 'px');
      s.style.setProperty('--y', Math.sin(w) * weite + 'px');
      s.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      s.style.animationDelay = (Math.random() * 80) + 'ms';
      document.body.appendChild(s);
      setTimeout(s.remove.bind(s), 1300);
    }
  }

  // Start
  //////////////////////////////////////////////////////////////////////////

  bauen();
  zeichnen();
  var wieder = gemerkt('lbSemOffen', null);
  if (D.fragen) { merken('lbSemOffen', null); fragen(D.fragen); }
  else if (wieder && lv(wieder)) oeffnen(wieder);
  if (D.feier) setTimeout(function () { feiern(D.feier); }, 120);
});
