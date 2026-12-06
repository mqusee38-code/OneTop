import { randomUUID } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  calculatePayout,
  generateMinePositions,
  validateCellIndex,
  validateMinesConfig
} from "./math.js";

export class GameError extends Error {
  constructor(message: string, public readonly statusCode = 400) {
    super(message);
    this.name = "GameError";
  }
}

const publicRound = (round: {
  id: string;
  status: string;
  bet: bigint;
  mineCount: number;
  openedCells: Prisma.JsonValue;
  payout: bigint;
}) => ({
  id: round.id,
  status: round.status,
  bet: round.bet.toString(),
  mineCount: round.mineCount,
  openedCells: round.openedCells,
  payout: round.payout.toString()
});

export async function getOrCreateUser(
  db: PrismaClient,
  telegram: { id: number; username?: string; first_name: string; last_name?: string; photo_url?: string }
) {
  return db.user.upsert({
    where: { telegramId: String(telegram.id) },
    create: {
      telegramId: String(telegram.id),
      username: telegram.username,
      firstName: telegram.first_name,
      lastName: telegram.last_name,
      photoUrl: telegram.photo_url,
      wallet: { create: { balance: 1000n } }
    },
    update: {
      username: telegram.username,
      firstName: telegram.first_name,
      lastName: telegram.last_name,
      photoUrl: telegram.photo_url
    },
    include: { wallet: true }
  });
}

export async function startMinesRound(
  db: PrismaClient,
  userId: string,
  bet: number,
  mineCount: number,
  requestKey: string
) {
  validateMinesConfig(mineCount, bet);
  if (!/^[a-zA-Z0-9:_-]{8,128}$/.test(requestKey)) throw new GameError("Invalid idempotency key");
  const idempotencyKey = `mines-start:${userId}:${requestKey}`;

  return db.$transaction(async (tx) => {
    const prior = await tx.gameRound.findUnique({ where: { idempotencyKey } });
    if (prior) {
      if (prior.bet !== BigInt(bet) || prior.mineCount !== mineCount) throw new GameError("Idempotency key was already used for different settings", 409);
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      return { round: publicRound(prior), balance: wallet.balance.toString(), replayed: true };
    }

    const wallet = await tx.wallet.findUnique({ where: { userId } });
    if (!wallet) throw new GameError("Wallet not found", 404);
    const amount = BigInt(bet);
    const debit = await tx.wallet.updateMany({
      where: { userId, balance: { gte: amount } },
      data: { balance: { decrement: amount }, version: { increment: 1 } }
    });
    if (debit.count !== 1) throw new GameError("Insufficient virtual coins", 409);

    const updatedWallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
    const round = await tx.gameRound.create({
      data: {
        userId, bet: amount, mineCount,
        minePositions: generateMinePositions(mineCount),
        openedCells: [],
        idempotencyKey
      }
    });
    await tx.transaction.create({
      data: {
        userId, type: "START_GAME", amount: -amount,
        balanceAfter: updatedWallet.balance,
        idempotencyKey: `ledger:${idempotencyKey}`,
        gameRoundId: round.id
      }
    });
    return { round: publicRound(round), balance: updatedWallet.balance.toString(), replayed: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function openMinesCell(
  db: PrismaClient,
  userId: string,
  roundId: string,
  cellIndex: number,
  requestKey: string
) {
  validateCellIndex(cellIndex);
  if (!/^[a-zA-Z0-9:_-]{8,128}$/.test(requestKey)) throw new GameError("Invalid idempotency key");
  const idempotencyKey = `mines-open:${userId}:${requestKey}`;

  return db.$transaction(async (tx) => {
    const prior = await tx.gameAction.findUnique({ where: { idempotencyKey } });
    if (prior) {
      if (prior.roundId !== roundId || prior.cellIndex !== cellIndex) throw new GameError("Idempotency key was already used for a different action", 409);
      const round = await tx.gameRound.findFirstOrThrow({ where: { id: roundId, userId } });
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      return { round: publicRound(round), balance: wallet.balance.toString(), replayed: true, hitMine: round.status === "LOST" };
    }

    const round = await tx.gameRound.findFirst({ where: { id: roundId, userId, status: "ACTIVE" } });
    if (!round) throw new GameError("Active round not found", 404);
    const opened = Array.isArray(round.openedCells) ? round.openedCells as number[] : [];
    if (opened.includes(cellIndex)) throw new GameError("Cell already opened", 409);
    const mines = round.minePositions as number[];
    if (mines.includes(cellIndex)) {
      const lost = await tx.gameRound.update({
        where: { id: round.id },
        data: { status: "LOST", openedCells: [...opened, cellIndex] }
      });
      await tx.gameAction.create({ data: { userId, roundId: round.id, type: "OPEN_CELL", cellIndex, idempotencyKey } });
      return {
        round: { ...publicRound(lost), revealedMines: mines },
        balance: (await tx.wallet.findUniqueOrThrow({ where: { userId } })).balance.toString(),
        replayed: false, hitMine: true
      };
    }

    const safeOpened = [...opened, cellIndex];
    const updated = await tx.gameRound.update({
      where: { id: round.id },
      data: { openedCells: safeOpened }
    });
    await tx.gameAction.create({ data: { userId, roundId: round.id, type: "OPEN_CELL", cellIndex, idempotencyKey } });
    return {
      round: publicRound(updated),
      balance: (await tx.wallet.findUniqueOrThrow({ where: { userId } })).balance.toString(),
      replayed: false, hitMine: false
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function cashOutMinesRound(
  db: PrismaClient,
  userId: string,
  roundId: string,
  requestKey: string
) {
  if (!/^[a-zA-Z0-9:_-]{8,128}$/.test(requestKey)) throw new GameError("Invalid idempotency key");
  const idempotencyKey = `mines-cashout:${userId}:${requestKey}`;

  return db.$transaction(async (tx) => {
    const prior = await tx.transaction.findUnique({ where: { idempotencyKey } });
    if (prior) {
      if (prior.gameRoundId !== roundId) throw new GameError("Idempotency key was already used for a different round", 409);
      const round = await tx.gameRound.findFirstOrThrow({ where: { id: roundId, userId } });
      const wallet = await tx.wallet.findUniqueOrThrow({ where: { userId } });
      return { round: publicRound(round), balance: wallet.balance.toString(), replayed: true };
    }

    const round = await tx.gameRound.findFirst({ where: { id: roundId, userId, status: "ACTIVE" } });
    if (!round) throw new GameError("Active round not found", 404);
    const opened = Array.isArray(round.openedCells) ? round.openedCells as number[] : [];
    if (opened.length === 0) throw new GameError("Open at least one safe cell before cashing out");
    const payout = BigInt(calculatePayout(Number(round.bet), round.mineCount, opened.length));
    const completed = await tx.gameRound.updateMany({
      where: { id: round.id, userId, status: "ACTIVE" },
      data: { status: "WON", payout }
    });
    if (completed.count !== 1) throw new GameError("Round has already been settled", 409);

    const wallet = await tx.wallet.update({
      where: { userId },
      data: { balance: { increment: payout }, version: { increment: 1 } }
    });
    const settled = await tx.gameRound.findUniqueOrThrow({ where: { id: round.id } });
    await tx.transaction.create({
      data: {
        userId, type: "CASH_OUT", amount: payout,
        balanceAfter: wallet.balance, idempotencyKey, gameRoundId: round.id
      }
    });
    return { round: publicRound(settled), balance: wallet.balance.toString(), replayed: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export function newRequestKey(): string {
  return randomUUID();
}