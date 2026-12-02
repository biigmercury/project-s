// One process running both the API and the worker (WhatsApp connections, queues).
// Used on hosts that give us a single always-on service, such as Render's free plan.
// Locally, run them separately with `npm run dev:api` and `npm run dev:worker`.
import "./api/index.js";
import "./worker/index.js";
