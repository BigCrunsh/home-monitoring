// Übersicht fuel card (main_v2.js): Diesel and E10 side by side (owner, 2026-12-28; E5 before). Price, 14-day
// band and refresh trigger must all belong to the same fuel, or the colour judges the wrong price.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const FEED = 'tankerkoenig.0.stations.1.', BAND = 'javascript.0.tankerkoenig_quantiles.';

function load(states) {
    const subscribed = [];
    const ctx = {
        console: { log() {}, warn() {} },
        getState: (id) => (id in states ? { val: states[id] } : null), existsState: (id) => id in states,
        setState() {}, createState() {}, schedule() {}, setTimeout() {}, sendTo() {},
        on: (opts) => subscribed.push(...[].concat(opts.id))
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'main_v2.js'), 'utf8'), ctx);
    ctx.subscribed = subscribed;
    return ctx;
}
const band = (fuel, p20, p80) => ({
    [BAND + fuel + '_min']: p20 - 0.05, [BAND + fuel + '_p20']: p20, [BAND + fuel + '_p50']: (p20 + p80) / 2,
    [BAND + fuel + '_p80']: p80, [BAND + fuel + '_max']: p80 + 0.05
});
// the block of one fuel within the card
function fuel(html, name) {
    const block = html.split('<div class="fuel">').find((b) => b.includes('<span class="fname">' + name + '</span>'));
    assert.ok(block, 'no fuel "' + name + '"');
    return block;
}
const priceColor = (block) => block.match(/class="price" style="color:([^"]+)"/)[1];

test('tanken: the card shows Diesel and E10, not E5', () => {
    const html = load({}).buildTanken();
    const names = [...html.matchAll(/<span class="fname">([^<]+)</g)].map((m) => m[1]);
    assert.deepEqual(names, ['Diesel', 'E10']);
});

test('tanken: E10 is judged by its own 14-day band', () => {
    const states = { [FEED + 'e10.feed']: 1.65, [FEED + 'e5.feed']: 1.95, ...band('e10', 1.70, 1.80), ...band('e5', 1.50, 1.60) };
    const ctx = load(states);
    assert.equal(priceColor(fuel(ctx.buildTanken(), 'E10')), ctx.priceBand(1.65, 1.70, 1.80).col);
    assert.notEqual(ctx.priceBand(1.65, 1.70, 1.80).col, ctx.priceBand(1.65, 1.50, 1.60).col);
});

test('tanken: E10 without a price or band renders without NaN or undefined', () => {
    assert.doesNotMatch(fuel(load({}).buildTanken(), 'E10'), /NaN|undefined|null/);
});

test('tanken: a new E10 price or band redraws the card, an E5 one no longer does', () => {
    const { subscribed } = load({});
    [FEED + 'e10.feed', BAND + 'e10_p20', BAND + 'e10_max'].forEach((id) => assert.ok(subscribed.includes(id), id));
    assert.ok(!subscribed.some((id) => /\.e5[._]/.test(id)));
});

// a closed station is reported with the price 0: the card showed "0,00 €/l" in green (owner, 2026-12-31)
const closed = { [FEED + 'status']: 'closed', [FEED + 'diesel.feed']: 0, [FEED + 'e10.feed']: 0, ...band('diesel', 2.00, 2.10), ...band('e10', 1.70, 1.80) };

test('tanken: a closed station says so instead of a price of zero', () => {
    const ctx = load(closed), html = ctx.buildTanken();
    ['Diesel', 'E10'].forEach((name) => {
        const block = fuel(html, name);
        assert.match(block, />geschlossen</);
        assert.doesNotMatch(block, /0,00|€\/l|class="knob"/);
        assert.equal(priceColor(block), ctx.priceBand(null, 1, 2).col);
    });
});

test('tanken: a closed station keeps the 14-day range', () => {
    assert.match(fuel(load(closed).buildTanken(), 'E10'), />1,65<[\s\S]*>1,85</);
});

test('tanken: a closed station shows no price even if an old one is still there', () => {
    const block = fuel(load({ ...closed, [FEED + 'e10.feed']: 1.75 }).buildTanken(), 'E10');
    assert.match(block, />geschlossen</);
    assert.doesNotMatch(block, /class="pnum/);
});

test('tanken: an open station without this fuel shows a dash, not zero', () => {
    const block = fuel(load({ ...closed, [FEED + 'status']: 'open' }).buildTanken(), 'E10');
    assert.match(block, />–</);
    assert.doesNotMatch(block, /0,00|geschlossen|class="knob"/);
});

test('tanken: an open station shows its price with the marker on the range', () => {
    const block = fuel(load({ ...closed, [FEED + 'status']: 'open', [FEED + 'e10.feed']: 1.759 }).buildTanken(), 'E10');
    assert.match(block, />1,75</);
    assert.match(block, /class="knob"/);
});

test('tanken: opening and closing redraws the card', () => {
    assert.ok(load({}).subscribed.includes(FEED + 'status'));
});
