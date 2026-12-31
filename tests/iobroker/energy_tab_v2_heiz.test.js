// Energie tab Heizung (energy_tab_v2.js buildHeiz). The card moves out of the right column into the
// strip beside the nav (766 × 87) — the same place the Overview tab keeps its HAUS ribbon — so the
// Kosten card can grow. Both circuits sit side by side on one line.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const IOB = path.join(__dirname, '..', '..', 'integrations', 'iobroker');
const S = 'javascript.0.sam_digital.';
const AMBER = '#F1BE3D', MUTED = '#8A8A8A';

function load(sam) {
    const st = {};
    Object.keys(sam).forEach((k) => { st[S + k] = { val: sam[k], ts: Date.now() }; });
    const ctx = {
        console: { log() {}, warn() {}, error() {} },
        getState: (id) => st[id] || null, existsState: (id) => id in st,
        setState() {}, createState() {}, on() {}, schedule() {}, setTimeout() {}, log() {}, sendTo() {}
    };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'vis_card.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(IOB, 'energy_tab_v2.js'), 'utf8'), ctx);
    return ctx;
}
const RUNNING = {
    heating_valve_signal: 23, hotwater_valve_signal: 0, heating_flow_temperature: 36.6,
    heating_return_temperature: 34.9, hotwater_storage_temperature: 56.5
};
function circuit(h, name) {
    const i = h.indexOf('>' + name + '<');
    assert.ok(i >= 0, 'circuit not found: ' + name);
    const next = h.indexOf('class="hz"', i);
    return h.slice(i, next > 0 ? next : undefined);
}

// owner review 2026-10-31: side by side looked sparse — the circuits now stack, one per line
test('heizung: the ribbon is 766 × 87 with the two circuits stacked', () => {
    const h = load(RUNNING).buildHeiz();
    assert.match(h, /^<svg[^>]*width="766" height="87"/);
    assert.match(h, /class="hzcol"/);
    assert.doesNotMatch(h, /class="hzrow"/);
    assert.ok(h.indexOf('>Heizkreis<') < h.indexOf('>Warmwasser<'));
});

// valve positions say little in daily life; the temperatures lead, the valve explains them (owner, 2026-12-31)
test('heizung: the temperatures are the main figures, each with its name', () => {
    const h = load(RUNNING).buildHeiz();
    assert.match(circuit(h, 'Heizkreis'), /class="hbig">36,6<[\s\S]*Vorlauf[\s\S]*34,9°[\s\S]*Rücklauf/);
    assert.match(circuit(h, 'Warmwasser'), /class="hbig">56,5<[\s\S]*Speicher/);
    assert.doesNotMatch(h, /Heizung · Ventil/);
});

test('heizung: an open valve reads "läuft" in amber, a closed one "aus" in grey', () => {
    const h = load(RUNNING).buildHeiz();
    assert.match(circuit(h, 'Heizkreis'), new RegExp('color:' + AMBER + '">läuft<'));
    assert.match(circuit(h, 'Heizkreis'), /Ventil 23 %/);
    assert.match(circuit(h, 'Warmwasser'), new RegExp('color:' + MUTED + '">aus<'));
    assert.match(circuit(h, 'Warmwasser'), /Ventil 0 %/);
});

test('heizung: missing readings show dashes and claim no state', () => {
    const h = load({}).buildHeiz();
    assert.match(circuit(h, 'Heizkreis'), /Ventil – %/);
    assert.doesNotMatch(h, /NaN|undefined|läuft|>aus</);
});
