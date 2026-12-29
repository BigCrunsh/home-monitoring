// suncalc_phases.js: moon/sun strings for the hero. suncalc omits rise/set on the few days a month the
// moon never crosses the horizon; that used to throw and leave yesterday's moonrise/moonset in place.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SCRIPT = path.join(__dirname, '..', '..', 'integrations', 'iobroker', 'suncalc_phases.js');
// winter dates: Berlin is UTC+1
const SUNRISE = new Date('2026-12-01T06:30:00Z'), SUNSET = new Date('2026-12-01T15:05:00Z');
const MOONRISE = new Date('2026-12-01T09:15:00Z'), MOONSET = new Date('2026-12-01T18:40:00Z');

function run(moonTimes) {
    const written = {};
    let illuminationCalls = 0;
    const suncalc = {
        getTimes: () => ({ sunrise: SUNRISE, sunset: SUNSET }),
        getMoonTimes: () => moonTimes,
        getMoonIllumination: () => { illuminationCalls++; return { phase: 0.5 }; }
    };
    const ctx = {
        console: { log() {} },
        require: (name) => { assert.equal(name, 'suncalc'); return suncalc; },
        createState() {},
        schedule() {},
        setState: (id, val) => { written[id] = val; }
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(SCRIPT, 'utf8'), ctx);
    return { written, illuminationCalls };
}

function assertSunAndPhaseWritten(written) {
    assert.equal(written.sunrise, '07:30');
    assert.equal(written.sunset, '16:05');
    assert.equal(written.moon_phase, 4);
}

test('normal day writes sun, moon times and phase', () => {
    const { written } = run({ rise: MOONRISE, set: MOONSET });
    assertSunAndPhaseWritten(written);
    assert.equal(written.moonrise, '10:15');
    assert.equal(written.moonset, '19:40');
});

test('no moonrise: dash for moonrise, everything else still written', () => {
    const { written } = run({ set: MOONSET });
    assertSunAndPhaseWritten(written);
    assert.equal(written.moonrise, '–');
    assert.equal(written.moonset, '19:40');
});

test('no moonset: dash for moonset, everything else still written', () => {
    const { written } = run({ rise: MOONRISE });
    assertSunAndPhaseWritten(written);
    assert.equal(written.moonrise, '10:15');
    assert.equal(written.moonset, '–');
});

test('moon always up: dashes for both, everything else still written', () => {
    const { written } = run({ alwaysUp: true });
    assertSunAndPhaseWritten(written);
    assert.equal(written.moonrise, '–');
    assert.equal(written.moonset, '–');
});

test('moon always down: dashes for both, everything else still written', () => {
    const { written } = run({ alwaysDown: true });
    assertSunAndPhaseWritten(written);
    assert.equal(written.moonrise, '–');
    assert.equal(written.moonset, '–');
});

test('queries the moon illumination exactly once per run', () => {
    assert.equal(run({ rise: MOONRISE, set: MOONSET }).illuminationCalls, 1);
});

// day length against the same weekday a week ago (owner, 2026-12-29): from one day to the next Berlin gains or
// loses at most 4 min, around the solstice under 1, so a daily figure would mostly read 0
function runDays(lengthToday, lengthWeekAgo) {
    const written = {}, asked = [];
    const suncalc = {
        getTimes: (date) => {
            asked.push(date.getTime());
            const minutes = asked.length === 1 ? lengthToday : lengthWeekAgo;
            const sunrise = new Date('2026-12-29T07:18:00Z');
            return { sunrise, sunset: new Date(sunrise.getTime() + minutes * 60000) };
        },
        getMoonTimes: () => ({}), getMoonIllumination: () => ({ phase: 0.5 })
    };
    const ctx = {
        console: { log() {} }, require: () => suncalc, createState() {}, schedule() {},
        setState: (id, val) => { written[id] = val; }
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(SCRIPT, 'utf8'), ctx);
    return { written, asked };
}

test('day length: longer days are a positive change in whole minutes, against seven days ago', () => {
    const { written, asked } = runDays(461.4, 457.1);
    assert.equal(written.day_length_change_week, 4);
    assert.equal(asked[0] - asked[1], 7 * 86400000);
});

test('day length: shorter days are a negative change', () => {
    assert.equal(runDays(600, 627.6).written.day_length_change_week, -28);
});

test('day length: a change under half a minute is a plain 0, never -0', () => {
    assert.ok(Object.is(runDays(459.0, 459.3).written.day_length_change_week, 0));
});
