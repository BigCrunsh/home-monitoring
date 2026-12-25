// ioBroker JavaScript: Diagnose tab ("Neu" design system) — answers one question:
// "Is every data source live, and is the Pi healthy?" Calm when all-green, lights up on staleness.
// Same .mv2 token block + components as main_v2.js / klima_v2.js.
//
//   diag_summary (4,4)   1170x72  — overall verdict + Stand
//   diag_left    (4,84)   392x596 — DATENQUELLEN: per-source age + freshness verdict (primary)
//   diag_mid     (408,84) 377x596 — SYSTEM · Pi: CPU / Last / RAM / Disk / Uptime + BACKUP card
//   diag_right   (797,84) 377x596 — ADAPTER: alive/connected dots + GERÄTE health sweep
//                                    (HomeMatic, Netatmo modules, Hue battery remotes)

var CSS_BASE = `
@import url('https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap');
.mv2{
  --bg:#0d0e12; --surface:#15161c; --inset:#1c1f28; --border:#262a33;
  --text:#CCCCCC; --muted:#8A8A8A; --mute:#7F8A99;
  --green:#b5fb5b; --amber:#F1BE3D; --blue:#5080AC; --red:#A00629;
  --green-16:rgba(181,251,91,.16); --amber-16:rgba(241,190,61,.16); --blue-16:rgba(80,128,172,.16); --red-16:rgba(160,6,41,.22); --muted-16:rgba(138,138,138,.16);
  --s1:4px; --s2:8px; --s3:12px; --s4:16px; --s5:20px; --s6:24px;
  --r2:14px; --r3:10px;
  --t-hero:48px; --t-metric:27px; --t-sub:18px; --t-label:14px; --t-cap:12px;
  box-sizing:border-box; background:var(--bg);
  font-family:'Figtree',system-ui,sans-serif; color:var(--text);
  -webkit-font-smoothing:antialiased; font-variant-numeric:tabular-nums;
}
.mv2.sumw{width:1170px; height:72px}
.mv2.dlw{width:392px; height:596px}
.mv2.dmw{width:377px; height:691px}
.mv2.drw{width:377px; height:691px}
.mv2 *{margin:0; padding:0; box-sizing:border-box}
.mv2 .u{font-size:12px; color:var(--muted); font-weight:500; margin-left:.1em}
.mv2 .card{background:var(--surface); border:1px solid var(--border); border-radius:var(--r2); padding:var(--s3) var(--s4); height:100%; overflow:hidden; display:flex; flex-direction:column}
.mv2 .card-h{font-size:var(--t-label); font-weight:700; letter-spacing:.06em; color:var(--muted); text-transform:uppercase; padding-bottom:var(--s2); margin-bottom:var(--s2); border-bottom:1px solid var(--border); flex:none}

/* SUMMARY band */
.mv2 .sum{display:flex; align-items:center; gap:var(--s4); height:100%}
.mv2 .sum .dot{width:16px; height:16px; border-radius:50%; flex:none}
.mv2 .sum .txt{font-size:26px; font-weight:600}
.mv2 .sum .stand{margin-left:auto; font-size:var(--t-cap); color:var(--mute)}

/* DATENQUELLEN + ADAPTER rows */
.mv2 .rows{flex:1; display:flex; flex-direction:column; gap:6px}
.mv2 .drow{display:grid; grid-template-columns:auto 1fr auto; gap:var(--s3); align-items:center; background:var(--bg); border-radius:var(--r3); padding:7px var(--s3)}
.mv2 .drow .dot{width:10px; height:10px; border-radius:50%; flex:none}
.mv2 .drow .nm{font-size:var(--t-sub); font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
.mv2 .drow .ag{font-size:var(--t-label); font-weight:600; white-space:nowrap}
.mv2 .drow .sub{font-size:var(--t-cap); color:var(--mute)}
.mv2 .rows.dense{gap:4px}
.mv2 .rows.dense .drow{padding:5px var(--s3)}
.mv2 .rows.spread{justify-content:space-evenly}

/* SYSTEM bars */
.mv2 .sys{flex:1; display:flex; flex-direction:column; justify-content:space-evenly}
.mv2 .srow .top{display:flex; align-items:baseline; justify-content:space-between; margin-bottom:5px}
.mv2 .srow .l{font-size:var(--t-label); color:var(--muted)}
.mv2 .srow .v{font-size:var(--t-metric); font-weight:600}
.mv2 .track{height:7px; border-radius:4px; background:var(--inset); overflow:hidden}
.mv2 .fill{height:7px; border-radius:4px; min-width:3px; display:block}
.mv2 .srow.plain{display:flex; align-items:baseline; justify-content:space-between}
.mv2 .srow .v.txt{font-size:var(--t-sub)}

/* mid column stacks two cards (System · Pi fills, Backup keeps its natural height) */
.mv2 .mcol{height:100%; display:flex; flex-direction:column; gap:8px}
.mv2 .mcol .card{height:auto}
.mv2 .mcol .card.grow{flex:1}
`;

var GREEN = VC_PAL.good, AMBER = VC_PAL.warn, BLUE = VC_PAL.cold, RED = VC_PAL.alarm, LBL = VC_PAL.muted, TEXT = VC_PAL.text;
var NB = 'netatmo.0.5eafe7e5e6268b245ee4d8ae.70-ee-50-32-c3-4c';
var NB2 = 'netatmo.0.6a48fde5178fa8d8cd09bd27.70-ee-50-c2-86-aa';   // Studio base station
var NB3 = 'netatmo.0.6ac096020a296fac710a1287.70-ee-50-c3-9e-84';   // Bungalow Lübkowsee base station
var GVALVE = 'smartgarden.0.LOCATION_28b39c94-2D8503-2D4ee7-2D8a95-2D7c5a0f50a8d7.DEVICE_b193e1f6-2Db1bc-2D4488-2D9f9d-2Deabf9771e46c.SERVICE_VALVE_b193e1f6-2Db1bc-2D4488-2D9f9d-2Deabf9771e46c';
var HOST = 'system.host.raspberrypi';
var PI_CORES = 4;   // load average at the core count = fully busy
var REGA_UP_ID = 'hm-rega.0.info.ccuRegaUp';
// The Maxxisun's only meter (its CCU V2 opens no interface). It reports every 7-13 s while feeding
// and at least every 2 min when idle; silent this long, the energy model has been counting the
// Maxxisun as 0 W without any visible sign.
var MAXXI_PLUG = 'mqtt.0.shellyplugsg3-48f6eeb7af98.status.switch:0', MAXXI_SILENT_MS = 15 * 60000;

// [label, state id, fresh<=sec (green), amber<=sec] — age from the state's last-write ts
var SOURCES = [
    ['SolarEdge', 'javascript.0.solaredge_modbus_production', 60, 300],
    ['Shelly 3EM', 'javascript.0.mqtt_shelly.total_act_power', 60, 300],
    ['SAM Heizung', 'javascript.0.sam_digital.heating_flow_temperature', 300, 900],
    ['Netatmo', NB + '.Temperature.Temperature', 900, 1800],
    ['Netatmo Studio', NB2 + '.Temperature.Temperature', 900, 1800],
    ['Netatmo Lübkowsee', NB3 + '.Temperature.Temperature', 900, 1800],
    ['Tibber Preis', 'javascript.0.tibber_states.energy_price_euro', 4200, 10800],
    ['Tankstelle', 'tankerkoenig.0.stations.1.diesel.feed', 3600, 21600],
    ['Gardena', GVALVE + '-3A1.activity_value', 21600, 86400],
    ['Kalender', 'ical.0.data.table', 86400, 172800]
];
// [label, adapter instance]
var ADAPTERS = [
    ['Netatmo', 'netatmo.0'], ['InfluxDB', 'influxdb.0'], ['JavaScript', 'javascript.0'],
    ['MQTT · Shelly', 'mqtt.0'], ['Gardena', 'smartgarden.0'], ['daswetter', 'daswetter.0'],
    ['Hue', 'hue.0'], ['Homematic', 'hm-rpc.1'], ['vis-2', 'vis-2.0']
];

function sNum(id) { var s = getState(id); return (s && typeof s.val === 'number') ? s.val : null; }
// schedule-mode adapters (daswetter) have no .connected; getState on a missing id logs a warning
function sBool(id) { if (!existsState(id)) return null; var s = getState(id); return s ? !!s.val : null; }
// adapter health that understands schedule-mode adapters (alive=false between runs is normal)
function adapterHealth(inst) {
    var obj = getObject('system.adapter.' + inst);
    var c = (obj && obj.common) || {};
    var alive = sBool('system.adapter.' + inst + '.alive');
    var conn = sBool('system.adapter.' + inst + '.connected');
    if (c.enabled === false) return { col: RED, st: 'deaktiviert' };
    if (c.mode === 'schedule') return alive ? { col: GREEN, st: 'läuft' } : { col: GREEN, st: 'nach Zeitplan' };
    // daemon
    if (alive === false) return { col: RED, st: 'offline' };
    if (conn === false) return { col: AMBER, st: 'verbindet…' };
    return { col: GREEN, st: 'ok' };
}
function ageOf(id) { var s = getState(id); if (!s || !s.ts) return null; return Math.max(0, Math.round((Date.now() - s.ts) / 1000)); }
var comma = vcComma;
var esc = vcEsc;
function fmtAge(sec) {
    if (sec == null) return '–';
    if (sec < 60) return sec + ' s';
    if (sec < 3600) return Math.round(sec / 60) + ' min';
    if (sec < 86400) return Math.round(sec / 3600) + ' h';
    return Math.round(sec / 86400) + ' d';
}
function freshCol(sec, fresh, amber) { return sec == null ? RED : (sec <= fresh ? GREEN : (sec <= amber ? AMBER : RED)); }
function dot(col) { return '<span class="dot" style="background:' + col + '"></span>'; }
function bar(frac, col) {
    var p = (Math.max(0, Math.min(1, frac || 0)) * 100).toFixed(1);
    return '<div class="track"><span class="fill" style="width:' + p + '%;background:' + col + '"></span></div>';
}
function fo(cls, w, h, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">'
        + '<foreignObject width="' + w + '" height="' + h + '">'
        + '<div xmlns="http://www.w3.org/1999/xhtml" class="mv2 ' + cls + '">'
        + '<style>' + CSS_BASE + '</style>' + body + '</div></foreignObject></svg>';
}

// ===== SUMMARY =====
// The tab's verdict: source/adapter problems and device problems (the Geräte card), worst first.
function countOf(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
function buildSummary(devices) {
    var red = 0, amber = 0;
    SOURCES.forEach(function (s) {
        var c = freshCol(ageOf(s[1]), s[2], s[3]);
        if (c === RED) red++; else if (c === AMBER) amber++;
    });
    ADAPTERS.forEach(function (a) {
        var hc = adapterHealth(a[1]).col;
        if (hc === RED) red++; else if (hc === AMBER) amber++;
    });
    var devRed = devices.filter(function (i) { return i.col === RED; }).length;
    var devAmber = devices.length - devRed;
    var parts = [];
    if (red) parts.push(countOf(red, 'Quelle offline', 'Quellen offline'));
    if (devRed) parts.push(countOf(devRed, 'Gerät offline', 'Geräte offline'));
    if (amber) parts.push(countOf(amber, 'Quelle veraltet', 'Quellen veraltet'));
    if (devAmber) parts.push(countOf(devAmber, 'Gerät prüfen', 'Geräte prüfen'));
    var col = (red || devRed) ? RED : ((amber || devAmber) ? AMBER : GREEN);
    var txt = parts.length ? parts.join(' · ') : 'Alle Quellen und Geräte ok';
    var now = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
    return '<div class="card"><div class="sum">' + dot(col)
        + '<span class="txt" style="color:' + col + '">' + txt + '</span>'
        + '<span class="stand">Stand ' + now + ' Uhr</span></div></div>';
}

// ===== DATENQUELLEN =====
function buildSources() {
    var h = '<div class="card"><div class="card-h">Datenquellen</div><div class="rows">';
    SOURCES.forEach(function (s) {
        var age = ageOf(s[1]), col = freshCol(age, s[2], s[3]);
        h += '<div class="drow">' + dot(col)
            + '<span class="nm">' + esc(s[0]) + '</span>'
            + '<span class="ag" style="color:' + col + '">' + fmtAge(age) + '</span></div>';
    });
    return h + '</div></div>';
}

// ===== SYSTEM · Pi =====
function buildSystem() {
    var cpu = sNum(HOST + '.cpu'), load = sNum(HOST + '.load');
    var freem = sNum(HOST + '.freemem'), disk = sNum(HOST + '.diskFree'), up = sNum(HOST + '.uptime');
    var cpuCol = cpu == null ? LBL : (cpu < 50 ? GREEN : cpu < 80 ? AMBER : RED);
    var loadCol = load == null ? LBL : (load < 2 ? GREEN : load < 4 ? AMBER : RED);
    // freemem/diskFree are MB; low = bad
    var freeGB = freem != null ? freem / 1024 : null, diskGB = disk != null ? disk / 1024 : null;
    var memCol = freeGB == null ? LBL : (freeGB > 0.4 ? GREEN : freeGB > 0.15 ? AMBER : RED);
    var diskCol = diskGB == null ? LBL : (diskGB > 3 ? GREEN : diskGB > 1 ? AMBER : RED);
    var upTxt = up == null ? '–' : (up < 86400 ? Math.round(up / 3600) + ' h' : Math.round(up / 86400) + ' d');
    // bars show the USED share of each capacity, like CPU: a full bar means tight. Host .mem is the
    // used-RAM percentage; a missing total gets no bar rather than a guessed one.
    var memUsed = sNum(HOST + '.mem'), diskSize = sNum(HOST + '.diskSize');
    var loadFrac = load != null ? Math.min(1, load / PI_CORES) : null;
    var memFrac = memUsed != null ? memUsed / 100 : null;
    var diskFrac = disk != null && diskSize ? 1 - disk / diskSize : null;

    var h = '<div class="card"><div class="card-h">System · Pi</div><div class="sys">';
    h += barRow('CPU', cpu != null ? Math.round(cpu) : '–', '%', cpuCol, cpu != null ? cpu / 100 : null);
    h += barRow('Last (1 min)', comma(load, 2), '', loadCol, loadFrac);
    h += barRow('RAM frei', freeGB != null ? comma(freeGB, 1) : '–', 'GB', memCol, memFrac);
    h += barRow('Disk frei', diskGB != null ? comma(diskGB, 1) : '–', 'GB', diskCol, diskFrac);
    h += '<div class="srow plain"><span class="l">Uptime</span><span class="v">' + upTxt + '</span></div>';
    h += '<div class="srow plain"><span class="l">Stromausfall</span><span class="v txt">' + esc(lastOutageText()) + '</span></div>';
    return h + '</div></div>';
}
// written by power_outage.js as {start, end} in ms
var LAST_OUTAGE_ID = 'javascript.0.power.last_outage';
function lastOutageText() {
    var o = null;
    if (existsState(LAST_OUTAGE_ID)) {
        try { o = JSON.parse(getState(LAST_OUTAGE_ID).val); } catch (e) { /* none recorded yet */ }
    }
    if (!o || !o.start || !o.end) return 'keiner erfasst';
    var berlin = { timeZone: 'Europe/Berlin' };
    var day = new Date(o.start).toLocaleDateString('de-DE', Object.assign({ day: '2-digit', month: '2-digit' }, berlin));
    var time = new Date(o.start).toLocaleTimeString('de-DE', Object.assign({ hour: '2-digit', minute: '2-digit' }, berlin));
    return day + ' ' + time + ' · ' + outageLength(o.end - o.start);
}
function outageLength(ms) {
    if (ms < 60000) return '< 1 min';
    var min = Math.round(ms / 60000);
    if (min < 60) return min + ' min';
    return Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '');
}
function barRow(label, value, unit, col, frac) {
    return '<div class="srow"><div class="top"><span class="l">' + label + '</span><span class="v" style="color:' + col + '">'
        + value + (unit ? '<span class="u">' + unit + '</span>' : '') + '</span></div>'
        + (frac != null ? bar(frac, col) : '') + '</div>';
}

// ===== BACKUP =====
// One row per backup in the chain: the backitup app backup (its own states), and the two
// filesystem markers bridged into states by deps/general/bin/export_backup_states.sh.
// Thresholds follow conf/healthcheck.json (SLA 1560 min): green within 26 h, amber to 48 h.
var BK_FRESH = 26 * 3600, BK_AMBER = 48 * 3600;
function epochAge(id) {
    var s = getState(id);
    var ts = s && s.val != null ? Number(s.val) : 0;    // exporter may write it as a string
    return ts > 0 ? Math.max(0, Math.round(Date.now() / 1000 - ts)) : null;
}
function backupRows() {
    var rows = [];
    var last = null;
    try { last = JSON.parse(getState('backitup.0.history.json').val)[0]; } catch (e) { /* no history yet */ }
    var age = last && last.timestamp ? Math.max(0, Math.round((Date.now() - last.timestamp) / 1000)) : null;
    var failed = !!(last && last.error && last.error !== 'none');
    rows.push({ nm: 'ioBroker', txt: failed ? 'Fehler' : fmtAge(age), col: failed ? RED : freshCol(age, BK_FRESH, BK_AMBER) });
    [['NAS · Synology', 'javascript.0.backup_nas_ts'], ['InfluxDB-Dump', 'javascript.0.backup_influx_ts']].forEach(function (b) {
        var a = epochAge(b[1]);
        rows.push({ nm: b[0], txt: a == null ? 'nie' : fmtAge(a), col: freshCol(a, BK_FRESH, BK_AMBER) });
    });
    return rows;
}
function buildBackup() {
    var h = '<div class="card"><div class="card-h">Backup</div><div class="rows">';
    backupRows().forEach(function (r) {
        h += '<div class="drow">' + dot(r.col)
            + '<span class="nm">' + esc(r.nm) + '</span>'
            + '<span class="ag" style="color:' + r.col + '">' + r.txt + '</span></div>';
    });
    return h + '</div></div>';
}

// ===== ADAPTER =====
function buildAdapters() {
    var h = '<div class="card"><div class="card-h">Adapter</div><div class="rows spread">';
    ADAPTERS.forEach(function (a) {
        var hh = adapterHealth(a[1]);
        h += '<div class="drow">' + dot(hh.col)
            + '<span class="nm">' + esc(a[0]) + '</span>'
            + '<span class="ag sub" style="color:' + (hh.col === GREEN ? 'var(--mute)' : hh.col) + '">' + hh.st + '</span></div>';
    });
    return h + '</div></div>';
}

// ===== GERÄTE =====
// Health sweep over every hm-rpc device (incl. the 6 wall buttons that have no other display
// presence): UNREACH = offline (red), >36h silent = still (amber), LOW_BAT = battery (amber),
// smoke-chamber degradation (amber).
// Calm when clean — one green count row; offenders get their own rows (worst first, capped).
// The device list is re-enumerated on every refresh ($ selector on channel-0 UNREACH), so it follows
// the CCU: hm-rpc deletes a removed device's objects, but its last state values linger (UNREACH stays
// true) — only devices whose device object still exists are listed.
var HM_DEVICES = [];
// the CCU room (synced by hm-rega) tells which of several same-named devices is meant; it leads the
// label so the row's ellipsis cuts the device name, never the room. Members are usually channels.
function roomOf(dev, rooms) {
    var room = rooms.filter(function (r) {
        return (r.members || []).some(function (m) { return m === dev || m.indexOf(dev + '.') === 0; });
    })[0];
    if (!room) return '';
    return typeof room.name === 'object' ? room.name.de || room.name.en || '' : String(room.name || '');
}
function enumerateHmDevices() {
    HM_DEVICES = [];
    var rooms = getEnums('rooms');
    $('state[id=hm-rpc.*.0.UNREACH]').each(function (id) {
        var dev = id.replace(/\.0\.UNREACH$/, '');
        var obj = getObject(dev);
        if (!obj) return;
        var name = String((obj.common && obj.common.name) || dev.split('.').pop());
        var room = roomOf(dev, rooms);
        var label = room && name.indexOf(room) < 0 ? room + ' · ' + name : name;
        HM_DEVICES.push({ dev: dev, name: label });
    });
    HM_DEVICES.sort(function (a, b) { return a.name.localeCompare(b.name); });
}
// existsState first: mains-powered plugs have no LOW_BAT, and getState on a missing id logs a warning
// Netatmo modules (outdoor, indoor, rain, wind) hang under a base station: netatmo.0.<home>.<station>.<module>.
// The base stations themselves are watched as Datenquellen; only modules are listed here.
// Modules report every ~10 min — 2 h of silence means a dead battery or lost radio link.
var NETATMO_SILENT_MS = 2 * 3600000, LOW_BAT_PCT = 20;
// Base stations report every ~10 min; silent for an hour they are offline (Studio, 2026-11-08: no
// reading after 14:36 and no message, only a red age on the dashboard).
var NETATMO_STATION_SILENT_MS = 3600000;
// A Hue remote only radios when pressed: the bridge never marks it unreachable and keeps the last battery
// level it heard, so a dead remote just sits at its last value (Claras Fernbedienung: 1 % for 9 days).
// At this level it is as good as dead and counts as red, like an offline device.
var HUE_EMPTY_PCT = 5;
// A lamp switched off at the wall is as unreachable for the bridge as one that lost its pairing; only
// the duration tells them apart (Büro lamp, 2026-11: lit for ~140 days with no bridge connection while
// the Hue app said "on"). A month clears holidays with the wall switches off (owner choice).
var HUE_LAMP_UNREACH_MS = 30 * 86400000;
var STATION_LABELS = {};
STATION_LABELS[NB2] = 'Studio';
STATION_LABELS[NB3] = 'Lübkowsee';
var NETATMO_MODULES = [], HUE_REMOTES = [], HUE_LAMPS = [];
function nameOf(obj, fallback) {
    var n = obj && obj.common && obj.common.name;
    if (n && typeof n === 'object') n = n.de || n.en;
    return String(n || fallback);
}
// a module never named in the Netatmo app is called by its radio address (06:00:00:02:a2:5c)
var NETATMO_TYPE_NAMES = { NAModule1: 'Außenmodul', NAModule2: 'Windmesser', NAModule3: 'Regenmesser', NAModule4: 'Innenmodul' };
function netatmoModuleName(obj, fallback) {
    var name = nameOf(obj, fallback);
    var typeName = obj.native && NETATMO_TYPE_NAMES[obj.native.type];
    return /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(name) && typeName ? typeName : name;
}
// netatmo.0.<home>.<station>.LastUpdate is a base station, one level deeper a module of it. Stations
// carry the name of their Datenquellen row ("Netatmo Studio").
function enumerateBatteryDevices() {
    NETATMO_MODULES = [];
    $('state[id=netatmo.0.*.LastUpdate]').each(function (id) {
        var parts = id.split('.');
        if (parts.length === 5) {
            var base = parts.slice(0, 4).join('.');
            if (!getObject(base)) return;
            NETATMO_MODULES.push({ id: base, silentMs: NETATMO_STATION_SILENT_MS,
                name: STATION_LABELS[base] ? 'Netatmo ' + STATION_LABELS[base] : 'Netatmo' });
            return;
        }
        if (parts.length !== 6) return;
        var mod = parts.slice(0, 5).join('.'), station = parts.slice(0, 4).join('.');
        var obj = getObject(mod);
        if (!obj) return;
        var name = netatmoModuleName(obj, parts[4]);
        NETATMO_MODULES.push({ id: mod, silentMs: NETATMO_SILENT_MS,
            name: STATION_LABELS[station] ? STATION_LABELS[station] + ' · ' + name : name });
    });
    HUE_REMOTES = [];
    $('state[id=hue.0.*.battery]').each(function (id) {
        var dev = id.replace(/\.battery$/, '');
        var obj = getObject(dev);
        if (obj) HUE_REMOTES.push({ id: dev, name: nameOf(obj, dev.split('.').pop()) });
    });
    // remotes and switches (role ZLLSwitch) carry a reachable flag too; only light channels are lamps
    // A lamp renamed in Hue leaves its old object behind with the same bridge light id and a frozen
    // reachable state (2026-12-21: "offline seit 34 Tg" under the old name of a shining lamp). Of the
    // objects sharing a bridge id, the one the adapter updated last is the lamp.
    var newestByBridgeId = {};
    HUE_LAMPS = [];
    $('state[id=hue.0.*.reachable]').each(function (id) {
        if (!existsState(id)) return;   // ghost lamps keep the object without a state
        var dev = id.replace(/\.reachable$/, '');
        var obj = getObject(dev);
        if (!obj || !/^light/.test(String(obj.common && obj.common.role))) return;
        var lamp = { id: dev, name: nameOf(obj, dev.split('.').pop()).trim() };
        var bridgeId = obj.native && obj.native.id;
        if (!bridgeId) { HUE_LAMPS.push(lamp); return; }
        var seen = newestByBridgeId[bridgeId];
        if (!seen || (obj.ts || 0) > seen.ts) newestByBridgeId[bridgeId] = { ts: obj.ts || 0, lamp: lamp };
    });
    Object.keys(newestByBridgeId).forEach(function (bridgeId) { HUE_LAMPS.push(newestByBridgeId[bridgeId].lamp); });
}
// the adapter writes reachable only when it changes, so lc is when the lamp went unreachable
function hueUnreachableMs(lamp) {
    var s = getState(lamp.id + '.reachable');
    return s && s.val === false && s.lc ? Date.now() - s.lc : null;
}
// LastUpdate is the module's own measurement time as a date string; the state ts moves on every poll
function netatmoSilentMs(mod) {
    var s = getState(mod + '.LastUpdate');
    var t = s ? Date.parse(s.val) : NaN;
    return isNaN(t) ? null : Date.now() - t;
}
function sTrue(id) { if (!existsState(id)) return false; var s = getState(id); return !!(s && s.val === true); }
// a device silent for >36h is effectively offline even before the CCU flags UNREACH (dead
// battery, radio loss) — the newest ts/lc across the channel-0 housekeeping states is the
// best "last heard" proxy hm-rpc offers. 36h clears the slowest cyclic-report intervals.
var SILENT_MS = 129600000;
function lastHeardMs(dev) {
    var newest = null;
    ['.0.RSSI_DEVICE', '.0.UNREACH', '.0.LOW_BAT'].forEach(function (suf) {
        if (!existsState(dev + suf)) return;
        var s = getState(dev + suf), t = s ? Math.max(s.ts || 0, s.lc || 0) : 0;
        if (t && (!newest || t > newest)) newest = t;
    });
    return newest ? Date.now() - newest : null;
}
// Gardena soil sensors (smartgarden.0): same ids as klima_v2's SOIL list (scripts share no code).
// They report several times a day all year, so a day of silence means a dead battery or lost link.
// Battery lives on the sibling COMMON service.
var GARDEN_LOC = 'smartgarden.0.LOCATION_28b39c94-2D8503-2D4ee7-2D8a95-2D7c5a0f50a8d7.';
function soilSensor(name, uuid) {
    var dev = GARDEN_LOC + 'DEVICE_' + uuid + '.';
    return { name: 'Boden ' + name, tsId: dev + 'SERVICE_SENSOR_' + uuid + '.soilHumidity_timestamp', batId: dev + 'SERVICE_COMMON_' + uuid + '.batteryLevel_value' };
}
var SOIL_SENSORS = [
    soilSensor('Gemüsebeet', '747c45b4-2Da2d0-2D4eb5-2D84f3-2D38f37e85bdc5'),
    soilSensor('Hochbeet', 'c080e523-2De083-2D49d5-2D98d8-2D004a9a2ed9b1'),
    soilSensor('Dachterrasse', 'daa34269-2D042f-2D4657-2D9a59-2D1e9ca9d1e9c2')
];
var SOIL_SILENT_MS = 24 * 3600000;
function soilSilentMs(sensor) {
    if (!existsState(sensor.tsId)) return null;
    var s = getState(sensor.tsId);
    var t = s ? Date.parse(s.val) : NaN;
    return isNaN(t) ? null : Date.now() - t;
}
// lights that did not react to their wall button, published by kids_room_lights.js (2026-11-20: every
// press reached the CCU, no lamp switched, nobody was told)
var LIGHT_BUTTON_FAULTS_ID = 'javascript.0.light_button_faults';
function lightButtonFaults() {
    if (!existsState(LIGHT_BUTTON_FAULTS_ID)) return [];
    var s = getState(LIGHT_BUTTON_FAULTS_ID);
    try { return Object.keys(JSON.parse((s && s.val) || '{}')); } catch (e) { return []; }
}
function agoShort(ms) { return ms >= 172800000 ? Math.round(ms / 86400000) + ' Tg' : Math.round(ms / 3600000) + ' h'; }
function deviceIssues() {
    var issues = [];
    HM_DEVICES.forEach(function (d) {
        var silent = lastHeardMs(d.dev);
        if (sTrue(d.dev + '.0.UNREACH')) issues.push({ nm: d.name, txt: 'offline', col: RED, rank: 0 });
        else if (silent != null && silent > SILENT_MS) issues.push({ nm: d.name, txt: 'still seit ' + agoShort(silent), col: AMBER, rank: 1 });
        else if (sTrue(d.dev + '.0.LOW_BAT')) issues.push({ nm: d.name, txt: 'Batterie schwach', col: AMBER, rank: 2, battery: { id: d.dev + '.0.OPERATING_VOLTAGE', swapStep: VOLT_SWAP_STEP } });
    });
    // smoke detector chamber degradation — a silent safety fault, not covered by UNREACH/LOW_BAT
    if (sTrue('hm-rpc.1.000A5D89B45113.1.ERROR_DEGRADED_CHAMBER'))
        issues.push({ nm: 'Rauchmelder', txt: 'Kammer prüfen', col: AMBER, rank: 1 });
    // the CCU's program engine (ReGaHSS) can die while radio keeps working: buttons reach the CCU but no
    // program runs, so no light switches. hm-rpc stays connected, so only hm-rega notices.
    if (existsState(REGA_UP_ID) && getState(REGA_UP_ID).val === false)
        issues.push({ nm: 'CCU-Programme', txt: 'offline', col: RED, rank: 0 });
    var maxxiAge = existsState(MAXXI_PLUG) ? ageOf(MAXXI_PLUG) : null;
    if (maxxiAge != null && maxxiAge * 1000 > MAXXI_SILENT_MS)
        issues.push({ nm: 'Maxxisun-Zähler', txt: 'still seit ' + agoShort(maxxiAge * 1000), col: AMBER, rank: 1 });
    NETATMO_MODULES.forEach(function (m) {
        var silent = netatmoSilentMs(m.id);
        var bat = existsState(m.id + '.BatteryStatus') ? sNum(m.id + '.BatteryStatus') : null;   // wind gauge has none
        if (silent != null && silent > m.silentMs) issues.push({ nm: m.name, txt: 'still seit ' + agoShort(silent), col: AMBER, rank: 1, netatmoSilent: true });
        else if (bat != null && bat <= LOW_BAT_PCT) issues.push({ nm: m.name, txt: 'Batterie schwach', col: AMBER, rank: 2, battery: { id: m.id + '.BatteryStatus', swapStep: PCT_SWAP_STEP } });
    });
    HUE_REMOTES.forEach(function (r) {
        var bat = sNum(r.id + '.battery');
        if (bat != null && bat <= HUE_EMPTY_PCT) issues.push({ nm: r.name, txt: 'Batterie leer', col: RED, rank: 0, battery: { id: r.id + '.battery', swapStep: PCT_SWAP_STEP } });
        else if (bat != null && bat <= LOW_BAT_PCT) issues.push({ nm: r.name, txt: 'Batterie schwach', col: AMBER, rank: 2, battery: { id: r.id + '.battery', swapStep: PCT_SWAP_STEP } });
    });
    lightButtonFaults().forEach(function (nm) {
        issues.push({ nm: nm, txt: 'reagiert nicht auf Taster', col: RED, rank: 0 });
    });
    HUE_LAMPS.forEach(function (l) {
        var away = hueUnreachableMs(l);
        if (away != null && away > HUE_LAMP_UNREACH_MS) issues.push({ nm: l.name, txt: 'offline seit ' + agoShort(away), col: AMBER, rank: 1 });
    });
    SOIL_SENSORS.forEach(function (z) {
        var silent = soilSilentMs(z);
        if (silent == null) return;
        var bat = existsState(z.batId) ? sNum(z.batId) : null;
        if (silent > SOIL_SILENT_MS) issues.push({ nm: z.name, txt: 'still seit ' + agoShort(silent), col: AMBER, rank: 1 });
        else if (bat != null && bat <= LOW_BAT_PCT) issues.push({ nm: z.name, txt: 'Batterie schwach', col: AMBER, rank: 2, battery: { id: z.batId, swapStep: PCT_SWAP_STEP } });
    });
    return issues.sort(worstFirst);
}
function worstFirst(a, b) { return a.rank - b.rank || a.nm.localeCompare(b.nm); }
// the card fills the right column below System · Pi down to the nav panel's bottom edge — room for
// 8 dense rows: all issues when they fit, otherwise the 7 worst + a "+n weitere" count.
var DEV_MAX_ROWS = 8;
// finds the devices afresh (new ones appear without a restart) and returns their problems, worst first
function refreshDevices() {
    enumerateHmDevices();
    enumerateBatteryDevices();
    return deviceIssues();
}
function buildDevices(issues) {
    var total = HM_DEVICES.length + NETATMO_MODULES.length + HUE_REMOTES.length + HUE_LAMPS.length
        + SOIL_SENSORS.filter(function (z) { return existsState(z.tsId); }).length
        + (existsState(MAXXI_PLUG) ? 1 : 0);
    var h = '<div class="card"><div class="card-h">Geräte</div><div class="rows dense">';
    if (!issues.length) {
        h += '<div class="drow">' + dot(GREEN)
            + '<span class="nm">' + total + ' Geräte</span>'
            + '<span class="ag sub" style="color:var(--mute)">alle ok</span></div>';
    } else {
        var shown = issues.length <= DEV_MAX_ROWS ? issues : issues.slice(0, DEV_MAX_ROWS - 1);
        shown.forEach(function (i) {
            h += '<div class="drow">' + dot(i.col)
                + '<span class="nm">' + esc(i.nm) + '</span>'
                + '<span class="ag" style="color:' + i.col + '">' + i.txt + '</span></div>';
        });
        if (issues.length > DEV_MAX_ROWS)
            h += '<div class="drow">' + dot(AMBER) + '<span class="nm">+ ' + (issues.length - shown.length)
                + ' weitere</span><span class="ag sub" style="color:var(--mute)">ausgeblendet</span></div>';
    }
    return h + '</div></div>';
}

// One Telegram message per new device issue, and "wieder ok" when an alerted one clears. Keyed by
// device + kind (rank), so a growing "still seit 3 Tg" → "4 Tg" stays one issue. "offline"
// waits OFFLINE_GRACE_MS first: a battery device that misses one command acknowledgement is flagged
// unreachable for a minute or two (the siren, 2026-10-18) — not worth a message.
// The tracked issues are persisted so a script restart neither resends nor forgets them.
var ALERTED_ID = 'javascript.0.diag_alerted';
var OFFLINE_GRACE_MS = 10 * 60000;
// A battery near its threshold flips between low and ok with the temperature (hallway motion sensor at
// 2,1 V, 2026-11-04), so "wieder ok" waits until it has stayed ok this long. A swapped battery is news at
// once: its level jumps this far above the lowest level seen while it was low (2,1 → 2,7 V on 2026-11-05).
var BATTERY_OK_HOLD_MS = 3600000, VOLT_SWAP_STEP = 0.4, PCT_SWAP_STEP = 30;
function batteryLevel(battery) {
    return battery.id && existsState(battery.id) ? sNum(battery.id) : null;
}
function batterySwapped(t) {
    var level = typeof t.battery === 'object' ? batteryLevel(t.battery) : null;
    return level != null && t.lowest != null && level - t.lowest >= t.battery.swapStep;
}
function sendAlert(text) { sendTo('telegram.0', 'send', { text: 'Diagnose: ' + text }); }
function loadTracked() {
    var s = getState(ALERTED_ID), raw = {};
    try { raw = JSON.parse((s && s.val) || '{}'); } catch (e) { /* corrupt → start fresh */ }
    // before "wieder ok" existed, alerted issues were stored as {"<name>|<rank>": true}
    Object.keys(raw).forEach(function (key) {
        if (raw[key] === true) raw[key] = { nm: key.split('|')[0], since: 0, sent: true };
    });
    return raw;
}
// A stalled Netatmo feed silences every module within the same hours (seven messages overnight on
// 2026-10-30), so two or more silent modules are one message. The Geräte card still lists each one.
function groupSilentNetatmo(issues) {
    var silent = issues.filter(function (i) { return i.netatmoSilent; });
    if (silent.length < 2) return issues;
    var names = silent.map(function (i) { return i.nm; }).sort();
    var grouped = issues.filter(function (i) { return !i.netatmoSilent; });
    grouped.push({ nm: 'Netatmo', txt: names.length + ' Module still: ' + names.join(', '), rank: 1, members: names });
    return grouped.sort(worstFirst);
}
// A grouped module stays tracked under its own key (marked with its group), so the group dissolving
// neither re-announces a module that is still silent nor claims "Netatmo – wieder ok" for it.
function trackGroupMembers(i, groupKey, groupSent, tracked, current) {
    (i.members || []).forEach(function (nm) {
        var k = nm + '|' + i.rank;
        var m = tracked[k] || { nm: nm, since: Date.now(), sent: false };
        m.sent = m.sent || groupSent;
        m.group = groupKey;
        current[k] = m;
    });
}
// names of a dissolved group's members that no longer have an issue of their own
function recoveredMembers(groupKey, t, current) {
    var rank = groupKey.split('|')[1];
    return t.members.filter(function (nm) {
        var m = current[nm + '|' + rank];
        return !m || m.group;
    });
}
function alertNewIssues(issues) {
    var tracked = loadTracked(), now = Date.now(), current = {};
    groupSilentNetatmo(issues).forEach(function (i) {
        var key = i.nm + '|' + i.rank;
        var memberKeys = (i.members || []).map(function (nm) { return nm + '|' + i.rank; });
        // modules alerted one by one before they were grouped need no second message
        var alreadySent = memberKeys.length > 0 && memberKeys.every(function (k) { return tracked[k] && tracked[k].sent; });
        var t = tracked[key] || { nm: i.nm, since: now, sent: alreadySent };
        if (i.members) t.members = i.members;
        if (i.battery) {
            t.battery = i.battery;
            var level = batteryLevel(i.battery);
            if (level != null && (t.lowest == null || level < t.lowest)) t.lowest = level;
        }
        delete t.okSince;
        if (!t.sent && (i.txt !== 'offline' || now - t.since >= OFFLINE_GRACE_MS)) {
            sendAlert(i.nm + ' – ' + i.txt);
            t.sent = true;
        }
        current[key] = t;
        if (i.members) trackGroupMembers(i, key, t.sent, tracked, current);
    });
    // a module that had an issue on its own this round is no longer part of a group
    issues.forEach(function (i) {
        var t = current[i.nm + '|' + i.rank];
        if (t && t.group && !current[t.group]) delete t.group;
    });
    Object.keys(tracked).forEach(function (key) {
        var t = tracked[key];
        if (current[key] || !t.sent) return;
        // a grouped module that reports again while its group stays silent is cleared with the group
        if (t.group) return;
        if (t.members) {
            var back = recoveredMembers(key, t, current);
            if (back.length < t.members.length) {
                if (back.length) sendAlert(back.join(', ') + ' – wieder ok');
                return;
            }
        }
        if (t.battery && !batterySwapped(t)) {
            t.okSince = t.okSince || now;
            if (now - t.okSince < BATTERY_OK_HOLD_MS) { current[key] = t; return; }
        }
        sendAlert(t.nm + ' – wieder ok');
    });
    var serialized = JSON.stringify(current), stored = getState(ALERTED_ID);
    if (!stored || stored.val !== serialized) setState(ALERTED_ID, serialized, true);
}

function publish() {
    var issues = refreshDevices();
    setState('diag_summary', fo('sumw', 1170, 72, buildSummary(issues)), true);
    setState('diag_left', fo('dlw', 392, 596, buildSources()), true);
    // the nav panel sits under the left column only — middle and right run down to its bottom (y=775)
    setState('diag_mid', fo('dmw', 377, 691, '<div class="mcol">'
        + buildAdapters().replace('"card"', '"card grow"') + buildBackup() + '</div>'), true);
    setState('diag_right', fo('drw', 377, 691, '<div class="mcol">'
        + buildSystem() + buildDevices(issues).replace('"card"', '"card grow"') + '</div>'), true);
    alertNewIssues(issues);
}

['diag_summary', 'diag_left', 'diag_mid', 'diag_right'].forEach(function (id) {
    createState('javascript.0.' + id, '', { type: 'string', role: 'html', desc: 'Diagnose tab ' + id });
});
// filesystem backup markers (epoch seconds), written by deps/general/bin/export_backup_states.sh
createState('javascript.0.backup_nas_ts', 0, { type: 'number', role: 'value.time', desc: 'NAS-Pull Erfolgs-Marker' });
createState(ALERTED_ID, '{}', { type: 'string', role: 'json', desc: 'Diagnose: bereits per Telegram gemeldete Geräte-Störungen' });
createState('javascript.0.backup_influx_ts', 0, { type: 'number', role: 'value.time', desc: 'Influx-Dump Marker' });

// freshness is time-based — refresh every minute (also catches adapter/host/device changes)
setTimeout(publish, 2000);
schedule('* * * * *', publish);
console.log('[Diagnose v2] initialized');