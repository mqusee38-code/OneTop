CREATE TYPE "LedgerType" AS ENUM ('START_GAME', 'CASH_OUT', 'DAILY_BONUS', 'MISSION_REWARD', 'REFERRAL_REWARD', 'ADMIN_ADJUSTMENT');
CREATE TYPE "GameType" AS ENUM ('MINES');
CREATE TYPE "GameActionType" AS ENUM ('OPEN_CELL');
CREATE TYPE "GameStatus" AS ENUM ('ACTIVE', 'WON', 'LOST', 'CANCELLED');

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "telegramId" TEXT NOT NULL,
  "username" TEXT,
  "firstName" TEXT,
  "lastName" TEXT,
  "photoUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Wallet" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "balance" BIGINT NOT NULL DEFAULT 1000,
  "version" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Wallet_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "GameRound" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" "GameType" NOT NULL DEFAULT 'MINES',
  "status" "GameStatus" NOT NULL DEFAULT 'ACTIVE',
  "bet" BIGINT NOT NULL,
  "mineCount" INTEGER NOT NULL,
  "minePositions" JSONB NOT NULL,
  "openedCells" JSONB NOT NULL DEFAULT '[]',
  "payout" BIGINT NOT NULL DEFAULT 0,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GameRound_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Transaction" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" "LedgerType" NOT NULL,
  "amount" BIGINT NOT NULL,
  "balanceAfter" BIGINT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "gameRoundId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "GameAction" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "roundId" TEXT NOT NULL,
  "type" "GameActionType" NOT NULL,
  "cellIndex" INTEGER,
  "idempotencyKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GameAction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "User_telegramId_key" ON "User"("telegramId");
CREATE UNIQUE INDEX "Wallet_userId_key" ON "Wallet"("userId");
CREATE UNIQUE INDEX "GameRound_idempotencyKey_key" ON "GameRound"("idempotencyKey");
CREATE UNIQUE INDEX "Transaction_idempotencyKey_key" ON "Transaction"("idempotencyKey");
CREATE UNIQUE INDEX "GameAction_idempotencyKey_key" ON "GameAction"("idempotencyKey");
CREATE INDEX "Transaction_userId_createdAt_idx" ON "Transaction"("userId", "createdAt");
CREATE INDEX "Transaction_gameRoundId_idx" ON "Transaction"("gameRoundId");
CREATE INDEX "GameRound_userId_status_createdAt_idx" ON "GameRound"("userId", "status", "createdAt");
CREATE INDEX "GameAction_userId_roundId_createdAt_idx" ON "GameAction"("userId", "roundId", "createdAt");

ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GameRound" ADD CONSTRAINT "GameRound_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_gameRoundId_fkey" FOREIGN KEY ("gameRoundId") REFERENCES "GameRound"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GameAction" ADD CONSTRAINT "GameAction_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "GameRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;
