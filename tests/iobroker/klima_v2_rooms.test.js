// Wetter tab room list (klima_v2.js). Each room's 24 h curve comes from InfluxDB. Netatmo's own module
// names are not unique — the Studio and the Bungalow Lübkowsee base stations are both still called
// "Weather Station" — so the curve must be looked up by the module's hardware address (device_id),
// which the ioBroker path already carries. These tests run the real script against stubbed states.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const LUEB = 'netatmo.0.6ac096020a296fac710a1287.70-ee-50-c3-9e-84';
const STUDIO = 'netatmo.0.6a48fde5178fa8d8cd09bd27.70-ee-50-c2-86-aa';

// curves[device_id] = hourly means the stubbed InfluxDB returns for that device
function loadKlima(curves) {
    const queries = [];
    const ctx = {
        console: { log() {} },
        getState: () => null, existsState: () => false,
        setState() {}, createState() {}, on() {}, schedule() {}, setTimeout() {},
        sendTo: (inst, cmd, q, cb) => {
            queries.push(q);
            const id = (q.match(/device_id='([^']+)'/) || [])[1];
            const vals = (curves || {})[id] || [];
            cb({ result: [vals.map((m) => ({ m }))] });
        }
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'klima_v2.js'), 'utf8'), ctx);
    ctx.queries = queries;
    return ctx;
}

// two indoor modules (bath, bedroom) joined the bungalow station on 2026-12-14 (owner)
const LUEB_BATH = LUEB + '.03-00-00-10-7a-2c', LUEB_BEDROOM = LUEB + '.03-00-00-10-a7-34';
const LUEB_OUT = LUEB + '.02-00-00-c3-99-18', TERRACE = STUDIO + '.02-00-00-c2-7e-7c';
const plain = (v) => JSON.parse(JSON.stringify(v));

// ten equal rows under "Räume" mixed two places, and two of them are outdoors (owner, 2026-12-31)
test('groups: each place has its own list, the outdoor modules are apart from the rooms', () => {
    const groups = plain(loadKlima().GROUPS);
    assert.deepEqual(groups.map((g) => g.title), ['Berlin', 'Lübkowsee', 'Draußen']);
    assert.deepEqual(groups[1].rooms.map((r) => r[1]), [LUEB, LUEB_BATH, LUEB_BEDROOM]);
    assert.deepEqual(groups[2].rooms.map((r) => r[1]), [TERRACE, LUEB_OUT]);
});

test('groups: every module is in exactly one group', () => {
    const ctx = loadKlima();
    const modules = plain(ctx.ROOMS).map((r) => r[1]);
    assert.equal(modules.length, 10);
    assert.equal(new Set(modules).size, 10);
});

test('groups: Berlin fills the middle column, the other two share the right one with the garden', () => {
    const ctx = loadKlima();
    const titles = (h) => [...h.matchAll(/<div class="card-h"><span>([^<]+)</g)].map((m) => m[1]);
    assert.deepEqual(titles(ctx.buildMid()), ['Berlin']);
    assert.deepEqual(titles(ctx.buildRight()), ['Lübkowsee', 'Draußen']);
    assert.doesNotMatch(ctx.buildMid() + ctx.buildRight(), />Räume</);
});

test('curves: the two new bungalow rooms are queried by their own hardware addresses', () => {
    const ctx = loadKlima();
    ctx.fetchSparks();
    assert.ok(ctx.queries.some((q) => q.includes("device_id='03:00:00:10:7a:2c'")));
    assert.ok(ctx.queries.some((q) => q.includes("device_id='03:00:00:10:a7:34'")));
});

test('rooms: a new bungalow room without any reading yet shows dashes, never NaN or null', () => {
    const ctx = loadKlima();
    const html = ctx.buildRoom('Bad', LUEB_BATH);
    assert.doesNotMatch(html, /NaN|null|undefined/);
    assert.match(html, /–/);
});

// an outdoor-module row: no CO₂; pressure + trend come from the base station
function outdoorRow(base) {
    const out = LUEB + '.02-00-00-c3-99-18';
    const s = Object.assign({
        [out + '.Temperature.Temperature']: 10.3, [out + '.Humidity.Humidity']: 75,
        [out + '.LastUpdate']: new Date().toString(), [LUEB + '.Pressure.Pressure']: 1026.8
    }, base || {});
    const ctx = loadKlima();
    ctx.getState = (id) => (id in s ? { val: s[id] } : null);
    ctx.existsState = (id) => id in s;
    const html = ctx.buildRoom('Lübkowsee', out);
    return { ctx, env: html.slice(html.indexOf('class="env"'), html.indexOf('class="temp')) };
}

test('rooms: an outdoor row shows its base station pressure above humidity, coloured by trend', () => {
    const { ctx, env } = outdoorRow({ [LUEB + '.Pressure.PressureTrend']: 'up' });
    assert.match(env, new RegExp('<circle cx="12" cy="12" r="8.5"/>.*color:' + ctx.VC_PAL.good + '">1027</span>'));
    assert.doesNotMatch(env, /mbar/, 'the gauge icon carries the unit, as on the Übersicht tiles');
    assert.doesNotMatch(env, /[↑↓→]/);
    assert.ok(env.indexOf('>1027<') < env.indexOf('>75<'), 'pressure line comes before humidity');
});

test('rooms: stable pressure on an outdoor row stays plain white text', () => {
    const { ctx, env } = outdoorRow({ [LUEB + '.Pressure.PressureTrend']: 'stable' });
    assert.match(env, new RegExp('color:' + ctx.VC_PAL.text + '">1027<'));
});

test('rooms: an outdoor row without a base pressure reading shows a dash', () => {
    const { env } = outdoorRow({ [LUEB + '.Pressure.Pressure']: undefined });
    assert.doesNotMatch(env, /mbar/);
    assert.match(env, />–</);
});

test('rooms: an indoor row shows CO₂ above humidity, never pressure', () => {
    const s = {
        [LUEB + '.Temperature.Temperature']: 21.8, [LUEB + '.Humidity.Humidity']: 58, [LUEB + '.CO2.CO2']: 479,
        [LUEB + '.Pressure.Pressure']: 1026.8, [LUEB + '.LastUpdate']: new Date().toString()
    };
    const ctx = loadKlima();
    ctx.getState = (id) => (id in s ? { val: s[id] } : null);
    ctx.existsState = (id) => id in s;
    const html = ctx.buildRoom('Bungalow', LUEB);
    assert.doesNotMatch(html, /mbar/);
    assert.ok(html.indexOf('>479<') < html.indexOf('>58<'), 'CO₂ line comes before humidity');
});

test('curves: each room is queried by the hardware address in its module path', () => {
    const ctx = loadKlima();
    ctx.fetchSparks();
    assert.ok(ctx.queries.some((q) => q.includes("device_id='70:ee:50:c3:9e:84'")));
    assert.ok(ctx.queries.some((q) => q.includes("device_id='02:00:00:c3:99:18'")));
});

test('curves: Studio and Bungalow (both "Weather Station") keep separate curves', () => {
    const ctx = loadKlima({ '70:ee:50:c2:86:aa': [24, 25], '70:ee:50:c3:9e:84': [17, 21] });
    ctx.fetchSparks();
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.SPARK[ctx.deviceId(STUDIO)])), [24, 25]);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.SPARK[ctx.deviceId(LUEB)])), [17, 21]);
    assert.ok(ctx.queries.every((q) => !q.includes('module_name')), 'no query may key on the ambiguous name');
});

test('curves: the hero outdoor curve is fetched by the outdoor module address too', () => {
    const ctx = loadKlima();
    ctx.fetchSparks();
    assert.ok(ctx.queries.some((q) => q.includes("device_id='02:00:00:32:ae:a4'")));
});

test('curves: a device with fewer than two points gets no curve', () => {
    const ctx = loadKlima({ '70:ee:50:c3:9e:84': [21] });
    ctx.fetchSparks();
    assert.equal(ctx.SPARK[ctx.deviceId(LUEB)], undefined);
});

// every curve used to fill its height, so half a degree looked like five (owner, 2026-12-31)
const heights = (h) => [...h.matchAll(/<svg class="curve"[^>]*>(.*?)<\/svg>/g)].map((m) => {
    const ys = [...m[1].matchAll(/y[12]="([\d.]+)"/g)].map((y) => Number(y[1]));
    return Math.max(...ys) - Math.min(...ys);
});

test('curves: rooms of one group share a scale, so a bigger swing draws a taller curve', () => {
    const ctx = loadKlima({ '70:ee:50:c3:9e:84': [16, 20], '03:00:00:10:7a:2c': [18, 19] });
    ctx.fetchSparks();
    const [swing4, swing1] = heights(ctx.buildRight());
    assert.ok(Math.abs(swing4 / swing1 - 4) < 0.1, swing4 + ' vs ' + swing1);
});

test('curves: sensor noise stays flat instead of being blown up to full height', () => {
    const ctx = loadKlima({ '70:ee:50:c3:9e:84': [18, 18.1], '03:00:00:10:7a:2c': [18, 18.1] });
    ctx.fetchSparks();
    heights(ctx.buildRight()).forEach((h) => assert.ok(h < 1.5, 'curve is ' + h + ' px tall'));
});

test('curves: the card says how many degrees the curve height stands for', () => {
    const ctx = loadKlima({ '70:ee:50:c3:9e:84': [16, 20.2] });
    ctx.fetchSparks();
    assert.match(ctx.buildRight(), />24 h · Kurvenhöhe 5 °C</);
});

test('curves: without any curve the card claims no scale', () => {
    assert.doesNotMatch(loadKlima().buildMid(), /Kurvenhöhe/);
});

test('rooms: an outdoor module never reads its non-existent CO₂ state (ioBroker warns on every read)', () => {
    const ctx = loadKlima();
    const reads = [];
    ctx.getState = (id) => { reads.push(id); return null; };
    ctx.buildRoom('Bungalow außen', LUEB + '.02-00-00-c3-99-18');
    assert.ok(!reads.some((id) => id.endsWith('.CO2.CO2')), 'read CO₂ although the state does not exist');
});
