// Kids' room buttons switch their Hue lamps from ioBroker (kids_room_lights.js). Since the Hue bridge
// firmware of 2026-11-17 blocks plain HTTP, the CCU's built-in Hue integration (HTTP only) cannot switch
// any Hue lamp: on 2026-11-20 every press reached the CCU and ran its LICHT_* program, and no lamp moved.
// ioBroker talks to the bridge over HTTPS. Upper rocker = on, lower = off; in the two rooms with a light
// strip the long press is the strip. 15 s after a press the lamp must be confirmed by the bridge in the
// pressed state, otherwise the press is a fault that Diagnose reports ("reagiert nicht auf Taster") until a press works again.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const CLARA = 'hm-rpc.1.0019E2698C76C8', PLAYROOM = 'hm-rpc.1.0019E2698C76E3';
const CLARA_LAMP = 'hue.0.Claras_Deckenlampe', PLAYROOM_LAMP = 'hue.0.Deckenlampe_';
const FAULTS = 'javascript.0.light_button_faults';

// states: {id: val} (ack true). ctx.fire(id) delivers a confirmed button event; ctx.elapse() runs the
// pending reaction checks.
function load(states) {
    const st = {};
    Object.keys(states).forEach((id) => { st[id] = { val: states[id], ack: true }; });
    const handlers = [], written = [], timers = [];
    const ctx = {
        console: { log() {} },
        getState: (id) => st[id] || null,
        existsState: (id) => id in st,
        setState: (id, val, ack) => {
            if (id !== FAULTS) written.push([id, val]);
            st[id] = { val, ack: !!ack };
        },
        createState: (id, def) => { if (!(id in st)) st[id] = { val: def, ack: true }; },
        on: (pattern, cb) => handlers.push({ pattern, cb }),
        setTimeout: (fn) => timers.push(fn)
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'kids_room_lights.js'), 'utf8'), ctx);
    ctx.fire = (id, ack) => handlers.forEach((h) => {
        if (h.pattern.id !== id) return;
        if (h.pattern.ack !== undefined && h.pattern.ack !== (ack !== false)) return;
        h.cb({ id, state: { val: true, ack: ack !== false } });
    });
    ctx.elapse = () => timers.splice(0).forEach((fn) => fn());
    ctx.confirm = (id, val) => { st[id] = { val, ack: true }; };   // the hue adapter acknowledging the bridge
    ctx.faults = () => JSON.parse((st[FAULTS] && st[FAULTS].val) || '{}');
    ctx.written = written;
    return ctx;
}
const reachable = (lamp) => ({ [lamp + '.reachable']: true, [lamp + '.on']: false });
// the script's own light list, so the newer tests carry no room or device names of their own
const LIGHTS = Array.from(load({}).LIGHTS);
const STRIPS = LIGHTS.filter((l) => l.press === 'PRESS_LONG_START');
const ceilingOf = (strip) => LIGHTS.find((l) => l.button === strip.button && l.press === 'PRESS_SHORT');
const WITHOUT_STRIP = LIGHTS.find((l) => l.press === 'PRESS_SHORT' && !STRIPS.some((s) => s.button === l.button));

test('buttons: Clara\'s upper rocker switches her ceiling lamp on, the lower one off', () => {
    const ctx = load(reachable(CLARA_LAMP));
    ctx.fire(CLARA + '.2.PRESS_SHORT');
    ctx.fire(CLARA + '.1.PRESS_SHORT');
    assert.deepEqual(ctx.written, [[CLARA_LAMP + '.on', true], [CLARA_LAMP + '.on', false]]);
});

test('buttons: the playroom button switches the playroom ceiling lamp', () => {
    const ctx = load(reachable(PLAYROOM_LAMP));
    ctx.fire(PLAYROOM + '.2.PRESS_SHORT');
    assert.deepEqual(ctx.written, [[PLAYROOM_LAMP + '.on', true]]);
});

// the strips replaced the floor lamp in one room and were added in the other (owner, 2026-12-05)
test('buttons: a long press switches the room\'s light strip, upper rocker on, lower off', () => {
    assert.equal(STRIPS.length, 2);
    STRIPS.forEach((strip) => {
        const ctx = load(reachable(strip.lamp));
        ctx.fire(strip.button + '.2.PRESS_LONG_START');
        ctx.fire(strip.button + '.1.PRESS_LONG_START');
        assert.deepEqual(ctx.written, [[strip.lamp + '.on', true], [strip.lamp + '.on', false]]);
    });
});

test('buttons: a short press still switches only the ceiling lamp, never the strip', () => {
    const strip = STRIPS[0], ceiling = ceilingOf(strip);
    const ctx = load(Object.assign(reachable(ceiling.lamp), reachable(strip.lamp)));
    ctx.fire(strip.button + '.2.PRESS_SHORT');
    assert.deepEqual(ctx.written, [[ceiling.lamp + '.on', true]]);
});

test('buttons: holding the rocker switches the strip once, not on every repeat', () => {
    const strip = STRIPS[0];
    const ctx = load(reachable(strip.lamp));
    ctx.fire(strip.button + '.2.PRESS_LONG_START');
    ctx.fire(strip.button + '.2.PRESS_LONG');
    ctx.fire(strip.button + '.2.PRESS_LONG');
    assert.deepEqual(ctx.written, [[strip.lamp + '.on', true]]);
});

test('buttons: no button switches the floor lamp that was taken out', () => {
    const src = fs.readFileSync(path.join(IOB, 'kids_room_lights.js'), 'utf8');
    assert.doesNotMatch(src, /Stehlampe/);
});

test('buttons: a press event not confirmed by the device (ack=false) switches nothing', () => {
    const ctx = load(reachable(CLARA_LAMP));
    ctx.fire(CLARA + '.2.PRESS_SHORT', false);
    assert.deepEqual(ctx.written, []);
});

test('buttons: a long press on a button without a strip switches nothing', () => {
    const ctx = load(reachable(WITHOUT_STRIP.lamp));
    ctx.fire(WITHOUT_STRIP.button + '.2.PRESS_LONG_START');
    assert.deepEqual(ctx.written, []);
});

test('reaction: a lamp the bridge confirms in the pressed state is no fault', () => {
    const ctx = load(reachable(CLARA_LAMP));
    ctx.fire(CLARA + '.2.PRESS_SHORT');
    ctx.confirm(CLARA_LAMP + '.on', true);
    ctx.elapse();
    assert.deepEqual(ctx.faults(), {});
});

test('reaction: a lamp still unconfirmed after the check is a fault named after the light', () => {
    const ctx = load(reachable(CLARA_LAMP));
    ctx.fire(CLARA + '.2.PRESS_SHORT');
    ctx.elapse();
    assert.deepEqual(Object.keys(ctx.faults()), ['Clara Decke']);
});

test('reaction: a lamp the bridge reports in the other state is a fault', () => {
    const strip = STRIPS[1];
    const ctx = load(reachable(strip.lamp));
    ctx.fire(strip.button + '.2.PRESS_LONG_START');
    ctx.confirm(strip.lamp + '.on', false);
    ctx.elapse();
    assert.deepEqual(Object.keys(ctx.faults()), [strip.name]);
});

test('reaction: an unreachable lamp (no power) is not a button fault', () => {
    const ctx = load({ [CLARA_LAMP + '.reachable']: false, [CLARA_LAMP + '.on']: false });
    ctx.fire(CLARA + '.2.PRESS_SHORT');
    ctx.elapse();
    assert.deepEqual(ctx.faults(), {});
});

test('reaction: the next press that works clears the fault', () => {
    const ctx = load(reachable(CLARA_LAMP));
    ctx.fire(CLARA + '.2.PRESS_SHORT');
    ctx.elapse();
    ctx.fire(CLARA + '.1.PRESS_SHORT');
    ctx.confirm(CLARA_LAMP + '.on', false);
    ctx.elapse();
    assert.deepEqual(ctx.faults(), {});
});

test('reaction: a fault survives a script restart', () => {
    const ctx = load(Object.assign(reachable(CLARA_LAMP), { [FAULTS]: JSON.stringify({ 'Clara Decke': 1 }) }));
    ctx.fire(PLAYROOM + '.2.PRESS_SHORT');
    assert.deepEqual(Object.keys(ctx.faults()), ['Clara Decke']);
});

// the playroom became a kid's room; Diagnose names the light after the room (owner, 2026-12-05)
test('reaction: the former playroom ceiling lamp is reported under its configured name', () => {
    const ctx = load(reachable(WITHOUT_STRIP.lamp));
    ctx.fire(WITHOUT_STRIP.button + '.2.PRESS_SHORT');
    ctx.elapse();
    assert.deepEqual(Object.keys(ctx.faults()), [WITHOUT_STRIP.name]);
});

test('reaction: no light is reported under the old playroom name', () => {
    const src = fs.readFileSync(path.join(IOB, 'kids_room_lights.js'), 'utf8');
    assert.doesNotMatch(src, /Spielzimmer/);
});

// a light taken off the buttons can never clear its fault by a working press: on 2026-12-05 a long press
// still went to the floor lamp that had been taken out, and its fault stayed red in Diagnose for good
test('reaction: on start a fault for a light no button switches any more is dropped', () => {
    const ctx = load({ [FAULTS]: JSON.stringify({ 'Alte Stehlampe': 1 }) });
    assert.deepEqual(ctx.faults(), {});
});

test('reaction: dropping a stale fault keeps the faults of lights still on a button', () => {
    const kept = LIGHTS[0].name;
    const ctx = load({ [FAULTS]: JSON.stringify({ 'Alte Stehlampe': 1, [kept]: 2 }) });
    assert.deepEqual(ctx.faults(), { [kept]: 2 });
});

test('reaction: an unreadable fault list on start is replaced by an empty one', () => {
    const ctx = load({ [FAULTS]: 'not json' });
    assert.deepEqual(ctx.faults(), {});
});

// on then off within the 15 s check (2026-12-14 07:15: 8 s apart): the first check found the lamp off,
// reported "reagiert nicht", and the second check reported "wieder ok" seconds later, although the lamp
// followed both presses. Only the latest press on a lamp is checked.
// every fault list the script publishes; Diagnose alerts on each one, so a fault that is gone again
// seconds later still sends "reagiert nicht" and "wieder ok"
function recordFaults(ctx) {
    const published = [];
    const setState = ctx.setState;
    ctx.setState = (id, val, ack) => {
        if (id === FAULTS) published.push(JSON.parse(val));
        setState(id, val, ack);
    };
    return published;
}

test('reaction: on and off again before the check publishes no fault when the lamp followed both', () => {
    const light = LIGHTS[0];
    const ctx = load(reachable(light.lamp));
    const published = recordFaults(ctx);
    ctx.fire(light.button + '.2.' + light.press);
    ctx.confirm(light.lamp + '.on', true);
    ctx.fire(light.button + '.1.' + light.press);
    ctx.confirm(light.lamp + '.on', false);
    ctx.elapse();
    assert.ok(published.every((f) => Object.keys(f).length === 0), JSON.stringify(published));
});

test('reaction: a lamp that ignored the last of two quick presses is still a fault', () => {
    const light = LIGHTS[0];
    const ctx = load(reachable(light.lamp));
    ctx.fire(light.button + '.2.' + light.press);
    ctx.confirm(light.lamp + '.on', true);
    ctx.fire(light.button + '.1.' + light.press);
    ctx.confirm(light.lamp + '.on', true);
    ctx.elapse();
    assert.deepEqual(Object.keys(ctx.faults()), [light.name]);
});

test('reaction: a quick press on another lamp does not cancel the first lamp\'s check', () => {
    const first = LIGHTS[0], other = LIGHTS.find((l) => l.lamp !== first.lamp);
    const ctx = load(Object.assign(reachable(first.lamp), reachable(other.lamp)));
    ctx.fire(first.button + '.2.' + first.press);
    ctx.fire(other.button + '.2.' + other.press);
    ctx.confirm(other.lamp + '.on', true);
    ctx.elapse();
    assert.deepEqual(Object.keys(ctx.faults()), [first.name]);
});
