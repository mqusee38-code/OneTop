import { randomInt } from "node:crypto";

export const BOARD_SIZE = 25;
export const HOUSE_EDGE = 0.01;
export const MAX_BET = 1_000_000_000;

export class MinesInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MinesInputError";
  }
}

function assertInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new MinesInputError(`${name} must be a safe integer`);
  }
}

export function combination(n: number, r: number): number {
  assertInteger(n, "n");
  assertInteger(r, "r");
  if (n < 0 || r < 0 || r > n) return 0;
  const k = Math.min(r, n - r);
  let result = 1;
  for (let i = 1; i <= k; i += 1) {
    result = (result * (n - k + i)) / i;
  }
  return result;
}

export function validateMinesConfig(mineCount: number, bet: number): void {
  assertInteger(mineCount, "mineCount");
  assertInteger(bet, "bet");
  if (mineCount < 1 || mineCount >= BOARD_SIZE) {
    throw new MinesInputError("mineCount must be between 1 and 24");
  }
  if (bet < 1 || bet > MAX_BET) {
    throw new MinesInputError(`bet must be between 1 and ${MAX_BET}`);
  }
}

export function survivalProbability(mineCount: number, safeOpened: number): number {
  assertInteger(mineCount, "mineCount");
  assertInteger(safeOpened, "safeOpened");
  if (mineCount < 1 || mineCount >= BOARD_SIZE) {
    throw new MinesInputError("mineCount must be between 1 and 24");
  }
  if (safeOpened < 0 || safeOpened > BOARD_SIZE - mineCount) {
    throw new MinesInputError("safeOpened is outside the possible range");
  }
  return combination(BOARD_SIZE - mineCount, safeOpened) /
    combination(BOARD_SIZE, safeOpened);
}

export function payoutMultiplier(mineCount: number, safeOpened: number): number {
  if (safeOpened === 0) return 1 - HOUSE_EDGE;
  const probability = survivalProbability(mineCount, safeOpened);
  if (probability <= 0) throw new MinesInputError("No surviving combinations remain");
  return (1 - HOUSE_EDGE) / probability;
}

export function calculatePayout(bet: number, mineCount: number, safeOpened: number): number {
  assertInteger(bet, "bet");
  if (bet < 1 || bet > MAX_BET) throw new MinesInputError("Invalid bet");
  if (safeOpened < 1) throw new MinesInputError("At least one safe cell must be opened");
  const amount = Math.floor(bet * payoutMultiplier(mineCount, safeOpened));
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new MinesInputError("Payout exceeds the supported integer range");
  }
  return amount;
}

/** Selects unique mine cells with a cryptographically secure RNG. */
export function generateMinePositions(mineCount: number): number[] {
  if (!Number.isSafeInteger(mineCount) || mineCount < 1 || mineCount >= BOARD_SIZE) {
    throw new MinesInputError("mineCount must be between 1 and 24");
  }
  const cells = Array.from({ length: BOARD_SIZE }, (_, index) => index);
  for (let i = 0; i < mineCount; i += 1) {
    const j = randomInt(i, BOARD_SIZE);
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  return cells.slice(0, mineCount).sort((a, b) => a - b);
}

export function validateCellIndex(cellIndex: number): void {
  if (!Number.isSafeInteger(cellIndex) || cellIndex < 0 || cellIndex >= BOARD_SIZE) {
    throw new MinesInputError("cellIndex must be an integer from 0 to 24");
  }
}