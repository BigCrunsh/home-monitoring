// Klima forecast card (klima_v2.js buildForecast), task 8.5 of the dashboard redesign: the first of
// the day rows is today, but it showed only the weekday ("Fr"), so in the evening it read like
// a future day. It is labelled "Heute"; the rows after it keep their weekdays, weekend days blue.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const DAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

// states = { id: value }
function loadKlima(states = {}) {
    const ctx = {
        console: { log() {} },
        getState: (id) => (id in states ? { val: states[id] } : null), existsState: (id) => id in states,
        setState() {}, createState() {}, on() {}, schedule() {}, setTimeout() {},
        sendTo: (inst, cmd, q, cb) => cb({ result: [[]] })
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'klima_v2.js'), 'utf8'), ctx);
    return ctx;
}
const dayLabels = (html) => [...html.matchAll(/<div class="dow">([^<]+)<\/div>/g)].map((m) => m[1]);
function berlinDow(daysAhead) {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
    return DAYS_SHORT[new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead).getDay()];
}

test('forecast: the first day row is labelled "Heute"', () => {
    assert.equal(dayLabels(loadKlima().buildForecast())[0], 'Heute');
});

test('forecast: the rows after today keep their weekday names', () => {
    const labels = dayLabels(loadKlima().buildForecast());
    assert.equal(labels.length, 7);
    assert.deepEqual(labels.slice(1), [1, 2, 3, 4, 5, 6].map(berlinDow));
});

test('forecast: the weekday column is wide enough for "Heute"', () => {
    const src = fs.readFileSync(path.join(IOB, 'klima_v2.js'), 'utf8');
    const col = Number(src.match(/\.fcrow\{display:grid; grid-template-columns:(\d+)px/)[1]);
    assert.ok(col >= 46, 'weekday column is ' + col + 'px');
});

// the tiles were removed on 2026-12-31 because the hero's curve shows the same hours; the owner missed them the
// same day, with the seventh day the weather service delivers
const NEXT_HOURS = 'daswetter.0.NextHours.Location_1.';
const tiles = (html) => html.split('<div class="hcell">').slice(1);
function berlinIn(hours) {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
    return new Date(now.getTime() + hours * 3600000);
}
// every hour of today and tomorrow; the temperature is the clock hour, midnight belongs to the day before as 24
function hourlyStates() {
    const states = {};
    [0, 24].forEach((ahead, i) => {
        const d = berlinIn(ahead), day = NEXT_HOURS + 'Day_' + (i + 1) + '.';
        states[day + 'day_value'] = '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
        for (let h = 1; h <= 24; h++) {
            states[day + 'Hour_' + h + '.temp_value'] = h;
            states[day + 'Hour_' + h + '.symbol_value'] = 4;
        }
    });
    return states;
}

test('forecast: four tiles look 1, 3, 6 and 12 hours ahead, each with its clock hour', () => {
    const cells = tiles(loadKlima(hourlyStates()).buildForecast());
    assert.equal(cells.length, 4);
    [1, 3, 6, 12].forEach((n, i) => {
        const hour = berlinIn(n).getHours();
        assert.match(cells[i], new RegExp('>\\+' + n + ' h<'));
        assert.match(cells[i], new RegExp('>' + (hour || 24) + '°<'));
        assert.match(cells[i], new RegExp('>' + hour + ' Uhr<'));
        assert.match(cells[i], /galeria1\/4\.png/);
    });
});

test('forecast: without hourly data the tiles keep their place with a dash', () => {
    const cells = tiles(loadKlima().buildForecast());
    assert.equal(cells.length, 4);
    cells.forEach((c) => {
        assert.match(c, />–</);
        assert.doesNotMatch(c, /NaN|undefined|Uhr|<img/);
    });
});

test('forecast: an hour without a temperature shows a dash beside its clock hour', () => {
    const states = hourlyStates();
    Object.keys(states).filter((k) => /temp_value$/.test(k)).forEach((k) => delete states[k]);
    tiles(loadKlima(states).buildForecast()).forEach((c) => {
        assert.match(c, />–</);
        assert.match(c, /Uhr</);
    });
});
