import { FactorKind } from '@prisma/client';
import { fc, fco, globalYield } from '../technical-sheets/calculation/factors';
import { CalculationError } from '../technical-sheets/calculation/units';

export interface TrialMeasurements {
  pb: number;
  pl: number;
  pc: number;
}

export interface TrialFactors {
  fc: number;
  fco: number;
  globalYield: number;
}

export interface AggregatedTrials {
  count: number;
  totalPb: number;
  totalPl: number;
  totalPc: number;
  fc: number | null;
  fco: number | null;
  globalYield: number | null;
  minFco: number | null;
  maxFco: number | null;
}

export function computeTrialFactors(m: TrialMeasurements): TrialFactors {
  return {
    fc: fc(m.pb, m.pl),
    fco: fco(m.pc, m.pl),
    globalYield: globalYield(m.pc, m.pb),
  };
}

/**
 * Aggregates trials by summing the raw weights (ΣPC/ΣPL, ΣPB/ΣPL,
 * ΣPC/ΣPB), which is not the same as averaging per-trial factors.
 */
export function aggregateTrials(trials: TrialMeasurements[]): AggregatedTrials {
  if (trials.length === 0) {
    return {
      count: 0,
      totalPb: 0,
      totalPl: 0,
      totalPc: 0,
      fc: null,
      fco: null,
      globalYield: null,
      minFco: null,
      maxFco: null,
    };
  }

  let totalPb = 0;
  let totalPl = 0;
  let totalPc = 0;
  let minFco: number | null = null;
  let maxFco: number | null = null;

  for (const trial of trials) {
    totalPb += trial.pb;
    totalPl += trial.pl;
    totalPc += trial.pc;

    const trialFco = fco(trial.pc, trial.pl);
    minFco = minFco === null ? trialFco : Math.min(minFco, trialFco);
    maxFco = maxFco === null ? trialFco : Math.max(maxFco, trialFco);
  }

  return {
    count: trials.length,
    totalPb,
    totalPl,
    totalPc,
    fc: fc(totalPb, totalPl),
    fco: fco(totalPc, totalPl),
    globalYield: globalYield(totalPc, totalPb),
    minFco,
    maxFco,
  };
}

export function factorValueForKind(
  kind: FactorKind,
  aggregate: AggregatedTrials,
): number {
  const value = {
    [FactorKind.FC]: aggregate.fc,
    [FactorKind.FCO]: aggregate.fco,
    [FactorKind.GLOBAL]: aggregate.globalYield,
  }[kind];

  if (value === null || value === undefined) {
    throw new CalculationError('Sem ensaios para calcular o fator');
  }

  return value;
}
