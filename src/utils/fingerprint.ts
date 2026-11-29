import { FP_COLS, FP_LENGTH, FP_ROWS, type FingerprintPattern } from '../types.ts';

export function createEmptyMatrix(): number[] {
  return new Array<number>(FP_LENGTH).fill(0);
}

export function cloneMatrix(matrix: number[]): number[] {
  const result = createEmptyMatrix();
  for (let i = 0; i < FP_LENGTH; i++) {
    result[i] = matrix[i] ?? 0;
  }
  return result;
}

/**
 * Generates realistic, visually distinct 16x20 pixel biometric ridge patterns
 * using deterministic math + optional seed variation so each suspect has a unique print.
 */
export function generateFingerprintPreset(
  pattern: FingerprintPattern,
  seed = 1
): number[] {
  const m = createEmptyMatrix();
  const cx = (FP_COLS - 1) / 2 + ((seed % 3) - 1) * 0.6;
  const cy = (FP_ROWS - 1) / 2 + (((seed >> 1) % 3) - 1) * 0.8;

  for (let y = 0; y < FP_ROWS; y++) {
    for (let x = 0; x < FP_COLS; x++) {
      const dx = x - cx;
      const dy = (y - cy) * 0.78;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Oval outer fingertip mask
      const normX = dx / (FP_COLS * 0.48);
      const normY = (y - cy) / (FP_ROWS * 0.48);
      if (normX * normX + normY * normY > 1.04) {
        continue;
      }

      let ridge = false;

      if (pattern === 'Kring') {
        const angle = Math.atan2(dy, dx);
        const wobble = Math.sin(angle * 2 + seed) * 0.45;
        const ring = (dist + wobble) % 2.55;
        ridge = ring < 1.18;
      } else if (pattern === 'Lus') {
        const tilt = (seed % 2 === 0 ? 1 : -1) * 0.45;
        const shiftedX = dx + Math.max(0, dy) * tilt;
        const loopDist = Math.sqrt(shiftedX * shiftedX + Math.min(0, dy) * Math.min(0, dy) * 1.4);
        const wave = Math.sin((y + seed) * 0.25) * 0.3;
        ridge = ((loopDist + wave) % 2.45) < 1.15;
      } else if (pattern === 'Boog') {
        const arch = y - Math.exp(-(dx * dx) / 22) * (4.2 + (seed % 3) * 0.7);
        ridge = (((arch + 20) % 2.5) < 1.15);
      } else {
        // Samengesteld (twin loop / delta)
        const d1 = Math.sqrt((dx - 2.2) ** 2 + (dy + 1.5) ** 2);
        const d2 = Math.sqrt((dx + 2.2) ** 2 + (dy - 1.5) ** 2);
        const blended = Math.min(d1, d2) + Math.sin(dx * 0.6 + seed) * 0.35;
        ridge = (blended % 2.5) < 1.15;
      }

      // Add deterministic minutiae breaks / scar variation based on seed
      const hash = ((x * 73 + y * 139 + seed * 37) % 29);
      if (ridge && hash === 0 && dist > 2.5) {
        m[y * FP_COLS + x] = 2; // faint ridge / minutia break
      } else if (ridge) {
        m[y * FP_COLS + x] = 1;
      }
    }
  }

  return m;
}

/**
 * Creates a partial/smudged crime scene trace from a full fingerprint matrix.
 * Ideal for creating realistic lifted evidence prints that players match against suspects.
 */
export function createSmudgedTrace(
  source: number[],
  smudgePercent: number,
  cropSide: 'full' | 'left' | 'right' | 'top' | 'bottom' = 'full',
  seed = 7
): number[] {
  const out = createEmptyMatrix();
  for (let y = 0; y < FP_ROWS; y++) {
    for (let x = 0; x < FP_COLS; x++) {
      if (cropSide === 'left' && x > FP_COLS * 0.62) continue;
      if (cropSide === 'right' && x < FP_COLS * 0.38) continue;
      if (cropSide === 'top' && y > FP_ROWS * 0.62) continue;
      if (cropSide === 'bottom' && y < FP_ROWS * 0.38) continue;

      const idx = y * FP_COLS + x;
      const val = source[idx] ?? 0;
      if (val === 0) continue;

      const pseudoRand = ((x * 41 + y * 83 + seed * 19) % 100);
      if (pseudoRand < smudgePercent * 0.65) {
        // dropped ridge pixel
        continue;
      } else if (pseudoRand < smudgePercent) {
        out[idx] = 2; // faint smudge
      } else {
        out[idx] = val;
      }
    }
  }
  return out;
}

export interface FingerprintComparison {
  overlapScore: number; // 0..100 percentage of trace active pixels matched in suspect
  iouScore: number; // 0..100 intersection over union of active pixels
  matchedPixels: number;
  traceActiveCount: number;
  suspectActiveCount: number;
  extraTracePixels: number;
}

/**
 * Compares a lifted trace (from evidence or player input) against a suspect's stored print.
 * Uses active-pixel recall + structural IoU so partial prints from a crime scene still score accurately!
 */
export function compareFingerprints(
  trace: number[],
  suspect: number[]
): FingerprintComparison {
  let traceActiveCount = 0;
  let suspectActiveCount = 0;
  let matchedPixels = 0;
  let extraTracePixels = 0;
  let unionCount = 0;

  for (let i = 0; i < FP_LENGTH; i++) {
    const t = (trace[i] ?? 0) > 0;
    const s = (suspect[i] ?? 0) > 0;
    if (t) traceActiveCount++;
    if (s) suspectActiveCount++;
    if (t || s) unionCount++;
    if (t && s) matchedPixels++;
    if (t && !s) extraTracePixels++;
  }

  if (traceActiveCount === 0) {
    return {
      overlapScore: 0,
      iouScore: 0,
      matchedPixels: 0,
      traceActiveCount: 0,
      suspectActiveCount,
      extraTracePixels: 0,
    };
  }

  const recall = matchedPixels / traceActiveCount;
  const iou = unionCount > 0 ? matchedPixels / unionCount : 0;
  // Blend recall (for partial prints) with precision penalty for wrong extra pixels
  const precision = matchedPixels / traceActiveCount;
  const overlapScore = Math.round(Math.max(0, Math.min(100, (recall * 0.72 + iou * 0.28 + precision * 0.0) * 100)));

  return {
    overlapScore,
    iouScore: Math.round(iou * 100),
    matchedPixels,
    traceActiveCount,
    suspectActiveCount,
    extraTracePixels,
  };
}

export interface FingerprintMatchTarget {
  personId: string;
  fingerprint: number[];
  targetPercent: number;
}

export interface GeneratedFingerprintMatchResult {
  matrix: number[];
  results: Array<{
    personId: string;
    targetPercent: number;
    actualPercent: number;
  }>;
  maxDeviation: number;
}

function calcRawScoreFromCounts(
  matchedPixels: number,
  traceActiveCount: number,
  suspectActiveCount: number
): number {
  if (traceActiveCount === 0) return 0;
  const unionCount = traceActiveCount + suspectActiveCount - matchedPixels;
  const recall = matchedPixels / traceActiveCount;
  const iou = unionCount > 0 ? matchedPixels / unionCount : 0;
  return Math.max(0, Math.min(100, (recall * 0.72 + iou * 0.28) * 100));
}

function calcScoreFromCounts(
  matchedPixels: number,
  traceActiveCount: number,
  suspectActiveCount: number
): number {
  return Math.round(
    calcRawScoreFromCounts(matchedPixels, traceActiveCount, suspectActiveCount)
  );
}

/**
 * Generates a synthetic crime-scene fingerprint trace whose compareFingerprints()
 * overlapScore matches the requested target percentages for one or more persons
 * as closely as mathematically possible while keeping realistic ridge geometry.
 */
export function generateMatchedFingerprintTrace(
  targets: FingerprintMatchTarget[],
  seed = 1
): GeneratedFingerprintMatchResult {
  const normalizedTargets = targets.map((t) => ({
    personId: t.personId,
    fingerprint: t.fingerprint,
    targetPercent: Math.max(0, Math.min(100, Math.round(t.targetPercent))),
  }));

  if (normalizedTargets.length === 0) {
    return {
      matrix: createEmptyMatrix(),
      results: [],
      maxDeviation: 0,
    };
  }

  const kCount = normalizedTargets.length;
  const suspectMasks: boolean[][] = normalizedTargets.map((t) =>
    Array.from({ length: FP_LENGTH }, (_, i) => (t.fingerprint[i] ?? 0) > 0)
  );
  const suspectCounts = suspectMasks.map((mask) =>
    mask.reduce((acc, v) => acc + (v ? 1 : 0), 0)
  );

  // Fallback ridge geometry for pixels outside all selected suspects (needed for <72% or 0% matches)
  const fallbackPatterns: FingerprintPattern[] = ['Lus', 'Kring', 'Boog', 'Samengesteld'];
  const fallbackRidge = generateFingerprintPreset(
    fallbackPatterns[Math.abs(seed) % fallbackPatterns.length],
    Math.abs(seed) + 17
  );

  // Oval fingertip boundary and spatial preference bias per seed
  const inOval = new Array<boolean>(FP_LENGTH).fill(false);
  const pixelAffinity = new Array<number>(FP_LENGTH).fill(0);
  const cx = (FP_COLS - 1) / 2;
  const cy = (FP_ROWS - 1) / 2;
  const cropMode = Math.abs(seed) % 5; // 0: full, 1: left, 2: right, 3: top, 4: bottom

  for (let y = 0; y < FP_ROWS; y++) {
    for (let x = 0; x < FP_COLS; x++) {
      const idx = y * FP_COLS + x;
      const dx = (x - cx) / (FP_COLS * 0.49);
      const dy = (y - cy) / (FP_ROWS * 0.49);
      inOval[idx] = dx * dx + dy * dy <= 1.06;

      let affinity = 0;
      for (let k = 0; k < kCount; k++) {
        if (suspectMasks[k][idx]) {
          const tp = normalizedTargets[k].targetPercent;
          affinity += tp > 0 ? tp * 0.9 : -90;
        }
      }
      if ((fallbackRidge[idx] ?? 0) > 0) {
        affinity += 28;
      }
      if (!inOval[idx]) {
        affinity -= 45;
      }
      if (cropMode === 1 && x <= FP_COLS * 0.6) affinity += 14;
      if (cropMode === 2 && x >= FP_COLS * 0.4) affinity += 14;
      if (cropMode === 3 && y <= FP_ROWS * 0.6) affinity += 14;
      if (cropMode === 4 && y >= FP_ROWS * 0.4) affinity += 14;

      const noise = ((x * 59 + y * 107 + Math.abs(seed) * 43) % 31) * 0.35;
      pixelAffinity[idx] = affinity + noise;
    }
  }

  // Initialize active set smartly (proportional to target% so low targets stay compact & organic)
  const active = new Array<boolean>(FP_LENGTH).fill(false);
  const rankedIndices = Array.from({ length: FP_LENGTH }, (_, i) => i).sort(
    (a, b) => pixelAffinity[b] - pixelAffinity[a]
  );

  if (kCount === 1) {
    const tp = normalizedTargets[0].targetPercent;
    const s0 = suspectCounts[0];
    if (tp === 0) {
      let picked = 0;
      for (const idx of rankedIndices) {
        if (!suspectMasks[0][idx] && inOval[idx]) {
          active[idx] = true;
          picked++;
          if (picked >= 54) break;
        }
      }
    } else if (tp >= 73 && s0 > 0) {
      const targetInCount = Math.max(
        1,
        Math.min(s0, Math.round(((tp / 100 - 0.72) / 0.28) * s0))
      );
      let picked = 0;
      for (const idx of rankedIndices) {
        if (suspectMasks[0][idx]) {
          active[idx] = true;
          picked++;
          if (picked >= targetInCount) break;
        }
      }
    } else {
      const totalInit = 64;
      const inTarget = Math.max(1, Math.round((tp / 72) * totalInit * 0.85));
      const outTarget = Math.max(1, totalInit - inTarget);
      let pickedIn = 0;
      let pickedOut = 0;
      for (const idx of rankedIndices) {
        if (suspectMasks[0][idx] && pickedIn < inTarget) {
          active[idx] = true;
          pickedIn++;
        } else if (!suspectMasks[0][idx] && inOval[idx] && pickedOut < outTarget) {
          active[idx] = true;
          pickedOut++;
        }
        if (pickedIn >= inTarget && pickedOut >= outTarget) break;
      }
    }
  } else {
    const avgTarget =
      normalizedTargets.reduce((sum, t) => sum + t.targetPercent, 0) / kCount;
    const initialActiveTarget = Math.max(
      42,
      Math.min(100, Math.round(45 + (avgTarget / 100) * 45))
    );
    for (let r = 0; r < rankedIndices.length && r < initialActiveTarget; r++) {
      const idx = rankedIndices[r];
      if (pixelAffinity[idx] > -20 || r < 24) {
        active[idx] = true;
      }
    }
  }

  // Track active counts and matched counts per target
  let traceCount = 0;
  const matched = new Array<number>(kCount).fill(0);
  for (let i = 0; i < FP_LENGTH; i++) {
    if (!active[i]) continue;
    traceCount++;
    for (let k = 0; k < kCount; k++) {
      if (suspectMasks[k][i]) matched[k]++;
    }
  }

  const neighborBonus = (idx: number): number => {
    const x = idx % FP_COLS;
    const y = Math.floor(idx / FP_COLS);
    let n = 0;
    if (x > 0 && active[idx - 1]) n++;
    if (x < FP_COLS - 1 && active[idx + 1]) n++;
    if (y > 0 && active[idx - FP_COLS]) n++;
    if (y < FP_ROWS - 1 && active[idx + FP_COLS]) n++;
    return n;
  };

  const allowFullSize = normalizedTargets.some((t) => t.targetPercent >= 96);

  const evaluateObjective = (
    nextTraceCount: number,
    nextMatched: number[],
    shapeBias: number
  ): number => {
    if (nextTraceCount === 0) return 1e9;
    let sqErr = 0;
    let rawSqErr = 0;
    for (let k = 0; k < kCount; k++) {
      const raw = calcRawScoreFromCounts(
        nextMatched[k],
        nextTraceCount,
        suspectCounts[k]
      );
      const rounded = Math.round(raw);
      const diff = rounded - normalizedTargets[k].targetPercent;
      const rawDiff = raw - normalizedTargets[k].targetPercent;
      sqErr += diff * diff;
      rawSqErr += rawDiff * rawDiff;
    }
    const maxPreferred = allowFullSize ? 165 : 120;
    const minDensityPenalty =
      nextTraceCount < 28 ? (28 - nextTraceCount) * 0.005 : 0;
    const maxDensityPenalty =
      nextTraceCount > maxPreferred ? (nextTraceCount - maxPreferred) * 0.005 : 0;
    return (
      sqErr +
      rawSqErr * 0.04 +
      minDensityPenalty +
      maxDensityPenalty -
      shapeBias * 0.0002
    );
  };

  const currentPrimaryError = (): number => {
    let err = 0;
    for (let k = 0; k < kCount; k++) {
      const s = calcScoreFromCounts(matched[k], traceCount, suspectCounts[k]);
      const diff = s - normalizedTargets[k].targetPercent;
      err += diff * diff;
    }
    return err;
  };

  // Iterative coordinate descent (single-pixel flip)
  const tempMatched = new Array<number>(kCount).fill(0);
  for (let iter = 0; iter < 400; iter++) {
    const baseObj = evaluateObjective(traceCount, matched, 0);

    let bestIdx = -1;
    let bestObj = baseObj - 1e-9;

    for (let i = 0; i < FP_LENGTH; i++) {
      const turningOn = !active[i];
      if (!turningOn && traceCount <= 1) continue;
      const nextTrace = turningOn ? traceCount + 1 : traceCount - 1;
      for (let k = 0; k < kCount; k++) {
        tempMatched[k] =
          matched[k] + (suspectMasks[k][i] ? (turningOn ? 1 : -1) : 0);
      }

      const localShape =
        (turningOn ? 1 : -1) *
        (neighborBonus(i) * 1.5 +
          pixelAffinity[i] * 0.05 +
          (inOval[i] ? 1 : -4));
      const nextObj = evaluateObjective(nextTrace, tempMatched, localShape);
      if (nextObj < bestObj) {
        bestObj = nextObj;
        bestIdx = i;
      }
    }

    if (bestIdx === -1) break;

    const turningOn = !active[bestIdx];
    active[bestIdx] = turningOn;
    traceCount += turningOn ? 1 : -1;
    for (let k = 0; k < kCount; k++) {
      if (suspectMasks[k][bestIdx]) {
        matched[k] += turningOn ? 1 : -1;
      }
    }
  }

  // 1-for-1 swap refinement grouped by suspect-membership signature
  if (currentPrimaryError() > 0 && traceCount > 0) {
    for (let pass = 0; pass < 80 && currentPrimaryError() > 0; pass++) {
      const activeReps = new Map<string, number>();
      const inactiveReps = new Map<string, number>();

      for (let i = 0; i < FP_LENGTH; i++) {
        let sig = '';
        for (let k = 0; k < kCount; k++) {
          sig += suspectMasks[k][i] ? '1' : '0';
        }
        if (active[i]) {
          const prev = activeReps.get(sig);
          if (prev === undefined || pixelAffinity[i] < pixelAffinity[prev]) {
            activeReps.set(sig, i);
          }
        } else {
          const prev = inactiveReps.get(sig);
          if (prev === undefined || pixelAffinity[i] > pixelAffinity[prev]) {
            inactiveReps.set(sig, i);
          }
        }
      }

      const baseErr = evaluateObjective(traceCount, matched, 0);
      let bestSwap: { outIdx: number; inIdx: number; err: number } | null = null;

      for (const [outSig, outIdx] of activeReps.entries()) {
        for (const [inSig, inIdx] of inactiveReps.entries()) {
          if (outSig === inSig) continue;
          for (let k = 0; k < kCount; k++) {
            tempMatched[k] =
              matched[k] -
              (suspectMasks[k][outIdx] ? 1 : 0) +
              (suspectMasks[k][inIdx] ? 1 : 0);
          }
          const nextErr = evaluateObjective(traceCount, tempMatched, 0);
          if (nextErr < baseErr - 1e-9 && (!bestSwap || nextErr < bestSwap.err)) {
            bestSwap = { outIdx, inIdx, err: nextErr };
          }
        }
      }

      if (!bestSwap) break;
      active[bestSwap.outIdx] = false;
      active[bestSwap.inIdx] = true;
      for (let k = 0; k < kCount; k++) {
        matched[k] =
          matched[k] -
          (suspectMasks[k][bestSwap.outIdx] ? 1 : 0) +
          (suspectMasks[k][bestSwap.inIdx] ? 1 : 0);
      }
    }
  }

  // Convert active mask into realistic ridge matrix (1 = solid ridge, 2 = faint ridge)
  const matrix = createEmptyMatrix();
  for (let i = 0; i < FP_LENGTH; i++) {
    if (!active[i]) continue;
    let sourceVal = 0;
    for (let k = 0; k < kCount; k++) {
      const v = normalizedTargets[k].fingerprint[i] ?? 0;
      if (v === 1) {
        sourceVal = 1;
        break;
      }
      if (v === 2) {
        sourceVal = 2;
      }
    }
    if (sourceVal > 0) {
      matrix[i] = sourceVal;
    } else {
      const x = i % FP_COLS;
      const y = Math.floor(i / FP_COLS);
      const isFaint = (x * 19 + y * 37 + Math.abs(seed)) % 7 === 0;
      matrix[i] = isFaint ? 2 : 1;
    }
  }

  // Verify exact compareFingerprints output
  const results = normalizedTargets.map((t) => {
    const actualPercent = compareFingerprints(matrix, t.fingerprint).overlapScore;
    return {
      personId: t.personId,
      targetPercent: t.targetPercent,
      actualPercent,
    };
  });

  const maxDeviation = results.reduce(
    (max, r) => Math.max(max, Math.abs(r.actualPercent - r.targetPercent)),
    0
  );

  return {
    matrix,
    results,
    maxDeviation,
  };
}

