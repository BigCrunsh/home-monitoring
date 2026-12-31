// suncalc_phases.js: moon/sun strings for the hero. The moon rises about an hour later every day, so once a
// month a calendar day has no moonrise (or moonset); suncalc then omits it.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SCRIPT = path.join(__dirname, '..', '..', 'integrations', 'iobroker', 'suncalc_phases.js');
// winter dates: Berlin is UTC+1
const SUNRISE = new Date('2026-12-01T06:30:00Z'), SUNSET = new Date('2026-12-01T15:05:00Z');
const NOON = '2026-12-01T11:00:00Z';

// suncalc looks at one day of the Pi's own clock, which runs on London time (UTC in winter)
function moonOnPiDay(date, rises, sets) {
    const piDay = date.toISOString().slice(0, 10);
    const found = {};
    const rise = rises.find((r) => r.startsWith(piDay)), set = sets.find((x) => x.startsWith(piDay));
    if (rise) found.rise = new Date(rise);
    if (set) found.set = new Date(set);
    return found;
}

function run({ now = NOON, rises = [], sets = [] }) {
    const written = {};
    let illuminationCalls = 0;
    const suncalc = {
        getTimes: () => ({ sunrise: SUNRISE, sunset: SUNSET }),
        getMoonTimes: (date) => moonOnPiDay(date, rises, sets),
        getMoonIllumination: () => { illuminationCalls++; return { phase: 0.5 }; }
    };
    const ctx = {
        console: { log() {} },
        require: (name) => { assert.equal(name, 'suncalc'); return suncalc; },
        Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } },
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
    const { written } = run({
        rises: ['2026-11-30T08:05:00Z', '2026-12-01T09:15:00Z', '2026-12-02T10:20:00Z'],
        sets: ['2026-11-30T17:30:00Z', '2026-12-01T18:40:00Z', '2026-12-02T19:50:00Z']
    });
    assertSunAndPhaseWritten(written);
    assert.equal(written.moonrise, '10:15');
    assert.equal(written.moonset, '19:40');
});

// real times: on 2026-12-31 the hero showed a dash although the moon had risen at 00:38
const LATE_DECEMBER_RISES = ['2026-12-29T22:16:53Z', '2026-12-30T23:38:57Z', '2027-01-01T00:58:27Z', '2027-01-02T02:19:17Z'];

test('moonrise just after midnight in Berlin counts for the Berlin day, not for the day before', () => {
    const { written } = run({ now: '2026-12-31T09:00:00Z', rises: LATE_DECEMBER_RISES });
    assert.equal(written.moonrise, '00:38');
});

test('moonset just after midnight in Berlin counts for the Berlin day too', () => {
    const { written } = run({ now: '2026-12-31T09:00:00Z', sets: LATE_DECEMBER_RISES });
    assert.equal(written.moonset, '00:38');
});

test('a Berlin day without moonrise shows the next one', () => {
    const { written } = run({ now: '2026-12-30T09:00:00Z', rises: LATE_DECEMBER_RISES });
    assert.equal(written.moonrise, '00:38');
});

test('in the first hour after midnight, when the Pi is still on the day before, the new Berlin day counts', () => {
    const { written } = run({ now: '2026-12-31T23:30:00Z', rises: LATE_DECEMBER_RISES });
    assert.equal(written.moonrise, '01:58');
});

test('no moonrise or moonset found at all: dashes, everything else still written', () => {
    const { written } = run({});
    assertSunAndPhaseWritten(written);
    assert.equal(written.moonrise, '–');
    assert.equal(written.moonset, '–');
});

test('queries the moon illumination exactly once per run', () => {
    assert.equal(run({}).illuminationCalls, 1);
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
