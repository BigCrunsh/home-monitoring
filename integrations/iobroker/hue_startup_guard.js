// ioBroker JavaScript: switches the non-Hue lamps on the Hue bridge back off when they come up on by
// themselves after the bridge restarts or the power returns. The Hue lamps restore their last state
// (startup mode "powerfail", set 2026-09-26); these IKEA/Tuya lamps reject that setting and power up on.
// On 2026-10-27 14:18 a bridge firmware update left Carlottas Deckenlampe on for 19 h with nobody home.
//
// A bridge reconnect opens the window for every guarded lamp. A lamp's own return from no power opens it
// only for the lamps in POWER_CUT_LAMPS: Vitrine and Flurlampe hang off switched sockets, and powering
// them up there is meant to switch them on. On 2026-12-04 08:28 a power cut hit only that lamp, no bridge
// restarted, and it stayed on.

var BRIDGE = 'hue.0.info.connection';
var GUARDED_LAMPS = [
    'hue.0.Carlottas_Deckenlampe.on',   // IKEA FLOALT
    'hue.0.Vitrinenlicht.on',           // IKEA TRADFRI driver
    'hue.0.Flurlampe.on',               // IKEA FLOALT
    'hue.0.Wohnzimmertischlampe.on'     // Tuya TS0502B
];
var POWER_CUT_LAMPS = ['hue.0.Carlottas_Deckenlampe'];
// the lamps report in within a minute of the reconnect (2026-10-27: 3 s); a deliberate switch-on this
// close to a bridge restart is rare enough to lose
var WINDOW_MS = 3 * 60 * 1000;

// starting after a Pi reboot, the reconnect may already have happened: its last change is the reconnect
var bridge = getState(BRIDGE);
var reconnectedAt = bridge && bridge.val === true ? bridge.lc : 0;

on({ id: BRIDGE, change: 'ne', ack: true }, function (obj) {
    if (obj.state.val === true) reconnectedAt = Date.now();
});

var poweredAt = {};
function switchOff(id, reason) {
    console.log('[hue_startup_guard] ' + id + ' came up on after ' + reason + ', switching it off');
    setState(id, false);
}

GUARDED_LAMPS.forEach(function (id) {
    on({ id: id, change: 'ne', ack: true }, function (obj) {
        if (obj.state.val !== true || obj.oldState.val !== false) return;
        if (Date.now() - reconnectedAt <= WINDOW_MS) switchOff(id, 'the bridge reconnected');
        else if (Date.now() - (poweredAt[id] || 0) <= WINDOW_MS) switchOff(id, 'its power returned');
    });
});

// the bridge keeps reporting the last state while the lamp has no power, so a lamp that was on before
// the cut comes back already reading on: no on-change follows, it has to be switched off right here
POWER_CUT_LAMPS.forEach(function (lamp) {
    on({ id: lamp + '.reachable', change: 'ne', ack: true }, function (obj) {
        if (obj.state.val !== true) return;
        poweredAt[lamp + '.on'] = Date.now();
        var s = getState(lamp + '.on');
        if (s && s.val === true) switchOff(lamp + '.on', 'its power returned');
    });
});

console.log('[hue_startup_guard] initialized');
