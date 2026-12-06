import Fastify from "fastify";
import rateLimit from "@fastify/rate-limit";
import cors from "@fastify/cors";
import { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { verifyTelegramInitData, TelegramAuthError } from "./telegram/auth.js";
import {
  cashOutMinesRound,
  GameError,
  getOrCreateUser,
  openMinesCell,
  startMinesRound
} from "./mines/service.js";

const prisma = new PrismaClient();
const app = Fastify({ logger: true, bodyLimit: 16_384, trustProxy: true });

await app.register(rateLimit, { max: 60, timeWindow: "1 minute" });
await app.register(cors, {
  origin: (origin, callback) => {
    const allowed = (process.env.ALLOWED_ORIGINS ?? "").split(",").filter(Boolean);
    if (!origin || allowed.includes(origin)) callback(null, true);
    else callback(new Error("Origin not allowed"), false);
  }
});

const initDataSchema = z.string().min(1).max(16_384);
const startSchema = z.object({
  bet: z.number().int().min(1).max(1_000_000_000),
  mineCount: z.number().int().min(1).max(24)
});
const openSchema = z.object({
  roundId: z.string().min(1).max(64),
  cellIndex: z.number().int().min(0).max(24)
});
const cashOutSchema = z.object({ roundId: z.string().min(1).max(64) });

app.addHook("preHandler", async (request, reply) => {
  if (request.url === "/health") return;
  const header = request.headers["x-telegram-init-data"];
  const parsed = initDataSchema.safeParse(header);
  if (!parsed.success) return reply.code(401).send({ error: "Telegram authentication required" });
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) throw new Error("Telegram server configuration missing");
    const telegramUser = verifyTelegramInitData(parsed.data, token);
    const user = await getOrCreateUser(prisma, telegramUser);
    (request as typeof request & { oneTopUserId: string }).oneTopUserId = user.id;
  } catch (error) {
    request.log.warn({ err: error }, "Telegram authentication failed");
    return reply.code(401).send({ error: "Invalid or expired Telegram authentication" });
  }
});

app.get("/health", async () => ({ status: "ok" }));

app.get("/api/me", async (request) => {
  const userId = (request as typeof request & { oneTopUserId: string }).oneTopUserId;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { wallet: true }
  });
  return {
    id: user.id,
    username: user.username,
    firstName: user.firstName,
    balance: user.wallet?.balance.toString() ?? "0"
  };
});

app.post("/api/mines/start", async (request, reply) => {
  const body = startSchema.safeParse(request.body);
  if (!body.success) return reply.code(400).send({ error: "Invalid bet or mine count" });
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string") return reply.code(400).send({ error: "Idempotency-Key header required" });
  const userId = (request as typeof request & { oneTopUserId: string }).oneTopUserId;
  return startMinesRound(prisma, userId, body.data.bet, body.data.mineCount, key);
});

app.post("/api/mines/open", async (request, reply) => {
  const body = openSchema.safeParse(request.body);
  if (!body.success) return reply.code(400).send({ error: "Invalid round or cell" });
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string") return reply.code(400).send({ error: "Idempotency-Key header required" });
  const userId = (request as typeof request & { oneTopUserId: string }).oneTopUserId;
  return openMinesCell(prisma, userId, body.data.roundId, body.data.cellIndex, key);
});

app.post("/api/mines/cashout", async (request, reply) => {
  const body = cashOutSchema.safeParse(request.body);
  if (!body.success) return reply.code(400).send({ error: "Invalid round" });
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string") return reply.code(400).send({ error: "Idempotency-Key header required" });
  const userId = (request as typeof request & { oneTopUserId: string }).oneTopUserId;
  return cashOutMinesRound(prisma, userId, body.data.roundId, key);
});

app.setErrorHandler((error, request, reply) => {
  if (error instanceof GameError) return reply.code(error.statusCode).send({ error: error.message });
  request.log.error({ err: error }, "Unhandled API error");
  return reply.code(500).send({ error: "Internal server error" });
});

const port = Number(process.env.PORT ?? 3000);
try {
  await app.listen({ port, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  await prisma.$disconnect();
  process.exit(1);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}

export { app, prisma };