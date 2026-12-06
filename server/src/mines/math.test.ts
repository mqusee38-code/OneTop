import { describe, expect, it } from "vitest";
import {
  BOARD_SIZE,
  calculatePayout,
  combination,
  generateMinePositions,
  payoutMultiplier,
  survivalProbability,
  validateCellIndex,
  validateMinesConfig
} from "./math.js";

describe("Mines combinatorics", () => {
  it("calculates combinations exactly for the board range", () => {
    expect(combination(25, 0)).toBe(1);
    expect(combination(25, 1)).toBe(25);
    expect(combination(25, 2)).toBe(300);
    expect(combination(25, 25)).toBe(1);
  });

  it("uses the requested survival probability formula", () => {
    expect(survivalProbability(1, 1)).toBeCloseTo(24 / 25, 12);
    expect(survivalProbability(3, 2)).toBeCloseTo((22 * 21) / (25 * 24), 12);
    expect(survivalProbability(24, 1)).toBeCloseTo(1 / 25, 12);
    expect(survivalProbability(5, 0)).toBe(1);
  });

  it("applies a fixed 1% house edge to the fair multiplier", () => {
    expect(payoutMultiplier(1, 1)).toBeCloseTo(0.99 / 0.96, 12);
    expect(payoutMultiplier(24, 1)).toBeCloseTo(24.75, 12);
    expect(payoutMultiplier(4, 0)).toBe(0.99);
  });

  it("rounds virtual-coin payouts down to an integer", () => {
    expect(calculatePayout(100, 1, 1)).toBe(Math.floor(100 * (0.99 / 0.96)));
    expect(calculatePayout(100, 24, 1)).toBe(2475);
  });
});

describe("Mines validation and board generation", () => {
  it("accepts valid settings and rejects invalid settings", () => {
    expect(() => validateMinesConfig(3, 100)).not.toThrow();
    expect(() => validateMinesConfig(0, 100)).toThrow();
    expect(() => validateMinesConfig(25, 100)).toThrow();
    expect(() => validateMinesConfig(3, 0)).toThrow();
    expect(() => validateMinesConfig(3, 1.5)).toThrow();
  });

  it("generates the requested number of unique valid mine cells", () => {
    for (let mineCount = 1; mineCount < BOARD_SIZE; mineCount += 1) {
      const positions = generateMinePositions(mineCount);
      expect(positions).toHaveLength(mineCount);
      expect(new Set(positions).size).toBe(mineCount);
      expect(positions.every((cell) => cell >= 0 && cell < BOARD_SIZE)).toBe(true);
    }
  });

  it("rejects invalid cell indexes", () => {
    expect(() => validateCellIndex(0)).not.toThrow();
    expect(() => validateCellIndex(24)).not.toThrow();
    expect(() => validateCellIndex(-1)).toThrow();
    expect(() => validateCellIndex(25)).toThrow();
    expect(() => validateCellIndex(1.2)).toThrow();
  });

  it("does not allow cash out before a safe cell is opened", () => {
    expect(() => calculatePayout(100, 3, 0)).toThrow();
  });
});