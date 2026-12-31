const suncalc = require('suncalc');

 
const latitude = 52.52003195
const longitude = 13.493240478844644

createState('moon_phase', 0, {
   type: 'number',
   min: 0,
   max: 7,
   role: 'level',
   states: {
      0: 'Neumond',
      1: 'Viertelmond zu',
      2: 'Halbmond zu',
      3: 'Dreiviertelmond zu',
      4: 'Vollmond',
      5: 'Dreiviertelmond ab',
      6: 'Halbmond ab',
      7: 'Viertelmond ab'
   }   
});

createState('sunrise', '', {type: 'string'});
createState('sunset', '', {type: 'string'});
createState('day_length_change_week', undefined, {type: 'number', unit: 'min', role: 'value', desc: 'Tageslänge gegenüber der Vorwoche'});
createState('moonrise', '', {type: 'string'});
createState('moonset', '', {type: 'string'});
 
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function dayLengthMinutes(sunTimes) {
   return (sunTimes.sunset - sunTimes.sunrise) / 60000;
}

function berlinDay(date) {
   return date.toLocaleDateString('sv-SE', {timeZone: 'Europe/Berlin'});   // YYYY-MM-DD, sorts by date
}

// suncalc searches one day of the Pi's clock (London time), so a moonrise shortly after midnight in Berlin
// is found under the day before. A Berlin day without the event gets the next one.
function moonEvent(name, now) {
   return [-1, 0, 1, 2]
      .map((days) => suncalc.getMoonTimes(new Date(now.getTime() + days * DAY_MS), latitude, longitude)[name])
      .find((date) => date && berlinDay(date) >= berlinDay(now));
}

function getStats() {
   const now = new Date()
   var mond = suncalc.getMoonIllumination(now);
   var mp = mond.phase;
   var state = 0; 
   if(mp > 0.05) state = 1;
   if(mp > 0.2) state = 2;
   if(mp > 0.3) state = 3;
   if(mp > 0.45) state = 4;
   if(mp > 0.55) state = 5;
   if(mp > 0.7) state = 6;
   if(mp > 0.8) state = 7;
   if(mp > 0.95) state = 0;
   setState('moon_phase', state, true);

   const sunTimes = suncalc.getTimes(
      now,
      latitude,
      longitude,
   );

   const hhmm = {hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin'};
   const clock = (date) => date ? date.toLocaleString('de-DE', hhmm) : '–';
   setState('sunrise', clock(sunTimes.sunrise), true);
   setState('sunset', clock(sunTimes.sunset), true);
   const weekAgo = suncalc.getTimes(new Date(now.getTime() - WEEK_MS), latitude, longitude);
   const change = Math.round(dayLengthMinutes(sunTimes) - dayLengthMinutes(weekAgo));
   setState('day_length_change_week', change || 0, true);   // || 0 turns -0 into 0
   setState('moonrise', clock(moonEvent('rise', now)), true);
   setState('moonset', clock(moonEvent('set', now)), true);
}
 
getStats(); // Skriptstart


schedule("*/10 * * * *", getStats);  // alle 10 Minuten
