// Outlook in the middle of the Wetter hero (klima_v2.js): 24 h of outdoor temperature behind us, 24 h of forecast
// ahead, with rain and gusts. DasWetter delivered rain and gusts all along, nothing showed them (owner, 2026-12-31).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const BLUE = '#5080AC', AMBER = '#F1BE3D', RED = '#A00629', TEXT = '#CCCCCC';

function load() {
    const ctx = {
        console: { log() {} }, getState: () => null, existsState: () => false,
        setState() {}, createState() {}, on() {}, schedule() {}, setTimeout() {}, sendTo() {}
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'klima_v2.js'), 'utf8'), ctx);
    return ctx;
}
// the next 24 hours from 13:00 on; rain = { hoursAhead: mm }, gusts likewise
function hours(rain = {}, gusts = {}) {
    return Array.from({ length: 24 }, (_, i) => ({ n: i + 1, hour: (13 + i) % 24, temp: 5, rain: rain[i + 1] || 0, gust: gusts[i + 1] || 20 }));
}
const text = (h) => h.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

test('rain: the shower is named with start, end and amount', () => {
    assert.equal(text(load().rainText(hours({ 10: 0.5, 11: 1.2, 12: 0.3 }))), 'Regen 22–01 Uhr 2,0 mm');
});

test('rain: rain that is about to start or running reads "bis"', () => {
    assert.equal(text(load().rainText(hours({ 1: 0.4, 2: 0.4 }))), 'Regen bis 15 Uhr 0,8 mm');
});

test('rain: a single dry hour does not split a shower, a longer gap does', () => {
    assert.equal(text(load().rainText(hours({ 5: 1, 7: 1, 12: 0.5 }))), 'Regen 17–20 Uhr 2,0 mm');
});

test('rain: a drizzle right now does not hide the real shower later', () => {
    assert.equal(text(load().rainText(hours({ 1: 0.2, 5: 0.4, 6: 1.1, 7: 0.4 }))), 'Regen 17–20 Uhr 1,9 mm');
});

test('rain: a dry day says so', () => {
    assert.equal(text(load().rainText(hours())), 'kein Regen');
});

test('rain: no forecast is not a dry day', () => {
    assert.equal(text(load().rainText([])), 'keine Vorhersage');
});

test('gusts: the strongest one counts, coloured only when it becomes a storm', () => {
    const ctx = load();
    assert.match(ctx.gustText(hours({}, { 3: 47 })), new RegExp('color:' + TEXT + '">47<'));
    assert.match(ctx.gustText(hours({}, { 3: 50, 9: 62 })), new RegExp('color:' + AMBER + '">62<'));
    assert.match(ctx.gustText(hours({}, { 3: 80 })), new RegExp('color:' + RED + '">80<'));
});

test('gusts: missing values leave the line out', () => {
    assert.equal(load().gustText(hours().map((h) => Object.assign(h, { gust: null }))), '');
});

test('chart: one bar per rainy hour, none for dry ones', () => {
    const h = load().outlookChart([], hours({ 4: 0.4, 5: 1 }), 0);
    assert.equal((h.match(/<rect /g) || []).length, 2);
    assert.match(h, new RegExp('<rect [^>]*fill="' + BLUE + '"'));
});

test('chart: without measurements and forecast there is no chart', () => {
    assert.equal(load().outlookChart([], [], 0), '');
});

test('chart: a forecast hour without a temperature breaks nothing', () => {
    const gap = hours(); gap[3].temp = null;
    assert.doesNotMatch(load().outlookChart([], gap, 0), /NaN|null|undefined/);
});
