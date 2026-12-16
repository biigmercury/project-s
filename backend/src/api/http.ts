import type { ErrorRequestHandler, Request } from "express";
import { z, type ZodType } from "zod";
import { Prisma } from "../generated/prisma/client.js";
import { logger } from "../lib/logger.js";
import type { Role } from "../generated/prisma/enums.js";
import type { Permission } from "./permissions.js";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg, "bad_request");
export const notFound = (what = "Not found") => new HttpError(404, what, "not_found");
export const forbidden = (msg = "You don't have access to this") => new HttpError(403, msg, "forbidden");
export const conflict = (msg: string) => new HttpError(409, msg, "conflict");

export function parse<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(400, `${first.path.join(".") || "body"}: ${first.message}`, "validation_error");
  }
  return result.data;
}

export interface AuthContext {
  userId: string;
}
export interface BusinessContext extends AuthContext {
  businessId: string;
  role: Role;
  permissions: Permission[];
}

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
    business?: BusinessContext;
  }
}

export function ctx(req: Request): BusinessContext {
  if (!req.business) throw new HttpError(500, "Business context missing");
  return req.business;
}

/** Route param as a string (Express 5 types params loosely). */
export const param = (req: Request, name: string) => String(req.params[name]);

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code ?? "error", message: err.message } });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2025") {
      res.status(404).json({ error: { code: "not_found", message: "Not found" } });
      return;
    }
    if (err.code === "P2002") {
      res.status(409).json({ error: { code: "conflict", message: "That value is already in use" } });
      return;
    }
  }
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ error: { code: "bad_json", message: "Request body is not valid JSON" } });
    return;
  }
  logger.error({ err: err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : String(err) }, "unhandled API error");
  res.status(500).json({ error: { code: "internal", message: "Something went wrong" } });
};

export const zId = z.string().min(1);
