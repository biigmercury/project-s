import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";
import { createApp } from "./app.js";

const port = env().API_PORT;
createApp().listen(port, () => logger.info({ port }, "API listening"));
