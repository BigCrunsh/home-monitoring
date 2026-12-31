// Energie tab re-layout (2026-10-31): the 24 h curve and the price preview shrink to two thirds of
// their width so the Kosten card can grow, and each series keeps one colour across the tab. Haus
// was red in Energiefluss, blue in Verlauf and Bilanz — and blue means "cold/info" on this
// dashboard. Haus is now the neutral white of the clock wherever it is a series.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const TEXT = '#CCCCCC', BLUE = '#5080AC';
const HOUR = 3600e3;

// curve: { '<state id fragment>': watts } — a flat 26 h series per id; forecast: €/kWh per quarter
function load({ curve = {}, forecast = null } = {}) {
    const now = Date.now();
    const ctx = {
        console: { log() {}, warn() {}, error() {} },
        getState: () => null, existsState: () => false,
        setState() {}, createState() {}, on() {}, schedule() {}, setTimeout() {}, log() {},
        sendTo: (inst, cmd, q, cb) => {
            if (/electricity_price_forecast_euro/.test(q)) {
                if (!forecast) return cb({ result: [[]] });
                const rows = forecast.map((p, i) => ({ ts: now - 90 * 60e3 + i * 900e3, total: p }));
                return cb({ result: [rows] });
            }
            const id = Object.keys(curve).find((k) => q.includes(k));
            if (!id) return cb({ result: [[]] });
            const rows = [];
            for (let t = now - 26 * HOUR; t <= now; t += 10 * 60e3) rows.push({ ts: t, v: curve[id] });
            cb({ result: [rows] });
        }
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'energy_tab_v2.js'), 'utf8'), ctx);
    return ctx;
}
const SUNNY = { power_production: 1400, power_consumption: 450, power_maxxisun: -240 };

test('verlauf: the curve card is 516 × 246', () => {
    const ctx = load({ curve: SUNNY });
    ctx.queryCurve();
    assert.match(ctx.buildCurve(), /^<svg[^>]*width="516" height="246"/);
});

// Owner review 2026-10-31: the curve was "clunky" — text inside the plot, the battery in its own lane
// on its own scale. Now every series shares one kW axis and is told apart by colour only:
// Solar green, Haus white, Akku blue (feeding in above zero, charging below).
function plotOf(h) { return h.split('</style>')[1]; }
function pathOf(h, colour) {
    const m = plotOf(h).match(new RegExp('<path d="([^"]+)" fill="none" stroke="' + colour + '"'));
    assert.ok(m, 'no line drawn in ' + colour);
    return m[1].split(/[ML]/).filter(Boolean).map((p) => p.split(',').map(Number));
}

test('verlauf: Solar green, Haus white and Akku blue are lines on one shared kW scale', () => {
    // 2,8 kW production, half of it from the battery → the two lines end at the same height
    const ctx = load({ curve: { power_production: 2800, power_consumption: 450, power_maxxisun: -1400 } });
    ctx.queryCurve();
    const h = ctx.buildCurve();
    const prod = pathOf(h, '#b5fb5b'), haus = pathOf(h, TEXT), akku = pathOf(h, BLUE);
    assert.equal(akku[akku.length - 1][1], prod[prod.length - 1][1]);
    assert.ok(haus[haus.length - 1][1] > prod[prod.length - 1][1], 'Haus (0,45 kW) sits below 1,4 kW');
});

// power_production counts the battery's output too: drawn as it is, an evening on the battery looked like sunshine
test('verlauf: the battery feeding in at night does not show up as solar', () => {
    const ctx = load({ curve: { power_production: 500, power_consumption: 600, power_maxxisun: -500 } });
    ctx.queryCurve();
    const h = ctx.buildCurve(), solar = pathOf(h, '#b5fb5b');
    const zero = Number(plotOf(h).match(/class="zero" x1="[\d.]+" y1="([\d.]+)"/)[1]);
    assert.equal(solar[solar.length - 1][1], zero);
});

test('verlauf: a charging battery takes nothing away from solar', () => {
    const ctx = load({ curve: { power_production: 1000, power_consumption: 1000, power_maxxisun: 700 } });
    ctx.queryCurve();
    const h = ctx.buildCurve(), solar = pathOf(h, '#b5fb5b'), haus = pathOf(h, TEXT);
    assert.equal(solar[solar.length - 1][1], haus[haus.length - 1][1]);
});

test('verlauf: a charging battery dips below the zero line, a feeding one rises above it', () => {
    const feeding = load({ curve: { power_production: 1400, power_consumption: 450, power_maxxisun: -500 } });
    feeding.queryCurve();
    const charging = load({ curve: { power_production: 1400, power_consumption: 450, power_maxxisun: 500 } });
    charging.queryCurve();
    const zeroOf = (h) => Number(plotOf(h).match(/class="zero" x1="[\d.]+" y1="([\d.]+)"/)[1]);
    const up = pathOf(feeding.buildCurve(), BLUE), down = pathOf(charging.buildCurve(), BLUE);
    assert.ok(up[up.length - 1][1] < zeroOf(feeding.buildCurve()), 'feeding in must sit above zero');
    assert.ok(down[down.length - 1][1] > zeroOf(charging.buildCurve()), 'charging must sit below zero');
});

test('verlauf: no text inside the plot — only axis ticks and the legend', () => {
    const ctx = load({ curve: SUNNY });
    ctx.queryCurve();
    const full = ctx.buildCurve();
    const h = full.slice(full.indexOf('<svg width'));   // the plot itself; the legend above may name the series
    assert.doesNotMatch(h, />Solar [\d,]+ kW</);
    assert.doesNotMatch(h, />Haus [\d,]+ kW</);
    assert.doesNotMatch(h, /speist|lädt|>Akku</);
});

test('verlauf: the legend names the three series and drops "jetzt"', () => {
    const ctx = load({ curve: SUNNY });
    ctx.queryCurve();
    const head = ctx.buildCurve().split('class="card-h"')[1].split('</div>')[0];
    assert.match(head, />Solar</);
    assert.match(head, />Haus</);
    assert.match(head, />Akku ↑ speist ↓ lädt</);
    assert.doesNotMatch(head, /jetzt/);
});

test('verlauf: without battery data the other two series still draw', () => {
    const ctx = load({ curve: { power_production: 1400, power_consumption: 450 } });
    ctx.queryCurve();
    const h = ctx.buildCurve();
    assert.ok(pathOf(h, TEXT).length > 2);
    assert.doesNotMatch(plotOf(h), new RegExp('stroke="' + BLUE + '"'));
});

test('verlauf: without data the placeholder keeps the new size', () => {
    const ctx = load();
    ctx.queryCurve();
    const h = ctx.buildCurve();
    assert.match(h, /width="516" height="246"/);
    assert.match(h, /Warte auf Verlaufsdaten/);
});

test('preis: the price preview is 516 × 244', () => {
    const ctx = load({ forecast: Array.from({ length: 40 }, (_, i) => 0.4 + (i % 8) * 0.02) });
    assert.match(ctx.buildPrice(), /^<svg[^>]*width="516" height="244"/);
});

test('preis: without a forecast the placeholder keeps the new size', () => {
    const ctx = load();
    const h = ctx.buildPrice();
    assert.match(h, /width="516" height="244"/);
    assert.match(h, /Vorschau/);
});

// review finding 2026-10-31: like the curve, the price plot carries no text but its axes; the cheapest
// window is still worth acting on, so it moves into a caption under the plot
test('preis: no "jetzt" and no window text inside the plot, the cheap window as a caption', () => {
    const ctx = load({ forecast: Array.from({ length: 40 }, (_, i) => 0.4 + (i % 8) * 0.02) });
    ctx.queryForecast();
    const h = ctx.buildPrice();
    assert.match(h, /<svg width/, 'the plot must be drawn, not the placeholder');
    const svg = h.slice(h.indexOf('<svg width'), h.lastIndexOf('</svg>', h.lastIndexOf('</foreignObject>')));
    assert.doesNotMatch(svg, />jetzt</);
    assert.doesNotMatch(svg, /günstig \d/);
    assert.match(h, /class="pcap"[^>]*>günstig \d{2}(:\d{2})?–\d{2}(:\d{2})? · Ø [\d,]+ €</);
});

// the cheapest four hours need not be cheap by the week's standard (owner, 2026-12-31): green words and a green
// mark under a yellow curve contradicted it, so only the curve carries the tier colours
test('preis: the cheapest window is marked in a neutral colour, whatever the curve above it says', () => {
    const ctx = load({ forecast: Array.from({ length: 40 }, (_, i) => 0.4 + (i % 8) * 0.02) });
    ctx.queryForecast();
    const h = ctx.buildPrice();
    assert.match(h, /class="pcap" style="color:#CCCCCC"/);
    assert.match(h, /<rect [^>]*height="3"[^>]*fill="#CCCCCC"/);
    assert.doesNotMatch(h, /<rect [^>]*height="3"[^>]*fill="#b5fb5b"/);
});

test('preis: without a future window there is no caption', () => {
    // a short forecast that has already passed: no 4 h window left
    const ctx = load({ forecast: Array.from({ length: 8 }, () => 0.45) });
    ctx.queryForecast();
    const h = ctx.buildPrice();
    assert.match(h, /<svg width/, 'the plot must be drawn, not the placeholder');
    assert.doesNotMatch(h, /class="pcap"/);
});

test('preis: the narrower header keeps the tier legend and drops the repeated current price', () => {
    const ctx = load({ forecast: Array.from({ length: 40 }, () => 0.45) });
    const h = ctx.buildPrice();
    assert.match(h, /günstig/);
    assert.match(h, /teuer/);
    assert.doesNotMatch(h, /15-min-Preise/);
    assert.doesNotMatch(h, /jetzt <span/);
});
