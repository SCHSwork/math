// @ts-check
/** King of Kings' test fights on a thread of their own: the start a week's tries begin at (meta/race-start.js raceStart, a
 *  level and a wall with its head start) takes some tries of seven minutes each, seconds on the page's thread, which would
 *  hold the game still as the race's first try of a week was asked for; and the arena's measure of a king (meta/arena-
 *  measure.js), a second of fighting. Asked by app/race-start-aside.js with `{ build, wall, hint, arena, week }`; answers
 *  `{ ok, result }`, or `{ ok: false, message }`. */
import { raceStart } from '../meta/race-start.js';
import { arenaWeek, arenaTryWall } from '../meta/arena-measure.js';

globalThis.addEventListener('message', (/** @type {MessageEvent} */ event) => {
  const { build, wall, hint, arena, week } = event.data || {};
  try { globalThis.postMessage({ ok: true, result: arena === 'week' ? arenaWeek(build) : arena === 'try' ? arenaTryWall(week, build) : raceStart(build, { wall, hint }) }); }
  catch (error) { globalThis.postMessage({ ok: false, message: String(/** @type {any} */ (error)?.message || error) }); }
});
