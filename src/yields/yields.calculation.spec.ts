import { FactorKind } from '@prisma/client';
import { CalculationError } from '../technical-sheets/calculation/units';
import {
  aggregateTrials,
  computeTrialFactors,
  factorValueForKind,
} from './yields.calculation';

const trials = [
  { pb: 5.5, pl: 5, pc: 3.6 },
  { pb: 5.4, pl: 5, pc: 3.5 },
  { pb: 5.6, pl: 5.1, pc: 3.6 },
];

describe('yields.calculation', () => {
  it('calcula FC, FCo e rendimento global de um ensaio', () => {
    const result = computeTrialFactors({ pb: 5.5, pl: 5, pc: 3.6 });
    expect(result.fc).toBeCloseTo(1.1, 10);
    expect(result.fco).toBeCloseTo(0.72, 10);
    expect(result.globalYield).toBeCloseTo(3.6 / 5.5, 10);
  });

  it('aceita FCo maior que 1 (absorção)', () => {
    const result = computeTrialFactors({ pb: 1, pl: 1, pc: 1.2 });
    expect(result.fco).toBeCloseTo(1.2, 10);
  });

  it('recusa ensaio com PL zero', () => {
    expect(() => computeTrialFactors({ pb: 1, pl: 0, pc: 1 })).toThrow(
      CalculationError,
    );
  });

  it('agrega três ensaios por ΣPC/ΣPL com mínimo e máximo de FCo', () => {
    const result = aggregateTrials(trials);

    expect(result.count).toBe(3);
    expect(result.totalPb).toBeCloseTo(16.5, 10);
    expect(result.totalPl).toBeCloseTo(15.1, 10);
    expect(result.totalPc).toBeCloseTo(10.7, 10);
    expect(result.fc).toBeCloseTo(16.5 / 15.1, 10);
    expect(result.fco).toBeCloseTo(10.7 / 15.1, 10);
    expect(result.globalYield).toBeCloseTo(10.7 / 16.5, 10);
    expect(result.minFco).toBeCloseTo(3.5 / 5, 10);
    expect(result.maxFco).toBeCloseTo(3.6 / 5, 10);
  });

  it('devolve agregação vazia (sem NaN) quando não há ensaios', () => {
    expect(aggregateTrials([])).toEqual({
      count: 0,
      totalPb: 0,
      totalPl: 0,
      totalPc: 0,
      fc: null,
      fco: null,
      globalYield: null,
      minFco: null,
      maxFco: null,
    });
  });

  it('escolhe o valor do fator conforme o tipo', () => {
    const aggregate = aggregateTrials(trials);
    expect(factorValueForKind(FactorKind.FC, aggregate)).toBeCloseTo(
      16.5 / 15.1,
      10,
    );
    expect(factorValueForKind(FactorKind.FCO, aggregate)).toBeCloseTo(
      10.7 / 15.1,
      10,
    );
    expect(factorValueForKind(FactorKind.GLOBAL, aggregate)).toBeCloseTo(
      10.7 / 16.5,
      10,
    );
  });

  it('recusa criar valor de fator a partir de agregação vazia', () => {
    expect(() =>
      factorValueForKind(FactorKind.FCO, aggregateTrials([])),
    ).toThrow(CalculationError);
  });
});
