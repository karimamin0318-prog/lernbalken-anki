"""Pruef-Add-on, laeuft nur im getrennten Test-Anki von tests/klicktest/start.py.

Klickt die Deckliste durch (Semester-Plan, Pruefungstermine, Ziehen, Rechtsklick Passed/Failed), schreibt
nach jedem Schritt den Zustand der Seite nach ergebnis/log.json, macht Bildschirmfotos und schliesst Anki.
Ob alles stimmt, prueft danach start.py.
"""
import datetime as dt
import json
import os
import traceback

from aqt import gui_hooks, mw
from aqt.qt import QTimer

AUS = os.path.join(os.path.dirname(mw.pm.base), "ergebnis")
os.makedirs(AUS, exist_ok=True)
LOG: dict = {}


def log(name, wert):
    try:
        LOG[name] = json.loads(wert) if isinstance(wert, str) and wert[:1] in "[{" else wert
    except ValueError:
        LOG[name] = wert
    with open(os.path.join(AUS, "log.json"), "w", encoding="utf-8") as f:
        json.dump(LOG, f, ensure_ascii=False, indent=1)


def foto(name):
    mw.web.grab().save(os.path.join(AUS, name))


def tag(n):
    return (dt.date.today() + dt.timedelta(days=n)).isoformat()


def neu(name):
    return ("(function(){var f=document.querySelector('.lb-sem-neu input');f.value=%s;"
            "f.form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));return 'ok';})()" % json.dumps(name))


def lv_klick(name):
    return ("(function(){var b=[].slice.call(document.querySelectorAll('.lb-sem-lv')).filter(function(x){"
            "return x.querySelector('.lb-sem-name').textContent==%s;})[0];if(b)b.click();return !!b;})()" % json.dumps(name))


def termin(datum, zeit, notiz):
    return ("(function(){var m=document.querySelector('.lb-semm.offen');m.querySelector('.lb-semm-datum').value='%s';"
            "m.querySelector('.lb-semm-zeit').value='%s';m.querySelector('.lb-semm-notiz').value=%s;"
            "m.querySelector('[data-m=termin]').click();return 'ok';})()" % (datum, zeit, json.dumps(notiz)))


def deck_wahl(d):
    return ("(function(){var s=document.querySelector('.lb-semm-deckwahl');s.value='%s';"
            "s.dispatchEvent(new Event('change',{bubbles:true}));return 'ok';})()" % d)


def rechts(d):
    return ("(function(){var tr=document.getElementById('%s');var r=tr.getBoundingClientRect();"
            "tr.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+60,clientY:r.top+r.height/2}));"
            "return !!document.querySelector('.lb-menue');})()" % d)


def klick(sel):
    return "(function(){var e=document.querySelector(%s);if(e)e.click();return !!e;})()" % json.dumps(sel)


ZAHNRAD = """JSON.stringify((function(){var tr=document.querySelector('tr.deck.current');
var a=tr.querySelector('.lb-auge svg').getBoundingClientRect(),g=tr.querySelector('.gears').getBoundingClientRect();
return {auge:[a.top,a.height],zahnrad:[g.top,g.height]};})())"""
MITTE = """JSON.stringify((function(){var t=document.querySelector('center table').getBoundingClientRect();
return {tabelle:t.left+t.width/2, fenster:innerWidth/2};})())"""
ZIEHEN = """(function(){var l=document.querySelectorAll('.lb-sem-lv');var a=l[0].getBoundingClientRect(),c=l[2].getBoundingClientRect();
var x=a.left+40;function p(t,y){(t=='pointerdown'?l[0]:document).dispatchEvent(new PointerEvent(t,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0,pointerId:1}));}
p('pointerdown',a.top+10);p('pointermove',a.top+20);p('pointermove',c.top+c.height*0.8);
return document.querySelector('.lb-sem-zieht')?'zieht':'nicht';})()"""
LOSLASSEN = "(function(){document.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));return 'los';})()"
STAND = """JSON.stringify({lvs:[].slice.call(document.querySelectorAll('.lb-sem-lv')).map(function(b){
return {name:b.querySelector('.lb-sem-name').textContent, status:b.classList.contains('ok')?'ok':b.classList.contains('nein')?'nein':'offen',
info:b.querySelector('.lb-sem-info').textContent};}),
countdown:!!document.querySelector('.lb-sem-count'),
countdown_farbe:document.querySelector('.lb-sem-count')?getComputedStyle(document.querySelector('.lb-sem-count')).backgroundImage.indexOf('gradient')>=0:null,
decks:[].slice.call(document.querySelectorAll('tr.deck a.deck')).map(function(a){return a.textContent}),
ablage:(document.querySelector('.lb-ablage')||{}).textContent||'', fenster:!!document.querySelector('.lb-semm.offen'),
semester:(document.querySelector('.lb-sem-titel b')||{}).textContent||null})"""

KALENDER = """JSON.stringify((function(){var k=document.getElementById('lb-kal');if(!k)return null;
function z(d){var e=k.querySelector('.lb-kal-tage [data-d="'+d+'"]');return e?e.className:null;}
var l=k.querySelector('.lb-kal-liste'),r=k.getBoundingClientRect();
return {heute:z(%s),pruef:z(%s),lern:z(%s),davor:z(%s),count:(k.querySelector('.lb-kal-count-zahl')||{}).textContent||'',
monat:k.querySelector('.lb-kal-monat').textContent,monate:l.children.length,zu:k.classList.contains('zu'),
rechts:Math.round(innerWidth-r.right),tabelle:document.querySelector('center table').getBoundingClientRect().right<r.left};})())"""
SCROLLEN = """JSON.stringify((function(){var l=document.querySelector('#lb-kal .lb-kal-liste'),m=document.querySelector('#lb-kal .lb-kal-monat');
var a=m.textContent;l.scrollTop+=6000;l.dispatchEvent(new Event('scroll'));var b=m.textContent;
l.scrollTop=0;l.dispatchEvent(new Event('scroll'));
return {vorher:a,runter:b,hoch:m.textContent,monate:l.children.length};})())"""

KAL_ANDERE = """JSON.stringify((function(){var k=document.getElementById('lb-kal');function z(d){var e=k.querySelector('.lb-kal-tage [data-d="'+d+'"]');return e?e.className:null;}
return {fix:z(%s),andere:z(%s),punkte:k.querySelectorAll('.lb-kal-tage em i').length,
kommend:[].slice.call(k.querySelectorAll('.lb-kal-kommend .n')).map(function(e){return e.textContent;})};})())"""


def import_text():
    return json.dumps({"lvs": [
        {"name": "VO Sportgeschichte", "termine": [{"datum": tag(30), "zeit": "09:00", "ende": "09:45", "ort": "HS 1"}]},
        {"name": "Biomechanik", "termine": [{"datum": tag(40), "zeit": "08:00", "angemeldet": False},
                                            {"datum": tag(40), "zeit": "09:00", "angemeldet": True}]}]})


IMPORT = """(function(){var t=document.querySelector('.lb-semi-text');t.value=%s;
t.dispatchEvent(new Event('input',{bubbles:true}));return 'ok';})()"""
IMPORT_VORSCHAU = """JSON.stringify({liste:[].slice.call(document.querySelectorAll('.lb-semi-liste b')).map(function(b){return b.textContent;}),
knopf:document.querySelector('.lb-semi [data-i=los]').textContent, aus:document.querySelector('.lb-semi [data-i=los]').disabled})"""


def schritte():
    s, b = mw.col.decks.id("Statistik"), mw.col.decks.id("Anatomie")
    return [
        (ZAHNRAD, 300, None, "zahnrad"),
        (None, 0, "1_start.png", None),
        (neu("Statistik"), 700, None, None), (neu("Anatomie"), 700, None, None), (neu("Sportgeschichte"), 700, None, None),
        (lv_klick("Statistik"), 500, None, None),
        (deck_wahl(s), 700, None, None),
        (termin(tag(59), "10:00", "HS 15.01"), 600, None, None),
        (termin(tag(80), "", "2. Termin"), 600, None, None),
        (termin(tag(101), "14:00", ""), 600, "2_termine.png", None),
        (STAND, 100, None, "ohne fixen termin"),
        (klick(".lb-semm-termine li:nth-child(1) [data-m=waehlen]"), 400, None, None),
        (klick(".lb-semm-bestaetigen"), 700, "3_fix.png", None),
        ("document.querySelectorAll('.lb-semm-termine li').length", 100, None, "andere termine sichtbar"),
        (klick("[data-m=zu]"), 300, None, None),
        (lv_klick("Sportgeschichte"), 400, None, None),
        (termin(tag(9), "09:00", "Klausur"), 600, None, None),
        (klick("[data-m=waehlen]"), 300, None, None), (klick(".lb-semm-bestaetigen"), 600, None, None),
        (klick("[data-m=zu]"), 400, "4_leiste.png", None),
        (STAND, 100, None, "vorher"),
        (MITTE, 100, None, "mitte"),
        (KALENDER % tuple(json.dumps(tag(n)) for n in (0, 9, 8, -6)), 100, "4b_kalender.png", "kalender"),
        (SCROLLEN, 300, None, "kalender scrollen"),
        (klick(".lb-kal-klapp"), 400, None, None),
        ("mw_refresh", 3000, None, None),
        (KALENDER % tuple(json.dumps(tag(n)) for n in (0, 9, 8, -6)), 100, "4c_kalender_zu.png", "kalender nach neuladen"),
        (klick(".lb-kal-streifen"), 400, None, None),
        (KAL_ANDERE % (json.dumps(tag(59)), json.dumps(tag(80))), 100, None, "kalender andere termine"),
        (ZIEHEN, 250, None, "ziehen"),
        (LOSLASSEN, 800, None, None),
        (STAND, 100, None, "nach ziehen"),
        (rechts(s), 300, "5_menue.png", "menue"),
        (klick(".lb-m-ok"), 1000, "6_passed.png", None),
        (STAND, 100, None, "passed"),
        (lv_klick("Anatomie"), 400, None, None), (deck_wahl(b), 700, None, None), (klick("[data-m=zu]"), 300, None, None),
        (rechts(b), 300, None, None),
        (klick(".lb-m-nein"), 1200, "7_frage.png", None),
        ("!!document.querySelector('.lb-semf')", 100, None, "frage nach semester"),
        (klick(".lb-semf-wahl button"), 1200, None, None),
        (STAND, 100, None, "failed"),
        (klick(".lb-sem-kopf [data-a=vor]"), 400, "8_naechstes.png", None),
        (STAND, 100, None, "naechstes semester"),
        (klick(".lb-sem-kopf [data-a=zurueck]"), 300, None, None),
        (klick(".lb-sem-import"), 400, None, None),
        (IMPORT % json.dumps("```json\n" + import_text() + "\n```"), 900, "11_import.png", None),
        (IMPORT_VORSCHAU, 100, None, "import vorschau"),
        (klick(".lb-semi [data-i=los]"), 1000, "12_nach_import.png", None),
        (STAND, 100, None, "nach import"),
    ]


def lauf(liste, i=0):
    if i >= len(liste):
        hell()
        return
    js, warte, bild, name = liste[i]

    def weiter(r=None):
        if name:
            log(name, r)

        def danach():
            if bild:
                foto(bild)
            lauf(liste, i + 1)
        QTimer.singleShot(warte, danach)
    if js == "mw_refresh":
        mw.deckBrowser.refresh()
        weiter()
    elif js:
        mw.web.evalWithCallback(js, weiter)
    else:
        weiter()


def hell():
    """Noch Fotos im hellen Design und mit zugeklappter Leiste."""
    try:
        from aqt.theme import Theme
        mw.set_theme(Theme.LIGHT)
    except Exception:
        traceback.print_exc()

    def zwei():
        mw.web.evalWithCallback(klick("[data-a=klapp]"), lambda r: QTimer.singleShot(500, lambda: (foto("10_zu.png"), ende())))
    QTimer.singleShot(1500, lambda: (foto("9_hell.png"), zwei()))


def ende():
    mw.web.evalWithCallback(klick(".lb-sem-streifen"), lambda r: None)
    log("fertig", True)
    QTimer.singleShot(400, mw.close)


def start():
    mw.resize(1600, 900)
    mw.moveToState("deckBrowser")
    QTimer.singleShot(2500, lambda: lauf(schritte()))


gui_hooks.profile_did_open.append(lambda: QTimer.singleShot(1000, start))
