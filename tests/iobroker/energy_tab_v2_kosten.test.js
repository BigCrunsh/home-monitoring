// Energie tab "Kosten · Netzbezug" card (energy_tab_v2.js buildPeriod). A month used to be judged
// against the month before it, so every autumn month showed a red-flag "▲ 144 % vs. Sep" although
// October always costs more than September (less sun). It is now judged against the same month a
// year earlier, says whether usage or price drove the change, and shows the last 13 months as bars.
// The months come from InfluxDB as last_month points read with first(): the backfilled ex-tax value
// sits at 00:00 UTC on the 1st, ahead of the live collector's points from before 2026-10-31, which
// stored the gross totalCost.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const T = 'javascript.0.tibber_states.';
const RealDate = Date;
const AMBER = '#F1BE3D', GREEN = '#b5fb5b', MUTED = '#8A8A8A';

// the whole script booted with the clock fixed at `isoBerlin` (an offset-free local Berlin time).
// `months` = { 'YYYY-MM': { cost, kwh } } is what InfluxDB holds for each completed month.
// `days` = [[local date, cost], ...]: the last_day values stored on that date, i.e. the day before it.
function load(isoBerlin, states, months, days) {
    const fixed = new RealDate(new RealDate(isoBerlin + '+02:00').getTime());
    class FakeDate extends RealDate {
        constructor(...a) { if (a.length) super(...a); else super(fixed.getTime()); }
        static now() { return fixed.getTime(); }
    }
    const st = {};
    Object.keys(states).forEach((k) => { st[T + k] = { val: states[k], ts: fixed.getTime() }; });
    const queries = [], written = {};
    function answer(statement) {
        if (/period = 'last_day'/.test(statement)) {
            return (days || []).map((d) => ({ ts: new RealDate(d[0] + 'T00:00:00+02:00').getTime(), cost: d[1] }));
        }
        const m = statement.match(/period = 'last_month'.*time >= '(\d{4}-\d{2})-01/);
        if (!m) return [];
        // the value stored at the start of month M+1 is month M
        const [y, mo] = m[1].split('-').map(Number);
        const key = mo === 1 ? (y - 1) + '-12' : y + '-' + String(mo - 1).padStart(2, '0');
        const row = months[key];
        if (!row) return [];
        const field = /electricity_costs_euro/.test(statement) ? 'cost' : 'kwh';
        return row[field] == null ? [] : [{ ts: fixed.getTime(), [field]: row[field] }];
    }
    const ctx = {
        console: { log() {}, warn() {}, error() {} },
        getState: (id) => st[id] || null,
        existsState: (id) => id in st,
        setState: (id, v) => { written[id] = v; },
        createState() {}, on() {}, schedule() {}, setTimeout() {}, log() {},
        sendTo: (inst, cmd, q, cb) => {
            queries.push(q);
            if (months === 'error') return cb({ error: 'influx down' });
            cb({ result: q.split(';').map((s) => answer(s)) });
        },
        Date: FakeDate
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'energy_tab_v2.js'), 'utf8'), ctx);
    ctx.queries = queries;
    ctx.written = written;
    return ctx;
}
// on 16 Oct at noon half the month (15.5 of 31 days) is gone: 20 € so far → 40 € forecast
const NOW = { cost_this_month: 20, consumption_grid_this_month: 50, cost_last_month: 30, cost_this_year: 240, cost_last_year: 550 };
// owner request 2026-11-01: 13 completed months, so the month that just ended still has last year's
// month beside it (on 1 Nov: Oct 2025 … Oct 2026 + the running November)
const HISTORY = {
    '2025-09': { cost: 22, kwh: 60 },
    '2025-10': { cost: 50, kwh: 100 }, '2025-11': { cost: 80, kwh: 180 }, '2025-12': { cost: 100, kwh: 250 },
    '2026-01': { cost: 90, kwh: 240 }, '2026-02': { cost: 80, kwh: 220 }, '2026-03': { cost: 55, kwh: 150 },
    '2026-04': { cost: 25, kwh: 70 }, '2026-05': { cost: 15, kwh: 45 }, '2026-06': { cost: 7, kwh: 20 },
    '2026-07': { cost: 7, kwh: 20 }, '2026-08': { cost: 4, kwh: 12 }, '2026-09': { cost: 19, kwh: 47 }
};
// owner review 2026-10-31: the 13-month chart is the card's main figure; the month sits as one
// summary line above it (+ the usage/price split), the year as one line below it
// the month line (with its usage/price split) runs up to the chart; the year pair is the last one
function rowOf(html, label) {
    assert.ok(html.indexOf('>' + label + '<') >= 0, 'row not found: ' + label);
    if (/^\d{4}$/.test(label)) return html.slice(html.indexOf('<div class="kpair kyear"'));
    return html.slice(html.indexOf('<div class="ksum"'), html.indexOf('<div class="mchart"'));
}
function booted(isoBerlin, states, months) {
    const ctx = load(isoBerlin, states, months);
    ctx.queryMonthHistory();
    return ctx;
}

test('kosten: the month is judged against the same month last year', () => {
    const r = rowOf(booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod(), 'Okt');
    // 40 € forecast vs. 50 € in Oct 2025
    assert.match(r, new RegExp('class="kv" style="color:' + GREEN + '">40 €'));
    assert.match(r, />▼ 20 % vs\. Okt 25</);
    assert.match(r, /bisher 20 €/);
});

// the white bar right below already says it (owner, 2026-12-31)
test('kosten: the month line does not repeat the year-ago amount its bar carries', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    assert.doesNotMatch(rowOf(h, 'Okt'), /50 €/);
    assert.match(h, /class="mb yoy"[^>]*><span class="mv">50 €</);
});

test('kosten: the month line says whether usage or price moved the cost', () => {
    const r = rowOf(booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod(), 'Okt');
    // 50 kWh so far → 100 kWh forecast = same as Oct 2025; 0,40 €/kWh vs. 0,50 €/kWh
    assert.match(r, /Verbrauch ± 0 %/);
    assert.match(r, /Ø-Preis ▼ 20 %/);
});

test('kosten: without last year\'s month the previous month is shown grey, without a verdict', () => {
    const history = Object.assign({}, HISTORY, { '2025-10': undefined });
    const r = rowOf(booted('2026-10-16T12:00:00', NOW, history).buildPeriod(), 'Okt');
    assert.match(r, new RegExp('class="kv" style="color:#CCCCCC">40 €'));
    assert.match(r, new RegExp('class="kd" style="color:' + MUTED + '">▲ 111 % vs\\. Sep<'));
    assert.doesNotMatch(r, /Ø-Preis/);
});

test('kosten: a dearer month than last year is amber once it is more than 5 % up', () => {
    const r = rowOf(booted('2026-10-16T12:00:00', Object.assign({}, NOW, { cost_this_month: 30 }), HISTORY).buildPeriod(), 'Okt');
    assert.match(r, new RegExp('class="kv" style="color:' + AMBER + '">60 €'));
    assert.match(r, /▲ 20 % vs\. Okt 25/);
});

test('kosten: the year forecast adds last year\'s remaining months to the rest of this month', () => {
    const r = rowOf(booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod(), '2026');
    // 240 so far + (40 - 20) rest of October + 80 Nov + 100 Dec last year
    assert.match(r, new RegExp('color:' + GREEN + '">440 €'));
    assert.match(r, />▼ 20 %</);
});

test('kosten: the thirteen completed months are read with first(), from the start of each following month', () => {
    const ctx = booted('2026-10-16T12:00:00', NOW, HISTORY);
    const starts = ctx.queries.map((q) => (q.match(/time >= '(\d{4}-\d{2}-\d{2})/) || [])[1]);
    assert.equal(starts.length, 13);
    assert.equal(starts[0], '2025-10-01');
    assert.equal(starts[12], '2026-10-01');
    ctx.queries.forEach((q) => {
        assert.match(q, /first\(cost\)/);
        assert.doesNotMatch(q, /last\(/);
    });
});

test('kosten: one missing month of last year falls back to a linear year, never a partial sum', () => {
    const history = Object.assign({}, HISTORY, { '2025-11': undefined });
    // 240 / (288.5 / 365)
    assert.match(rowOf(booted('2026-10-16T12:00:00', NOW, history).buildPeriod(), '2026'), />304 €/);
});

test('kosten: an Influx error falls back to linear, shows no chart bars and does not throw', () => {
    const ctx = load('2026-10-16T12:00:00', NOW, 'error');
    assert.doesNotThrow(() => ctx.queryMonthHistory());
    const h = ctx.buildPeriod();
    assert.match(rowOf(h, '2026'), />304 €/);
    assert.doesNotMatch(h, /class="mb past"/);
});

// owner request 2026-11-01: until the new month has a forecast (~3 days) its line read "Nov –"; the month
// that just ended is the interesting one then — judged against the same month a year earlier
test('kosten: early in the month the line shows the month just ended against last year', () => {
    const h = booted('2026-10-02T06:00:00', Object.assign({}, NOW, { cost_this_month: 2 }), HISTORY).buildPeriod();
    const r = rowOf(h, 'Sep');
    // September 2026: 19 € (47 kWh) vs. September 2025: 22 € (60 kWh)
    assert.match(r, new RegExp('class="kv" style="color:' + GREEN + '">19 €'));
    assert.match(r, />▼ 14 % vs\. Sep 25</);
    assert.match(r, /class="kb">abgeschlossen</);
    assert.match(r, /Verbrauch ▼ 22 % · Ø-Preis ▲ 10 %/);
    // 240 + (50 - 2) rest of October as last year + 80 + 100
    assert.match(rowOf(h, '2026'), />468 €/);
});

// the 126 € beside "bisher 124 €" did not say what it is (owner, 2026-12-31: name the forecast, but short)
test('kosten: the running month\'s figure is named a forecast', () => {
    const r = rowOf(booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod(), 'Okt');
    assert.match(r, /<div class="kk"><span class="kf">Prognose<\/span>Verbrauch /);
});

test('kosten: without last year\'s month the forecast is still named', () => {
    const r = rowOf(booted('2026-10-16T12:00:00', NOW, {}).buildPeriod(), 'Okt');
    assert.match(r, /class="kf">Prognose</);
});

test('kosten: a month that has ended is no forecast', () => {
    const h = booted('2026-10-02T06:00:00', Object.assign({}, NOW, { cost_this_month: 2 }), HISTORY).buildPeriod();
    assert.doesNotMatch(rowOf(h, 'Sep'), /Prognose/);
});

test('kosten: while the line shows the ended month, the white bar and the dashed line mark its year-ago month', () => {
    const h = booted('2026-10-02T06:00:00', Object.assign({}, NOW, { cost_this_month: 2 }), HISTORY).buildPeriod();
    // September 2025 (22 €) is the comparison now, not October 2025 (50 €)
    const yoy = h.match(/class="mb yoy" style="height:([\d.]+)%"><span class="mv">([^<]+)</);
    assert.equal(yoy[2], '22 €');
    const line = h.match(/class="yl" style="bottom:([\d.]+)%"/)[1];
    assert.equal(line, yoy[1]);
});

test('kosten: once the month has a forecast the line is back on the running month', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    assert.doesNotMatch(h, /abgeschlossen/);
    assert.match(rowOf(h, 'Okt'), /bisher 20 €/);
});

test('kosten: early in the month without the ended month\'s history the running month stays, unjudged', () => {
    const history = Object.assign({}, HISTORY, { '2026-09': undefined });
    const h = booted('2026-10-02T06:00:00', Object.assign({}, NOW, { cost_this_month: 2 }), history).buildPeriod();
    assert.match(rowOf(h, 'Okt'), /class="kv"[^>]*>–</);
    assert.doesNotMatch(h, /abgeschlossen/);
});

test('kosten: the ended month without a year-ago value shows its amount without a verdict', () => {
    const history = Object.assign({}, HISTORY, { '2025-09': undefined });
    const h = booted('2026-10-02T06:00:00', Object.assign({}, NOW, { cost_this_month: 2 }), history).buildPeriod();
    const r = rowOf(h, 'Sep');
    assert.match(r, new RegExp('class="kv" style="color:#CCCCCC">19 €'));
    assert.doesNotMatch(r, /vs\./);
    assert.match(r, /abgeschlossen/);
});

test('kosten: this month\'s bar shows bisher solid inside the forecast tint of the verdict colour', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    const now = h.slice(h.indexOf('class="mb now"'), h.indexOf('</div>', h.indexOf('class="mb now"')));
    assert.match(now, new RegExp('class="mbp" style="background:' + GREEN + '"'));
    assert.match(now, new RegExp('class="mbd" style="height:50.0%;background:' + GREEN + '"'));
});

test('kosten: every month bar carries its amount, so the chart reads without an axis', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    assert.equal((h.match(/class="mv"/g) || []).length, 14);
    assert.match(h, /class="mb past"[^>]*><span class="mv">100 €</);
});

// owner idea 2026-10-31: a dashed line at last year's month runs across the chart, so this month's bar
// reads against it at a glance — above the line dearer than a year ago, below it cheaper
test('kosten: a dashed line at last year\'s month runs across all fourteen bars', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    const lines = h.match(/class="yl" style="bottom:([\d.]+)%"/g) || [];
    assert.equal(lines.length, 14);
    const yoyHeight = h.match(/class="mb yoy" style="height:([\d.]+)%"/)[1];
    lines.forEach((l) => assert.equal(l.match(/bottom:([\d.]+)%/)[1], yoyHeight));
});

test('kosten: without last year\'s month there is no comparison line', () => {
    const h = booted('2026-10-16T12:00:00', NOW, Object.assign({}, HISTORY, { '2025-10': undefined })).buildPeriod();
    assert.doesNotMatch(h, /class="yl"/);
});

test('kosten: the month line sits above, the year pair below the chart', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    assert.ok(h.indexOf('class="ksum"') < h.indexOf('class="mchart"'));
    assert.ok(h.indexOf('class="mchart"') < h.indexOf('class="kpair kyear"'));
    assert.doesNotMatch(h, /class="trk"|class="chips"/);
});

test('kosten: fourteen bars run from the month before last year\'s month to this month', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    assert.equal((h.match(/class="mb /g) || []).length, 14);
    // the comparison bar is last year's month, no longer the first bar
    assert.ok(h.indexOf('class="mb past"') < h.indexOf('class="mb yoy"'));
    assert.match(h, /class="mb yoy"[^>]*>[\s\S]*?50 €/);
    assert.match(h, /class="mb now"/);
});

test('kosten: a month missing from the history leaves an empty slot, the rest still draw', () => {
    const history = Object.assign({}, HISTORY, { '2026-03': undefined });
    const h = booted('2026-10-16T12:00:00', NOW, history).buildPeriod();
    assert.equal((h.match(/class="mb past"/g) || []).length, 11);
    assert.equal((h.match(/class="mb gap"/g) || []).length, 1);
});

test('kosten: the card fills its 642 × 302 widget and names the energy-only basis', () => {
    const h = booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod();
    assert.match(h, /width="642" height="302"/);
    assert.match(h, /ohne Grundgebühr/);
    assert.doesNotMatch(h, /\d,\d\d €/);
});

// owner, 2026-12-31: beside the month chart the text lines "3,05 € ▲ 31 % vs. Vortag · 2,33 €" were confusing.
// Yesterday and the year are now drawn like the month: a pair of bars, each with its amount, change beside them
function withDays(days, states) {
    const ctx = load('2026-10-16T12:00:00', states || NOW, HISTORY, days);
    ctx.queryMonthHistory();
    ctx.queryDays();
    return ctx.buildPeriod();
}
const dayPair = (h) => (h.indexOf('class="kpair kday"') < 0 ? null : h.slice(h.indexOf('class="kpair kday"'), h.indexOf('class="kpair kyear"')));
const yearPair = (h) => h.slice(h.indexOf('class="kpair kyear"'));
const barWidths = (html) => (html.match(/width:[\d.]+%/g) || []).map((w) => parseFloat(w.slice(6)));

test('kosten: yesterday and the day before are two bars on one scale, grey', () => {
    const r = dayPair(withDays([['2026-10-15', 4.00], ['2026-10-16', 1.60]]));
    assert.match(r, /Gestern<[\s\S]*1,60 €<[\s\S]*Vorgestern<[\s\S]*4,00 €</);
    assert.deepEqual(barWidths(r), [40, 100]);
    assert.match(r, new RegExp('class="pd" style="color:' + MUTED + '">▼ 60 %<'));
    assert.doesNotMatch(r, /vs\.|kWh/);
});

test('kosten: without the day before, yesterday stands without a comparison', () => {
    const r = dayPair(withDays([['2026-10-16', 1.60]]));
    assert.match(r, /1,60 €/);
    assert.doesNotMatch(r, /Vorgestern|%<|NaN|Infinity/);
});

test('kosten: a day before that cost nothing gives no percentage', () => {
    const r = dayPair(withDays([['2026-10-15', 0], ['2026-10-16', 1.60]]));
    assert.match(r, /0,00 €/);
    assert.doesNotMatch(r, /class="pd"|NaN|Infinity/);
});

test('kosten: two days without any cost draw empty bars', () => {
    assert.doesNotMatch(withDays([['2026-10-15', 0.004], ['2026-10-16', 0]]), /NaN|Infinity/);
});

test('kosten: shortly after midnight, while Tibber still repeats the day before, there is no yesterday pair', () => {
    assert.equal(dayPair(withDays([['2026-10-15', 4.00], ['2026-10-16', 4.00]])), null);
});

test('kosten: a stale last day is not passed off as yesterday', () => {
    assert.equal(dayPair(withDays([['2026-10-14', 3.00], ['2026-10-15', 4.00]])), null);
});

test('kosten: an Influx error leaves the yesterday pair out, the year keeps its place on the right', () => {
    const ctx = load('2026-10-16T12:00:00', NOW, 'error');
    assert.doesNotThrow(() => ctx.queryDays());
    const h = ctx.buildPeriod();
    assert.equal(dayPair(h), null);
    assert.match(h, /<div class="kpairs"><div class="kpair"><\/div><div class="kpair kyear">/);
});

test('kosten: the year is a pair with last year, the part already spent solid inside the forecast', () => {
    const r = yearPair(withDays([]));
    // 440 € forecast, 240 € so far, 550 € last year
    assert.deepEqual(barWidths(r), [80, 43.6, 100]);
    assert.match(r, /2026<[\s\S]*440 €<[\s\S]*2025<[\s\S]*550 €</);
    assert.match(r, new RegExp('class="pd" style="color:' + GREEN + '">▼ 20 %<'));
    assert.match(r, /class="pl">2026<span class="pn">Prognose</);
    assert.doesNotMatch(r, /bisher|vs\./);
});

test('kosten: without last year the year stands alone, still named a forecast', () => {
    const r = yearPair(withDays([], Object.assign({}, NOW, { cost_last_year: undefined })));
    assert.match(r, /440 €/);
    assert.match(r, />Prognose</);
    assert.doesNotMatch(r, /2025|class="pd"|NaN|Infinity/);
});

test('kosten: a year without a forecast yet shows what is spent, unjudged', () => {
    const ctx = load('2026-01-02T12:00:00', Object.assign({}, NOW, { cost_this_month: 5, cost_this_year: 5 }), 'error');
    const r = yearPair(ctx.buildPeriod());
    assert.match(r, new RegExp('class="pv" style="color:#CCCCCC">5 €'));
    assert.match(r, /550 €/);
    assert.doesNotMatch(r, /Prognose|class="pd"/);
});

test('kosten: a year without any reading shows a dash and does not throw', () => {
    const r = yearPair(withDays([], Object.assign({}, NOW, { cost_this_year: undefined })));
    assert.match(r, />–</);
    assert.doesNotMatch(r, /Prognose|NaN|class="pd"/);
});

test('kosten: the month before has its bar beside this one, no extra text line', () => {
    assert.doesNotMatch(booted('2026-10-16T12:00:00', NOW, HISTORY).buildPeriod(), /vs\. Sep/);
});
