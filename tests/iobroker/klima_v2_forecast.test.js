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

// the weather service has no night symbols: a clear 19 o'clock showed a sun (owner, 2026-12-31)
const SUN = { 'javascript.0.sunrise': '08:18', 'javascript.0.sunset': '16:01' };
const art = (html) => (html.match(/galeria1\/(\d+)\.png/) || [])[1];

test('forecast: a clear night hour is a moon, without a sun', () => {
    const h = loadKlima(SUN).hourImg(1, 19);
    assert.match(h, /🌙/);
    assert.doesNotMatch(h, /<img/);
});

test('forecast: at night every symbol with a sun becomes a moon behind the same weather without sun', () => {
    const k = loadKlima(SUN);
    const sunless = { 2: 4, 3: 4, 5: 7, 6: 7, 8: 10, 9: 10, 11: 13, 12: 13, 14: 16, 15: 16, 17: 19, 18: 19, 20: 22, 21: 22 };
    Object.keys(sunless).forEach((sym) => {
        const h = k.hourImg(Number(sym), 23);
        assert.match(h, /🌙/, 'symbol ' + sym);
        assert.equal(art(h), String(sunless[sym]), 'symbol ' + sym);
    });
});

test('forecast: an overcast night shows no moon', () => {
    const k = loadKlima(SUN);
    [4, 7, 10, 13, 16, 19, 22].forEach((sym) => {
        const h = k.hourImg(sym, 2);
        assert.doesNotMatch(h, /🌙/);
        assert.equal(art(h), String(sym));
    });
});

test('forecast: night runs from sunset to sunrise', () => {
    const k = loadKlima(SUN);
    const isNight = (hour) => /🌙/.test(k.hourImg(1, hour));
    assert.deepEqual([0, 8, 9, 16, 17, 23].map(isNight), [true, true, false, false, true, true]);
});

test('forecast: without sunrise and sunset the day symbol stays', () => {
    [{}, { 'javascript.0.sunrise': '–', 'javascript.0.sunset': '–' }].forEach((states) => {
        const h = loadKlima(states).hourImg(1, 23);
        assert.doesNotMatch(h, /🌙/);
        assert.equal(art(h), '1');
    });
});

test('forecast: a missing symbol draws neither moon nor image', () => {
    assert.doesNotMatch(loadKlima(SUN).hourImg(null, 23), /🌙|<img|NaN/);
});
