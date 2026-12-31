// ioBroker JavaScript: Wetter tab ("Neu" design system; script and state names still say klima) — renders the
// Weather view as HTML/CSS foreignObject states, the SAME .mv2 component library as main_v2.js.
//
// Layout (blueprint geometry: hero + 3 columns + nav):
//   klima_hero  (4,4)   1170x178  — outdoor glance: shared climate corner (= Übersicht) · 24 h back / 24 h ahead with
//                                   rain and gusts · rain today · pressure trend · dew point
//   klima_left  (4,189)  392x487  — Vorhersage (daswetter): next hours, 7 days
//   klima_mid   (408,189)377x534  — Berlin: 5 rooms with today's min/max and a 24 h curve
//   klima_right (797,189)377x534  — Lübkowsee: 3 rooms · Draußen: 2 outdoor modules · Garten: valves + soil sensors,
//                                   folded to one line while nothing is watered
//
// Colour rule B′ (calm by default): values stay near-white; an accent (icon-disc / dot / badge)
// appears ONLY when a metric needs attention (comfort blue/amber/red, CO₂ ≥1000, soil dry, valve
// watering). Green/good = no accent. The board lights up only to ask for action.

// ===== shared .mv2 design system (token block identical to main_v2.js) =====
var CSS_BASE = `
@import url('https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&display=swap');
.mv2{
  --bg:#0d0e12; --surface:#15161c; --inset:#1c1f28; --border:#262a33;
  --text:#CCCCCC; --muted:#8A8A8A; --mute:#7F8A99;
  --green:#b5fb5b; --amber:#F1BE3D; --blue:#5080AC; --red:#A00629;
  --green-16:rgba(181,251,91,.16); --amber-16:rgba(241,190,61,.16); --blue-16:rgba(80,128,172,.16); --red-16:rgba(160,6,41,.22); --muted-16:rgba(138,138,138,.16);
  --s1:4px; --s2:8px; --s3:12px; --s4:16px; --s5:20px; --s6:24px;
  --r2:14px; --r3:10px;
  --t-hero:98px; --t-clock:126px; --t-metric:27px; --t-sub:18px; --t-date:23px; --t-label:14px; --t-cap:12px;
  --sym-wx:108px; --inset-x:22px;
  box-sizing:border-box; background:var(--bg);
  font-family:'Figtree',system-ui,sans-serif; color:var(--text);
  -webkit-font-smoothing:antialiased; font-variant-numeric:tabular-nums;
}
.mv2.hw{width:1170px; height:178px; display:grid; grid-template-rows:1fr}
.mv2.lw{width:392px;  height:487px; display:grid; grid-template-rows:1fr}
.mv2.mw{width:377px;  height:534px; display:grid; grid-template-rows:1fr}
.mv2.rw{width:377px;  height:534px; display:grid; grid-template-rows:1fr}
.mv2 *{margin:0; padding:0; box-sizing:border-box}
.mv2 .num{font-variant-numeric:tabular-nums; font-feature-settings:"tnum" 1}
.mv2 .u{font-size:max(12px,.42em); color:var(--muted); font-weight:500; letter-spacing:0; margin-left:.06em}
.mv2 .card{background:var(--surface); border:1px solid var(--border); border-radius:var(--r2); padding:var(--s3); overflow:hidden; display:flex; flex-direction:column}
.mv2 .card-body{flex:1; min-height:0; display:flex; flex-direction:column; gap:var(--s2)}
.mv2 .card-h{display:flex; justify-content:space-between; align-items:baseline; font-size:var(--t-label); font-weight:700; letter-spacing:.06em; color:var(--muted); text-transform:uppercase; padding-bottom:var(--s2); margin-bottom:var(--s1); border-bottom:1px solid var(--border); flex:none}

.mv2 .card-h .bdg{font-size:11px; font-weight:500; letter-spacing:0; text-transform:none}

/* HERO — left corner is the shared outdoor-climate cluster (VC_CLIM_CSS, identical to Übersicht);
   centre = the outlook (24 h back, 24 h ahead), right = this tab's extras (rain, pressure trend, dew point). */
.mv2 .hero{display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; padding:var(--s3) var(--inset-x); overflow:hidden}
.mv2 .h-right{justify-self:end; display:flex; flex-direction:column; align-items:flex-end; gap:var(--s2)}
.mv2 .outlook{justify-self:center; width:520px; display:flex; flex-direction:column; gap:var(--s1)}
.mv2 .outlook .o-head{display:grid; grid-template-columns:auto 1fr; align-items:baseline; font-size:var(--t-label); color:var(--muted); white-space:nowrap}
.mv2 .outlook .o-next{display:flex; justify-content:flex-end; gap:var(--s5); align-items:baseline}
.mv2 .outlook b{color:var(--text); font-weight:600; font-size:var(--t-sub)}
.mv2 .outlook svg{display:block}
.mv2 .h-line{display:flex; align-items:center; gap:var(--s2); font-size:var(--t-label); color:var(--muted)}
.mv2 .h-line b{color:var(--text); font-weight:600; font-size:var(--t-sub)}

/* ROOMS (expanded) — main_v2's Room component in one column: name over the operational line, humidity under
   CO₂ beside the temperature, the 24 h curve + heute-min/max strip beneath. Rows share the card's height. */
.mv2 .col{display:flex; flex-direction:column; gap:var(--s3); min-height:0}
.mv2 .rooms{flex:1; min-height:0; display:grid; grid-auto-rows:minmax(0,1fr); gap:var(--s1)}
.mv2 .room{display:grid; grid-template-columns:auto 1fr auto auto; grid-template-rows:auto auto auto; column-gap:var(--s2); row-gap:0; align-items:center; align-content:center; background:var(--bg); border-radius:var(--r3); padding:1px var(--s3); min-height:0; overflow:hidden}
.mv2 .thermo{grid-column:1; grid-row:1 / 3; width:24px; height:24px; border-radius:50%; display:flex; align-items:center; justify-content:center}
.mv2 .room .name{grid-column:2; grid-row:1; font-size:15px; font-weight:600; line-height:1.2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0}
.mv2 .room .op{grid-column:2; grid-row:2; display:flex; align-items:center; gap:var(--s2); font-size:var(--t-cap); line-height:1.1; font-weight:500; color:var(--muted); white-space:nowrap}
.mv2 .room .op .batt{display:flex; align-items:center; gap:3px}
.mv2 .room .env{grid-column:3; grid-row:1 / 3; display:flex; flex-direction:column; align-items:flex-end; gap:0; font-size:12px; line-height:1.15; white-space:nowrap}
.mv2 .room .env .ln{display:flex; align-items:center; gap:3px}
.mv2 .room .env .un{color:var(--muted); font-weight:500}
.mv2 .room .temp{grid-column:4; grid-row:1 / 3; justify-self:end; min-width:72px; text-align:right; font-size:27px; font-weight:600; line-height:.9; white-space:nowrap}
.mv2 .room .mmx{display:flex; align-items:center; gap:6px; font-size:11px; color:var(--muted); white-space:nowrap; margin-left:auto}
.mv2 .room .mmx b{color:var(--text); font-weight:600}
/* 24h temperature curve — what makes this row out-earn the overview card */
.mv2 .room .spark{grid-column:1 / 5; grid-row:3; display:flex; align-items:center; gap:var(--s2); line-height:1.1; margin-top:2px; padding-top:1px; border-top:1px solid var(--border)}

/* VORHERSAGE — four tiles for the next hours above seven day rows */
.mv2 .hourly{display:grid; grid-template-columns:repeat(4,1fr); gap:var(--s2); flex:none; margin-bottom:var(--s1)}
.mv2 .hcell{background:var(--bg); border-radius:var(--r3); padding:6px 0; display:grid; grid-template-columns:auto auto; justify-content:center; align-items:center; gap:1px 6px}
.mv2 .hcell .hlab{grid-column:1 / 3; font-size:var(--t-cap); color:var(--muted); text-align:center; white-space:nowrap}
.mv2 .hcell .hlab b{color:var(--text); font-weight:600}
.mv2 .hcell img{display:block; width:34px; height:34px; object-fit:contain}
.mv2 .hcell .night{position:relative; width:34px; height:34px; font-size:26px; line-height:34px; text-align:center}
.mv2 .hcell .night.cloudy{font-size:21px; line-height:22px; text-align:right}
.mv2 .hcell .night img{position:absolute; left:-1px; bottom:-2px; width:29px; height:29px}
.mv2 .hcell .htemp{font-size:20px; font-weight:600; line-height:1}
.mv2 .fc{flex:1; display:grid; grid-auto-rows:minmax(0,1fr)}
.mv2 .fcrow{display:grid; grid-template-columns:60px 44px auto 1fr auto; gap:var(--s3); align-items:center; border-top:1px solid var(--border); padding:0 2px}
.mv2 .fcrow:first-child{border-top:none}
.mv2 .fcrow.we .dow{color:var(--blue)}
.mv2 .fcrow .dow{font-size:20px; font-weight:600}
.mv2 .fcrow img{display:block; width:42px; height:42px; object-fit:contain}
.mv2 .fcrow .cond{font-size:var(--t-cap); color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
.mv2 .fcrow .fcbar{position:relative; height:8px; border-radius:4px; background:var(--inset); align-self:center}
.mv2 .fcrow .fcbar .fill{position:absolute; top:0; height:8px; border-radius:4px; min-width:6px}
/* min sits left of the bar, max right of it — the numbers flank the range they describe.
   Both carry the comfort colour (min was previously muted-grey on the far right). */
.mv2 .fcrow .tmin{font-size:20px; font-weight:600; white-space:nowrap; text-align:right; min-width:34px}
.mv2 .fcrow .tmax{font-size:20px; font-weight:600; white-space:nowrap; text-align:left; min-width:30px}

/* GARTEN — in season a 3×3 grid (six valves, three soil sensors), otherwise one line */
.mv2 .garden{flex:none}
.mv2 .garden.folded{flex-direction:row; align-items:center; justify-content:space-between; font-size:var(--t-label); color:var(--muted)}
.mv2 .garden.folded .card-h{border:none; padding:0; margin:0}
.mv2 .ggrid{display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:var(--s1)}
.mv2 .gcell{background:var(--bg); border-radius:var(--r3); padding:3px 8px; line-height:1.2; white-space:nowrap; overflow:hidden}
.mv2 .gcell .gn{font-size:var(--t-cap); font-weight:600; overflow:hidden; text-overflow:ellipsis}
.mv2 .gcell .gv{font-size:var(--t-cap); color:var(--muted)}
.mv2 .gcell .gv b{font-weight:600}
`;

// ===== palette constants =====
var GREEN = VC_PAL.good, AMBER = VC_PAL.warn, BLUE = VC_PAL.cold, RED = VC_PAL.alarm, LBL = VC_PAL.muted, TEXT = VC_PAL.text;

// ===== state refs =====
var NB = 'netatmo.0.5eafe7e5e6268b245ee4d8ae.70-ee-50-32-c3-4c';
// second base station (NAMain "Studio", mains-powered — no BatteryStatus state)
var NB2 = 'netatmo.0.6a48fde5178fa8d8cd09bd27.70-ee-50-c2-86-aa';
// third base station (NAMain "Lübkowsee", the bungalow) with its outdoor module
var NB3 = 'netatmo.0.6ac096020a296fac710a1287.70-ee-50-c3-9e-84';
var OUTDOOR = NB + '.02-00-00-32-ae-a4';
var RAINMOD = NB + '.05-00-00-05-d4-18';
var FC = 'daswetter.0.NextDays.Location_1.Day_';   // + N + '.<field>'
var HF = 'daswetter.0.NextHours.Location_1.';      // hourly: Day_d.Hour_h.<field> (hour_value "HH:00")
var HOURS_AHEAD = [1, 3, 6, 12], FORECAST_DAYS = 7;
// [display name, ioBroker module path]; outdoor modules have no CO₂ — they show the base station's pressure
var GROUPS = [
    { title: 'Berlin', rooms: [
        ['Wohnzimmer', NB],
        ['Carlottas Zimmer', NB + '.03-00-00-0e-16-36'],
        ['Claras Zimmer', NB + '.03-00-00-0f-01-6e'],
        ['Cleas Zimmer', NB + '.03-00-00-10-e5-42'],
        ['Studio', NB2]
    ] },
    { title: 'Lübkowsee', rooms: [
        ['Bungalow', NB3],
        ['Bad', NB3 + '.03-00-00-10-7a-2c'],
        ['Schlafzimmer', NB3 + '.03-00-00-10-a7-34']
    ] },
    { title: 'Draußen', rooms: [
        ['Dachterrasse', NB2 + '.02-00-00-c2-7e-7c'],
        ['Lübkowsee', NB3 + '.02-00-00-c3-99-18']
    ] }
];
var ROOMS = GROUPS.reduce(function (all, g) { return all.concat(g.rooms); }, []);
var INFLUX = 'influxdb.0';
var SPARK = {};   // device_id -> [hourly mean temps over the last 24h]
var RAIN_DAY = [];      // measured rain per full hour of the last 24 h: [{ ts, mm }]
var OUTDOOR_DAY = [];   // the hero module's last 24 h with their times: [{ ts, m }]
// InfluxDB device_id (the module's MAC) from its ioBroker path: '…70-ee-50-c3-9e-84' → '70:ee:50:c3:9e:84'.
// Netatmo module names aren't unique (two base stations are both "Weather Station"), the MAC is.
function deviceId(module) { return module.split('.').pop().replace(/-/g, ':'); }
// Gardena
var GLOC = 'smartgarden.0.LOCATION_28b39c94-2D8503-2D4ee7-2D8a95-2D7c5a0f50a8d7.';
var GVALVE = GLOC + 'DEVICE_b193e1f6-2Db1bc-2D4488-2D9f9d-2Deabf9771e46c.SERVICE_VALVE_b193e1f6-2Db1bc-2D4488-2D9f9d-2Deabf9771e46c';
var VALVES = ['-3A1', '-3A2', '-3A3', '-3A4', '-3A5', '-3A6'];
var SOIL = [
    ['Gemüsebeet', GLOC + 'DEVICE_747c45b4-2Da2d0-2D4eb5-2D84f3-2D38f37e85bdc5.SERVICE_SENSOR_747c45b4-2Da2d0-2D4eb5-2D84f3-2D38f37e85bdc5.'],
    ['Hochbeet', GLOC + 'DEVICE_c080e523-2De083-2D49d5-2D98d8-2D004a9a2ed9b1.SERVICE_SENSOR_c080e523-2De083-2D49d5-2D98d8-2D004a9a2ed9b1.'],
    ['Dachterrasse', GLOC + 'DEVICE_daa34269-2D042f-2D4657-2D9a59-2D1e9ca9d1e9c2.SERVICE_SENSOR_daa34269-2D042f-2D4657-2D9a59-2D1e9ca9d1e9c2.']
];
var DAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

// ===== helpers =====
function sNum(id) { var s = getState(id); return (s && typeof s.val === 'number') ? s.val : null; }
function sStr(id) { var s = getState(id); return (s && s.val != null) ? String(s.val) : null; }
var comma = vcComma;
var clamp01 = vcClamp01;
var esc = vcEsc;
function ageMs(v) { if (!v) return null; var t = new Date(v).getTime(); return isNaN(t) ? null : Date.now() - t; }
function agoStr(v) {
    var ms = ageMs(v); if (ms == null) return null;
    var m = Math.round(ms / 60000); if (m < 1) return 'jetzt'; if (m < 60) return m + ' min';
    var h = Math.round(m / 60); if (h < 24) return h + ' h'; return Math.round(h / 24) + ' d';
}
// comfort bands: the shared vcComfortSem rule (vis_card)
function comfortCol(t) { return vcSemColor(VC_PAL, vcComfortSem(t)); }
var comfortTint = vcComfortTint;
function co2Col(c) { return c == null ? LBL : (c < 1000 ? GREEN : (c < 1400 ? AMBER : RED)); }
function humCol(h) { return h == null ? LBL : (h < 40 ? AMBER : (h <= 60 ? GREEN : BLUE)); }
// B′: a verdict colour "needs attention" when it isn't green/neutral
function attention(col) { return col !== GREEN && col !== LBL; }

function icoThermo(col) { return '<svg width="16" height="22" viewBox="0 0 16 22"><rect x="6" y="1" width="4" height="13" rx="2" fill="' + col + '"/><circle cx="8" cy="17" r="4.5" fill="' + col + '"/></svg>'; }
function icoDrop(col, sz) { sz = sz || 14; return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24"><path d="M12 2.5 C12 2.5 5.5 10.5 5.5 15.2 a6.5 6.5 0 0 0 13 0 C18.5 10.5 12 2.5 12 2.5 Z" fill="' + col + '"/></svg>'; }
function icoGauge(sz) { sz = sz || 16; return '<svg width="' + sz + '" height="' + sz + '" viewBox="0 0 24 24"><g fill="none" stroke="' + LBL + '" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><line x1="12" y1="7.5" x2="12" y2="9.2"/><line x1="16.5" y1="12" x2="14.8" y2="12"/><line x1="7.5" y1="12" x2="9.2" y2="12"/><line x1="12" y1="12" x2="15.4" y2="9.2"/></g><circle cx="12" cy="12" r="1.6" fill="' + LBL + '"/></svg>'; }
function icoBatt(pct, col) {
    var w = (pct == null ? 0 : clamp01(pct / 100) * 10.0).toFixed(1);
    return '<svg width="17" height="11" viewBox="0 0 17 11"><rect x="1" y="2" width="12" height="7" rx="1.4" fill="none" stroke="' + col + '" stroke-width="1.2"/>'
        + '<rect x="13.4" y="4" width="1.8" height="3" rx=".6" fill="' + col + '"/>'
        + '<rect x="2.3" y="3.2" width="' + w + '" height="4.6" rx=".7" fill="' + col + '"/></svg>';
}
function trendArrow(tr, col) {
    // netatmo trend: "up" / "down" / "stable"
    if (tr === 'up') return '<span style="color:' + col + '">↑</span>';
    if (tr === 'down') return '<span style="color:' + col + '">↓</span>';
    return '';
}
// Barometer/Wetterhäuschen reading: rising pressure → improving, falling → worsening.
function pressureDir(tr) {
    var p = vcPressureTrend(tr);
    return [(p.arrow || '→') + ' ' + p.word, vcSemColor(VC_PAL, p.sem)];
}
function wxImg(id, sz) {
    if (id == null) return '';
    return '<img src="/daswetter.admin/icons/tiempo-weather/galeria1/' + Math.round(id) + '.png" alt=""/>';
}
function curveLine(points, extra) {
    var segs = '';
    for (var i = 0; i < points.length - 1; i++) {
        var a = points[i], b = points[i + 1];
        segs += '<line x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1)
            + '" stroke="' + comfortCol((a.t + b.t) / 2) + '" stroke-width="1.8" stroke-linecap="round"' + (extra || '') + '/>';
    }
    return segs;
}
// 24h temperature curve: each segment coloured by that period's comfort band (so you read *when* it was
// hot/cool), last point dotted in the current colour. span = the degrees the full height stands for, shared
// by the rooms of a card: half a degree must not look like five.
function sparkline(vals, w, h, dotCol, span) {
    if (!vals || vals.length < 2) return '';
    var mid = (Math.min.apply(null, vals) + Math.max.apply(null, vals)) / 2, pad = 3;
    var pts = vals.map(function (v, i) {
        return { x: pad + (i / (vals.length - 1)) * (w - 2 * pad), y: h / 2 - (v - mid) / span * (h - 2 * pad), t: v };
    });
    var last = pts[pts.length - 1];
    return '<svg class="curve" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '">' + curveLine(pts)
        + '<circle cx="' + last.x.toFixed(1) + '" cy="' + last.y.toFixed(1) + '" r="2.6" fill="' + (dotCol || LBL) + '"/></svg>';
}
var MIN_SPAN = 3;   // °C: below this a curve is sensor noise and stays flat
function curveSpan(rooms) {
    var ranges = rooms.map(function (r) { return SPARK[deviceId(r[1])]; }).filter(Boolean)
        .map(function (v) { return Math.max.apply(null, v) - Math.min.apply(null, v); });
    return ranges.length ? Math.max(MIN_SPAN, Math.ceil(Math.max.apply(null, ranges))) : null;
}
function fo(cls, w, h, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">'
        + '<foreignObject width="' + w + '" height="' + h + '">'
        + '<div xmlns="http://www.w3.org/1999/xhtml" class="mv2 ' + cls + '">'
        + '<style>' + CSS_BASE + VC_CLIM_CSS + '</style>' + body
        + '</div></foreignObject></svg>';
}

// ===== HERO — outdoor glance =====
function pad2(n) { return ('0' + n).slice(-2); }
// the heaviest shower of the coming day, a shower being rainy hours with at most one dry hour between them
function rainText(hours) {
    var known = hours.filter(function (h) { return typeof h.rain === 'number'; });
    if (!known.length) return 'keine Vorhersage';
    var wet = known.filter(function (h) { return h.rain >= 0.1; });
    if (!wet.length) return 'kein Regen';
    var showers = [];
    wet.forEach(function (h, i) {
        if (i === 0 || h.n - wet[i - 1].n > 2) showers.push({ from: h, mm: 0 });
        var current = showers[showers.length - 1];
        current.to = h;
        current.mm += h.rain;
    });
    var shower = showers.reduce(function (a, b) { return b.mm > a.mm ? b : a; });
    var until = pad2((shower.to.hour + 1) % 24) + ' Uhr';
    return 'Regen <b>' + (shower.from.n <= 1 ? 'bis ' : pad2(shower.from.hour) + '–') + until + '</b> ' + comma(shower.mm, 1) + ' mm';
}
// DWD: Windböen from 50 km/h, Sturmböen from 75
function gustText(hours) {
    var gusts = hours.map(function (h) { return h.gust; }).filter(function (g) { return typeof g === 'number'; });
    if (!gusts.length) return '';
    var top = Math.round(Math.max.apply(null, gusts)), col = top >= 75 ? RED : (top >= 50 ? AMBER : TEXT);
    return 'Böen bis <b style="color:' + col + '">' + top + '</b> km/h';
}
// one time axis, now in the middle: what was measured to the left, the forecast (temperature dashed) to the right.
// past = [{ ts, m }], hours = nextHours(), nowMs = the moment the axis is centred on, rained = RAIN_DAY
function outlookChart(past, hours, nowMs, rained = []) {
    var W = 520, H = 104, X0 = 26, TOP = 8, BASE = 84, PW = W - X0 - 6, RAIN_H = 40;
    function sx(h) { return X0 + (h + 24) / 48 * PW; }
    var sinceFullHour = new Date(nowMs).getMinutes() / 60;
    var back = past.map(function (p) { return { h: (p.ts - nowMs) / 3600000 + 0.5, t: p.m }; })
        .filter(function (p) { return p.h >= -24 && p.h <= 0; });
    var ahead = hours.filter(function (h) { return typeof h.temp === 'number'; })
        .map(function (h) { return { h: h.n - sinceFullHour, t: h.temp }; });
    var temps = back.concat(ahead).map(function (p) { return p.t; });
    if (temps.length < 2) return '';
    var lo = Math.floor(Math.min.apply(null, temps)), hi = Math.max(lo + 1, Math.ceil(Math.max.apply(null, temps)));
    function sy(t) { return TOP + (hi - t) / (hi - lo) * (BASE - TOP - 8); }
    function points(rows) { return rows.map(function (p) { return { x: sx(p.h), y: sy(p.t), t: p.t }; }); }
    function label(x, y, t, anchor) { return '<text x="' + x.toFixed(0) + '" y="' + y.toFixed(0) + '" fill="' + LBL + '" font-size="11" text-anchor="' + anchor + '">' + t + '</text>'; }

    // each full hour from its start; the running one ends at now, the oldest one is cut at the left edge
    var rain = rained.map(function (r) { var h = (r.ts - nowMs) / 3600000; return { from: Math.max(-24, h), to: Math.min(0, h + 1), mm: r.mm }; })
        .concat(hours.map(function (h) { var from = h.n - sinceFullHour; return { from: from, to: Math.min(24, from + 1), mm: h.rain }; }))
        .filter(function (r) { return r.mm >= 0.1 && r.to > r.from; });
    var maxRain = Math.max.apply(null, rain.map(function (r) { return r.mm; }).concat([2]));   // 2 mm/h fills the height
    var bars = rain.map(function (r) {
        var bh = Math.max(3, r.mm / maxRain * RAIN_H), w = Math.max(1, sx(r.to) - sx(r.from) - 1.5);
        return '<rect x="' + sx(r.from).toFixed(1) + '" y="' + (BASE - bh).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="1.5" fill="' + BLUE + '" opacity=".7"/>';
    }).join('');
    var ticks = '';
    for (var t = Math.ceil((nowMs / 3600000) - 24) * 3600000; t <= nowMs + 24 * 3600000; t += 3600000) {
        var b = vcBerlinParts(t), x = sx((t - nowMs) / 3600000);
        if (b.h % 6 === 0) ticks += label(x, H - 5, b.h === 0 ? VC_DAYS_SHORT[b.dow] : pad2(b.h), 'middle');
    }
    return '<svg width="' + W + '" height="' + H + '">' + bars
        + '<line x1="' + X0 + '" y1="' + BASE + '" x2="' + (X0 + PW) + '" y2="' + BASE + '" stroke="' + LBL + '" opacity=".4"/>'
        + label(X0 - 6, sy(hi) + 4, hi + '°', 'end') + label(X0 - 6, sy(lo) + 4, lo + '°', 'end')
        + curveLine(points(back)) + curveLine(points(ahead), ' stroke-dasharray="1 4"')
        + '<line x1="' + sx(0).toFixed(1) + '" y1="' + (TOP - 4) + '" x2="' + sx(0).toFixed(1) + '" y2="' + BASE + '" stroke="' + TEXT + '" stroke-width="1.5"/>'
        + ticks + '</svg>';
}
function buildOutlook() {
    var hours = nextHours(24);
    return '<div class="outlook"><div class="o-head"><span>letzte 24 h</span><span class="o-next"><span>' + rainText(hours) + '</span><span>' + gustText(hours) + '</span></span></div>'
        + outlookChart(OUTDOOR_DAY, hours, Date.now(), RAIN_DAY) + '</div>';
}
function buildHero() {
    var d = vcClimRead(getState);
    var dew = sNum(OUTDOOR + '.Temperature.DewPoint');
    var prt = sStr(VC_CLIM.base + '.Pressure.PressureTrend');
    var rain = sNum(RAINMOD + '.Rain.SumRain24');   // despite its name: since midnight
    // Pressure as a Wetterhäuschen direction: rising → improving, falling → worsening.
    var pd = pressureDir(prt);

    var h = '<div class="hero">';
    // LEFT: the outdoor-climate cluster — the ONE shared component (vis_card.js), same as Übersicht
    h += vcClimCluster(VC_PAL, d);
    h += buildOutlook();
    // RIGHT: extras of this tab. Humidity + pressure value live in the cluster; here only rain, the
    // pressure-trend word and Taupunkt (the Netatmo DewPoint verbatim — NOT a computed feels-like).
    h += '<div class="h-right">'
        + '<div class="h-line">' + icoDrop(rain != null && rain > 0 ? BLUE : LBL, 16) + 'Regen heute <b>' + (rain != null ? comma(rain, 1) : '–') + '</b><span class="u">mm</span></div>'
        + '<div class="h-line">' + icoGauge(16) + 'Druck <span style="color:' + pd[1] + '">' + pd[0] + '</span></div>'
        + '<div class="h-line">Taupunkt <b>' + (dew != null ? Math.round(dew) : '–') + '</b><span class="u">°C</span></div>'
        + '</div>';
    return h + '</div>';
}

// ===== ROOM (expanded) — B′ colouring =====
// curve = { h: height in px, span: degrees that height stands for }
function buildRoom(name, module, curve) {
    var t = sNum(module + '.Temperature.Temperature'), hh = sNum(module + '.Humidity.Humidity'),
        c = existsState(module + '.CO2.CO2') ? sNum(module + '.CO2.CO2') : null;
    // outdoor modules have no CO2 state, mains-powered base stations no BatteryStatus state —
    // an unguarded getState would warn-spam the log on every publish
    var bs = existsState(module + '.BatteryStatus') ? sNum(module + '.BatteryStatus') : null;
    var tmin = sNum(module + '.Temperature.TemperatureMin'), tmax = sNum(module + '.Temperature.TemperatureMax');
    var tr = sStr(module + '.Temperature.TemperatureTrend');
    var lu = getState(module + '.LastUpdate'), luv = lu && lu.val ? lu.val : null, ago = agoStr(luv);
    var luMs = ageMs(luv), stale = luMs != null && luMs > 3600000;
    // >6 h without an update (typically a dead battery): grey the whole row — stale readings
    // must not wear fresh comfort colours (mirrors the overview tile).
    var dead = luMs == null || luMs > 21600000;
    var cc = dead ? LBL : comfortCol(t);   // colour rule A: the value carries the verdict

    var h = '<div class="room">';
    h += '<div class="thermo" style="background:' + (dead ? 'rgba(138,138,138,.14)' : comfortTint(t)) + '">' + icoThermo(cc) + '</div>';
    h += '<div class="name">' + esc(name) + '</div>';
    h += '<div class="op"><span' + (stale ? ' style="color:' + RED + '"' : '') + '>vor ' + (ago || '–') + '</span>';
    if (bs != null) { var bcol = vcSemColor(VC_PAL, vcBattSem(bs)); h += '<span class="batt" style="color:' + bcol + '">' + icoBatt(bs, bcol) + Math.round(bs) + '%</span>'; }
    h += '</div>';
    // air line: CO₂, or for outdoor modules the base station's pressure, coloured by trend like a
    // Wetterhäuschen (same reading as the hero)
    var air, p = c == null ? basePressure(module) : null;
    if (c != null) {
        air = '<span style="color:' + (dead ? LBL : co2Col(c)) + '">' + Math.round(c) + '</span><span class="un">ppm</span>';
    } else if (p.val != null) {
        air = vcIcoGauge(LBL, 12) + '<span style="color:' + (dead ? LBL : vcPressureColor(VC_PAL, p.trend)) + '">' + Math.round(p.val) + '</span>';
    } else {
        air = '<span class="un">–</span>';
    }
    h += '<div class="env"><span class="ln">' + air + '</span>'
        + '<span class="ln">' + icoDrop(BLUE, 12) + '<span style="color:' + (dead ? LBL : humCol(hh)) + '">' + (hh != null ? Math.round(hh) : '–') + '</span><span class="un">%</span></span></div>';
    h += '<div class="temp num" style="color:' + cc + '">' + comma(t, 1) + '<span class="u">°C</span></div>';
    // bottom strip: 24h sparkline (from home_monitoring InfluxDB) + today min/max + trend
    var sv = SPARK[deviceId(module)];
    h += '<div class="spark">'
        + (curve && sv ? sparkline(sv, 215, curve.h, cc, curve.span) : '')
        + '<div class="mmx">' + trendArrow(tr, cc)
        + '<span>heute <b>' + (tmin != null ? Math.round(tmin) : '–') + '°</b>/<b>' + (tmax != null ? Math.round(tmax) : '–') + '°</b></span></div></div>';
    return h + '</div>';
}
// Outdoor modules measure no CO₂ and no air pressure; the pressure (and its trend) comes from the base
// station they pair with (the parent in the ioBroker path).
function basePressure(module) {
    var base = module.slice(0, module.lastIndexOf('.'));
    function opt(id) { return existsState(id) ? getState(id).val : null; }
    var v = opt(base + '.Pressure.Pressure');
    return { val: typeof v === 'number' ? v : null, trend: opt(base + '.Pressure.PressureTrend') };
}
function roomCard(group, curveH) {
    var span = curveSpan(group.rooms), curve = span ? { h: curveH, span: span } : null;
    return '<div class="card" style="flex:' + group.rooms.length + ' 1 60px"><div class="card-h"><span>' + group.title + '</span>'
        + (span ? '<span class="bdg">24 h · Kurvenhöhe ' + span + ' °C</span>' : '') + '</div><div class="card-body"><div class="rooms">'
        + group.rooms.map(function (r) { return buildRoom(r[0], r[1], curve); }).join('') + '</div></div></div>';
}
function buildMid() { return roomCard(GROUPS[0], 38); }
function buildRight() {
    var curveH = gardenActive() ? 9 : 22;   // an open garden card takes its height from the rows above
    return '<div class="col">' + roomCard(GROUPS[1], curveH) + roomCard(GROUPS[2], curveH) + buildGarden() + '</div>';
}

// Fetch each room's last-24h hourly temperature curve from home_monitoring InfluxDB
// into SPARK, then run `done` (the rooms re-render once the curves are in).
function fetchSparks(done) {
    var mods = ROOMS.map(function (r) { return deviceId(r[1]); }).concat([deviceId(OUTDOOR)]);  // + hero outdoor
    var pending = mods.length + 1;
    function arrived() { if (--pending === 0 && typeof done === 'function') done(); }
    mods.forEach(function (mod) {
        var q = 'SELECT mean("Temperature") AS m FROM home_monitoring.autogen.weather_temperature_celsius'
            + " WHERE device_id='" + mod + "' AND time > now()-24h GROUP BY time(1h) fill(none)";
        sendTo(INFLUX, 'query', q, function (res) {
            try {
                var rows = (res && res.result && res.result[0]) || [];
                var vals = rows.map(function (x) { return x.m; }).filter(function (v) { return typeof v === 'number'; });
                if (vals.length > 1) SPARK[mod] = vals;
                if (mod === deviceId(OUTDOOR) && res && !res.error) OUTDOOR_DAY = rows.filter(function (x) { return typeof x.m === 'number' && x.ts; });
            } catch (e) { /* leave SPARK[mod] as-is */ }
            arrived();
        });
    });
    var rainQuery = 'SELECT sum("Rain") AS mm FROM home_monitoring.autogen.weather_rain_mm'
        + " WHERE device_id='" + deviceId(RAINMOD) + "' AND time > now()-24h GROUP BY time(1h) fill(none)";
    sendTo(INFLUX, 'query', rainQuery, function (res) {
        if (res && !res.error && res.result) RAIN_DAY = res.result[0] || [];
        arrived();
    });
}

// ===== VORHERSAGE =====
// hourly forecast at now+n hours, matched by day_value + clock-hour index (midnight = 24:00)
function ymd(d) { return '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2); }
function hourFC(n) {
    var now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
    var t = new Date(now.getTime() + n * 3600000);
    var H = t.getHours(), clockH = (H === 0) ? 24 : H;
    var dayDate = ymd(H === 0 ? new Date(t.getTime() - 3600000) : t);
    var dayIdx = null;
    for (var d = 1; d <= 4; d++) { if (sStr(HF + 'Day_' + d + '.day_value') === dayDate) { dayIdx = d; break; } }
    if (!dayIdx) return null;
    var base = HF + 'Day_' + dayIdx + '.Hour_' + clockH + '.';
    return { n: n, hour: H, temp: sNum(base + 'temp_value'), sym: sNum(base + 'symbol_value'), rain: sNum(base + 'rain_value'), gust: sNum(base + 'windgusts_value') };
}
function nextHours(count) {
    var hours = [];
    for (var n = 1; n <= count; n++) { var f = hourFC(n); if (f) hours.push(f); }
    return hours;
}

function isNight(hour) {
    var rise = sStr('javascript.0.sunrise'), set = sStr('javascript.0.sunset'), clock = pad2(hour) + ':00';
    return /^\d\d:/.test(rise) && /^\d\d:/.test(set) && (clock < rise || clock >= set);
}
// the weather service only draws days. Its symbols after the plain sun (1) come in threes, the same weather
// with sun, less sun and no sun (2 3 4, 5 6 7, ...): at night the third one stands in front of a moon
function hourImg(sym, hour) {
    if (sym == null) return '<span></span>';
    var sunless = Math.ceil((sym - 1) / 3) * 3 + 1;
    if (!isNight(hour) || (sym !== 1 && sym === sunless)) return wxImg(sym);
    return sym === 1 ? '<div class="night">🌙</div>' : '<div class="night cloudy">🌙' + wxImg(sunless) + '</div>';
}
function buildHourly() {
    return '<div class="hourly">' + HOURS_AHEAD.map(function (n) {
        var f = hourFC(n);
        return '<div class="hcell"><div class="hlab"><span>+' + n + ' h</span>' + (f ? ' · <b>' + f.hour + ' Uhr</b>' : '') + '</div>'
            + hourImg(f && f.sym, f && f.hour)
            + (f && f.temp != null ? '<div class="htemp" style="color:' + comfortCol(f.temp) + '">' + Math.round(f.temp) + '°</div>' : '<div class="htemp">–</div>')
            + '</div>';
    }).join('') + '</div>';
}

function buildForecast() {
    var now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' }));
    // gather all days first to build a shared temperature scale for the range bars
    var days = [];
    for (var i = 1; i <= FORECAST_DAYS; i++) {
        var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + (i - 1));
        days.push({
            mn: sNum(FC + i + '.Minimale_Temperatur_value'),
            mx: sNum(FC + i + '.Maximale_Temperatur_value'),
            sym: sNum(FC + i + '.Wetter_Symbol_id'),
            dow: d.getDay()
        });
    }
    var mns = days.map(function (x) { return x.mn; }).filter(function (v) { return typeof v === 'number'; });
    var mxs = days.map(function (x) { return x.mx; }).filter(function (v) { return typeof v === 'number'; });
    var gmin = mns.length ? Math.min.apply(null, mns) : 0;
    var gmax = mxs.length ? Math.max.apply(null, mxs) : 1;
    var grng = (gmax - gmin) || 1;

    var h = '<div class="card"><div class="card-h">Vorhersage</div><div class="card-body">'
        + buildHourly() + '<div class="fc">';
    // the first row is today: named "Heute", as a bare weekday read like a future day in the evening
    days.forEach(function (x, i) {
        var weekend = (x.dow === 0 || x.dow === 6);
        var bar = '';
        if (typeof x.mn === 'number' && typeof x.mx === 'number') {
            var L = ((x.mn - gmin) / grng) * 100, W = ((x.mx - x.mn) / grng) * 100;
            bar = '<div class="fcbar"><div class="fill" style="left:' + L.toFixed(1) + '%;width:' + W.toFixed(1)
                + '%;background:linear-gradient(90deg,' + comfortCol(x.mn) + ',' + comfortCol(x.mx) + ')"></div></div>';
        }
        h += '<div class="fcrow' + (weekend ? ' we' : '') + '">'
            + '<div class="dow">' + (i === 0 ? 'Heute' : DAYS_SHORT[x.dow]) + '</div>'
            + '<div>' + wxImg(x.sym) + '</div>'
            + '<div class="tmin" style="color:' + comfortCol(x.mn) + '">' + (x.mn != null ? Math.round(x.mn) : '–') + '°</div>'
            + (bar || '<div class="fcbar"></div>')
            + '<div class="tmax" style="color:' + comfortCol(x.mx) + '">' + (x.mx != null ? Math.round(x.mx) : '–') + '°</div>'
            + '</div>';
    });
    return h + '</div></div></div>';
}

// ===== GARTEN — Gardena =====
var GARDEN_PAUSE_MS = 21 * 86400000;
function soilFresh(sensor) { var age = ageMs(sStr(sensor[1] + 'soilHumidity_timestamp')); return age != null && age <= 86400000; }
function valveAge(suf) { return ageMs(sStr(GVALVE + suf + '.activity_timestamp')); }
function lastWateringMs() {
    var ages = VALVES.map(valveAge).filter(function (a) { return a != null; });
    return ages.length ? Math.min.apply(null, ages) : null;
}
// decided by what happens in the garden, not by the calendar: a dry April opens the card, a wet one does not
function gardenActive() {
    var last = lastWateringMs();
    return (last != null && last <= GARDEN_PAUSE_MS) || SOIL.some(soilFresh);
}
function gardenCell(name, value) { return '<div class="gcell"><div class="gn">' + esc(name) + '</div><div class="gv">' + value + '</div></div>'; }
function valveCell(suf) {
    var base = GVALVE + suf, act = sStr(base + '.activity_value') || '', left = sNum(base + '.duration_leftover_i');
    var ago = agoStr(sStr(base + '.activity_timestamp')), age = valveAge(suf);
    // trust "läuft" only with fresh evidence: the adapter can leave activity_value frozen on a past run
    // (one valve sat on SCHEDULED_WATERING for days) — require remaining duration or a recent activity
    var watering = /WATERING|MANUAL|SCHEDULED/i.test(act) && ((left != null && left > 0) || (age != null && age < 3 * 3600e3));
    return gardenCell(sStr(base + '.name_value') || suf, watering
        ? '<b style="color:' + GREEN + '">läuft' + (left != null ? ' · ' + Math.round(left / 60) + ' min' : '') + '</b>'
        : (ago ? 'vor ' + ago : '–'));
}
function soilCell(sensor) {
    // a sensor silent for a day is offline, not "bone dry": no value, and amber for attention
    if (!soilFresh(sensor)) return gardenCell(sensor[0], '<span style="color:' + AMBER + '">offline</span>');
    var hum = sNum(sensor[1] + 'soilHumidity_value'), tmp = sNum(sensor[1] + 'soilTemperature_value');
    var col = hum == null ? LBL : (hum < 30 ? AMBER : (hum <= 70 ? GREEN : BLUE));
    return gardenCell(sensor[0], '<b style="color:' + col + '">' + (hum != null ? Math.round(hum) : '–') + '<span class="u">%</span></b>'
        + (tmp != null ? ' · ' + Math.round(tmp) + '°' : ''));
}
function buildGarden() {
    if (!gardenActive()) {
        var last = lastWateringMs();
        return '<div class="card garden folded"><div class="card-h">Garten</div><span>'
            + (last != null ? 'Bewässerung ruht seit ' + Math.round(last / 86400000) + ' Tagen' : 'keine Daten') + '</span></div>';
    }
    return '<div class="card garden"><div class="card-h"><span>Garten</span><span class="bdg">zuletzt bewässert · Bodenfeuchte</span></div>'
        + '<div class="ggrid">' + VALVES.map(valveCell).join('') + SOIL.map(soilCell).join('') + '</div></div>';
}

// ===== publish =====
function publishRight() { setState('klima_right', fo('rw', 377, 534, buildRight()), true); }
function publishRooms() {
    setState('klima_mid', fo('mw', 377, 534, buildMid()), true);
    publishRight();
}
function publish() {
    setState('klima_hero', fo('hw', 1170, 178, buildHero()), true);
    setState('klima_left', fo('lw', 392, 487, buildForecast()), true);
    publishRooms();
}

['klima_hero', 'klima_left', 'klima_mid', 'klima_right'].forEach(function (id) {
    createState('javascript.0.' + id, '', { type: 'string', role: 'html', desc: 'Wetter tab ' + id });
});

// ===== reactive subscriptions =====
ROOMS.forEach(function (r) {
    ['.Temperature.Temperature', '.Humidity.Humidity', '.CO2.CO2', '.LastUpdate'].forEach(function (s) {
        on({ id: r[1] + s, change: 'ne' }, publishRooms);
    });
});
VC_CLIM.triggers.concat([RAINMOD + '.Rain.SumRain24', OUTDOOR + '.Temperature.DewPoint']).forEach(function (id) {
    on({ id: id, change: 'ne' }, function () { setState('klima_hero', fo('hw', 1170, 178, buildHero()), true); });
});
on({ id: FC + '1.Wetter_Symbol_id', change: 'ne' }, function () {
    setState('klima_hero', fo('hw', 1170, 178, buildHero()), true);
    setState('klima_left', fo('lw', 392, 487, buildForecast()), true);
});
VALVES.forEach(function (suf) {
    on({ id: GVALVE + suf + '.activity_value', change: 'ne' }, publishRight);
});
SOIL.forEach(function (s) {
    on({ id: s[1] + 'soilHumidity_value', change: 'ne' }, publishRight);
});

// initial + periodic refresh (covers states without change events)
function refreshSparkViews() {
    publishRooms();
    setState('klima_hero', fo('hw', 1170, 178, buildHero()), true); // outdoor curve
}
setTimeout(function () { publish(); fetchSparks(refreshSparkViews); }, 2000);
schedule('*/2 * * * *', publish);
// sparklines change slowly — refresh the 24h curves every 15 min
schedule('*/15 * * * *', function () { fetchSparks(refreshSparkViews); });
console.log('[Klima v2] initialized');