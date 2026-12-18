// Front door opener on the Übersicht (vis-views.json): the first tap arms (javascript.0.tuer_arm), the
// second, only visible while armed, writes the HmIP-DLD lock target. LOCK_TARGET_LEVEL is a number
// (0 LOCKED, 1 UNLOCKED, 2 OPEN); the overlay wrote the text 'OPEN', ioBroker refused the type and the
// door only unlocked without pulling the latch (owner, 2026-12-18).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const VIEWS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'integrations', 'iobroker', 'vis', 'main', 'vis-views.json'), 'utf8'));
const LOCK_TARGET = 'hm-rpc.1.002A226996B89C.1.LOCK_TARGET_LEVEL';
const allWidgets = () => Object.values(VIEWS).filter((v) => v && v.widgets).flatMap((v) => Object.values(v.widgets));

test('door: the confirm tap writes OPEN as the number 2', () => {
    const d = VIEWS.Main.widgets.wov_tuer_cmt.data;
    assert.equal(d.oid, LOCK_TARGET);
    assert.equal(d.iValueTrue, '2');
    assert.equal(d.iValueFalse, '2');
});

test('door: no overlay anywhere writes text into the lock target', () => {
    const writers = allWidgets().filter((w) => w.data && w.data.oid === LOCK_TARGET);
    assert.ok(writers.length > 0);
    writers.forEach((w) => {
        assert.match(String(w.data.iValueTrue), /^[0-2]$/);
        assert.match(String(w.data.iValueFalse), /^[0-2]$/);
    });
});

test('door: the confirm tap only shows while the opener is armed', () => {
    const d = VIEWS.Main.widgets.wov_tuer_cmt.data;
    assert.equal(d['visibility-oid'], 'javascript.0.tuer_arm');
    assert.equal(d['visibility-cond'], '==');
    assert.equal(d['visibility-val'], 'true');
});
