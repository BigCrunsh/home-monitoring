// Übersicht hero (main_v2.js): how much longer or shorter the days get, left of the sun times (owner,
// 2026-12-29), so sunrise and sunset stay flush right above the moon times.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const EN = 'javascript.0.', CHANGE = EN + 'day_length_change_week';

function load(states) {
    const st = Object.assign({ [EN + 'sunrise']: '08:18', [EN + 'sunset']: '15:59' }, states), subscribed = [];
    const ctx = {
        console: { log() {}, warn() {} },
        getState: (id) => (id in st ? { val: st[id] } : null), existsState: (id) => id in st,
        setState() {}, createState() {}, schedule() {}, setTimeout() {}, sendTo() {},
        on: (opts) => subscribed.push(...[].concat(opts.id))
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'main_v2.js'), 'utf8'), ctx);
    ctx.subscribed = subscribed;
    return ctx;
}
const text = (html) => html.slice(html.indexOf('class="h-moon"')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('daylight: longer days show a plus, before the sun times', () => {
    const t = text(load({ [CHANGE]: 4 }).buildHero());
    assert.match(t, /Tag \+4 min zur Vorwoche/);
    assert.ok(t.indexOf('zur Vorwoche') < t.indexOf('08:18'));
});

test('daylight: shorter days show a minus sign', () => {
    assert.match(text(load({ [CHANGE]: -28 }).buildHero()), /Tag −28 min zur Vorwoche/);
});

test('daylight: no change reads ±0', () => {
    assert.match(text(load({ [CHANGE]: 0 }).buildHero()), /Tag ±0 min zur Vorwoche/);
});

test('daylight: without a value nothing is shown and the sun times stay', () => {
    const t = text(load({}).buildHero());
    assert.doesNotMatch(t, /Vorwoche|NaN|null|undefined/);
    assert.match(t, /08:18.*15:59/);
});

test('daylight: a new value redraws the hero', () => {
    assert.ok(load({}).subscribed.includes(CHANGE));
});
