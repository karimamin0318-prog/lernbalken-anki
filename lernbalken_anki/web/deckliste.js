/* Deckliste: Auge zum Ausblenden, Rechtsklick (geschafft / nicht geschafft / ausblenden)
   und Umsortieren per Ziehen innerhalb derselben Ebene.
   Anki zieht Decks schon mit jQuery UI. Auf ein Deck einer anderen Ebene bleibt Ankis Verhalten (Unterdeck machen). */
$(function () {
  'use strict';
  var daten = window.LB_DECKS;
  if (!daten) return;
  var eltern = daten.eltern;

  // Auge in jede Zeile, neben das Zahnrad
  $('tr.deck').each(function () {
    var did = this.id;
    var zelle = $(this).find('td.opts');
    if (!zelle.length || !did) return;
    var knopf = $('<a class="lb-auge" title="Hide"></a>').html(daten.auge);
    knopf.on('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      pycmd('lb_aus:' + did);
      return false;
    });
    zelle.prepend(knopf);
  });

  // Rechtsklick auf ein Deck: geschafft / nicht geschafft / ausblenden
  var menue = null;
  function menueZu() { if (menue) { menue.remove(); menue = null; } }
  function esc(t) { return $('<div>').text(t).html(); }

  $('tr.deck').on('contextmenu', function (e) {
    e.preventDefault(); e.stopPropagation();
    menueZu();
    var tr = this, did = tr.id;
    if (!did) return false;
    var name = $(tr).find('a.deck').first().text();
    menue = $('<div class="lb-menue" role="menu"></div>').html(
      '<div class="lb-menue-titel">' + esc(name) + '</div>' +
      '<button type="button" role="menuitem" class="lb-m-ok" data-s="ok"><i>' + daten.haken + '</i><span>Passed</span></button>' +
      '<button type="button" role="menuitem" class="lb-m-nein" data-s="nein"><i>' + daten.kreuz + '</i><span>Failed</span></button>' +
      '<div class="lb-menue-linie"></div>' +
      '<button type="button" role="menuitem" class="lb-m-aus" data-s="aus"><i>' + daten.auge + '</i><span>Hide</span></button>'
    ).appendTo(document.body);
    var b = menue.outerWidth(), h = menue.outerHeight();
    menue.css({
      left: Math.max(8, Math.min(e.clientX, window.innerWidth - b - 8)),
      top: Math.max(8, Math.min(e.clientY, window.innerHeight - h - 8))
    });
    menue.find('button').first().focus();
    menue.on('click', 'button', function () {
      var s = this.dataset.s;
      menueZu();
      if (s === 'aus') { pycmd('lb_aus:' + did); return; }
      // Kurzer Abschied in Gruen oder Rot, dann wandert das Deck in seinen Bereich
      $(tr).addClass(s === 'ok' ? 'lb-weg-ok' : 'lb-weg-nein');
      setTimeout(function () { pycmd('lb_status:' + did + ':' + s); }, 380);
    });
    return false;
  });
  $(document).on('mousedown', function (e) { if (menue && !menue[0].contains(e.target)) menueZu(); });
  $(document).on('keydown', function (e) {
    if (!menue) return;
    if (e.key === 'Escape') { menueZu(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      var k = menue.find('button'), i = k.index(document.activeElement);
      k.eq((i + (e.key === 'ArrowDown' ? 1 : -1) + k.length) % k.length).focus();
    }
  });
  $(window).on('scroll resize blur', menueZu);

  // Umsortieren: Linie ueber oder unter dem Ziel, solange es ein Geschwister ist
  var ziel = null, wo = null, quelle = null;

  function aufraeumen() {
    $('tr.deck').removeClass('lb-davor lb-danach');
    ziel = wo = null;
  }

  function zielUnter(x, y) {
    var el = document.elementFromPoint(x, y);
    var tr = el && el.closest ? el.closest('tr.deck') : null;
    return tr;
  }

  $('tr.deck').on('dragstart', function () { quelle = this.id; });
  $('tr.deck').on('drag', function (e, ui) {
    var ev = e.originalEvent || e;
    var x = ev.clientX, y = ev.clientY;
    if (x == null && ui) { x = ui.position.left; y = ui.position.top; }
    var tr = zielUnter(x, y);
    $('tr.deck').removeClass('lb-davor lb-danach');
    ziel = wo = null;
    if (!tr || tr.id === quelle || eltern[tr.id] === undefined || eltern[tr.id] !== eltern[quelle]) return;
    var r = tr.getBoundingClientRect();
    wo = y < r.top + r.height / 2 ? 'vor' : 'nach';
    ziel = tr.id;
    $(tr).addClass(wo === 'vor' ? 'lb-davor' : 'lb-danach');
  });
  function ordnen() {
    if (!ziel || !quelle) return false;
    pycmd('lb_ordnen:' + eltern[quelle] + ':' + quelle + ':' + ziel + ':' + wo);
    aufraeumen();
    return true;
  }

  // Liegt die Linie, wird umsortiert, egal welches Deck jQuery UI als Ablage sieht
  var ankiDrop = $('tr.deck').droppable('option', 'drop');
  $('tr.deck').droppable('option', 'drop', function (e, ui) {
    if (ordnen()) return;
    aufraeumen();
    return ankiDrop.call(this, e, ui);
  });
  $('tr.top-level-drag-row').on('drop', function () { aufraeumen(); });
  $('tr.deck').on('dragstop', function () { ordnen(); setTimeout(aufraeumen, 0); });
});
