import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { createApp } from "./app.js";

// Render (and most hosts) assign the port through PORT.
const port = Number(process.env.PORT) || env().API_PORT;
createApp().listen(port, () => logger.info({ port }, "API listening"));
