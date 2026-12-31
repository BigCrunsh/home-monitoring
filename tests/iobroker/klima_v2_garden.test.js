// Garden card (klima_v2.js buildGarden). From autumn to spring it listed closed valves and sensors with empty
// batteries over a third of the tab (owner, 2026-12-31). It now folds to one line by itself while nothing
// happens in the garden; what counts is watering and live sensors, not the calendar.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const DAY = 86400000;

// valves = days since each valve's last activity; soilAgeDays = age of the first soil sensor's reading
function load({ valves = [], activity = 'CLOSED', soilAgeDays = null } = {}) {
    const st = {};
    const ctx = {
        console: { log() {} },
        getState: (id) => (id in st ? { val: st[id] } : null), existsState: (id) => id in st,
        setState() {}, createState() {}, on() {}, schedule() {}, setTimeout() {}, sendTo() {}
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'klima_v2.js'), 'utf8'), ctx);
    const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
    valves.forEach((days, i) => {
        const base = ctx.GVALVE + ctx.VALVES[i];
        st[base + '.name_value'] = 'Beet ' + i;
        st[base + '.activity_value'] = activity;
        st[base + '.activity_timestamp'] = ago(days);
    });
    if (soilAgeDays != null) {
        st[ctx.SOIL[0][1] + 'soilHumidity_value'] = 41;
        st[ctx.SOIL[0][1] + 'soilHumidity_timestamp'] = ago(soilAgeDays);
    }
    return ctx;
}

test('garden: watered within three weeks, every valve and sensor is listed', () => {
    const h = load({ valves: [2, 9, 40, 40, 40, 40] }).buildGarden();
    assert.equal((h.match(/class="gcell/g) || []).length, 9);
    assert.match(h, />Beet 0</);
    assert.match(h, />vor 2 d</);
});

test('garden: without watering for more than three weeks it is one line that says since when', () => {
    const h = load({ valves: [114, 123] }).buildGarden();
    assert.doesNotMatch(h, /class="gcell/);
    assert.match(h, /Bewässerung ruht seit 114 Tagen/);
});

test('garden: a soil sensor that reports again opens the card before the first watering', () => {
    const h = load({ valves: [150], soilAgeDays: 0.1 }).buildGarden();
    assert.match(h, /class="gcell/);
    assert.match(h, />41<span class="u">%/);
});

test('garden: a sensor that stopped reporting does not keep the card open', () => {
    assert.doesNotMatch(load({ valves: [150], soilAgeDays: 3 }).buildGarden(), /class="gcell/);
});

test('garden: a valve stuck on "watering" for months does not keep it open either', () => {
    assert.doesNotMatch(load({ valves: [114], activity: 'SCHEDULED_WATERING' }).buildGarden(), /class="gcell/);
});

test('garden: no data at all is said so, not dressed up as a pause', () => {
    const h = load().buildGarden();
    assert.match(h, /keine Daten/);
    assert.doesNotMatch(h, /ruht|NaN|null/);
});
