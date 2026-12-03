// @ts-check
/** The toy league's check of a try, made as the server will make it (app/race-submission.js), on a thread of its own: on
 *  the page's, a long try's replay held the page still for seconds as the king fell (Alex: "в конце когда умер в king of
 *  kings был фриз какой-то"). Asked by app/league.js with `{ record, ticket, receivedAt }`; answers `{ ok, result }`, or
 *  `{ ok: false, message }` where the try is refused. The same engine replays it, so its gold is the page's to the coin. */
import { replayRaceSubmission } from './race-submission.js';

globalThis.addEventListener('message', (/** @type {MessageEvent} */ event) => {
  const { record, ticket, receivedAt } = event.data || {};
  try { globalThis.postMessage({ ok: true, result: replayRaceSubmission(record, ticket, receivedAt) }); }
  catch (error) { globalThis.postMessage({ ok: false, message: String(/** @type {any} */ (error)?.message || error) }); }
});
