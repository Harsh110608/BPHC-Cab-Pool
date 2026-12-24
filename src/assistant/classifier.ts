import rawModel from './assistant-model.json';

interface AssistantModel {
  labels: string[];
  vocab: string[];
  idf: number[];
  weights: number[][];
  biases: number[];
}

export interface ClassificationResult {
  intent: string;
  rawIntent: string;
  confidence: number;
  runnerUpConfidence: number;
  maxCabIntentConfidence: number;
}

const NON_CAB_INTENTS = new Set(['out_of_scope', 'small_talk', 'greeting', 'thanks']);

const model = rawModel as AssistantModel;
const vocabIndex = new Map<string, number>(model.vocab.map((feat, idx) => [feat, idx]));

const MAX_ASSISTANT_INPUT_CHARS = 400;

function normalizeText(text: string): string {
  return text
    .slice(0, MAX_ASSISTANT_INPUT_CHARS)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractFeatureCounts(text: string): Map<string, number> {
  const normalized = normalizeText(text);
  const counts = new Map<string, number>();
  if (!normalized) return counts;

  const words = normalized.split(' ').filter(Boolean);
  const add = (feat: string) => counts.set(feat, (counts.get(feat) ?? 0) + 1);

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    add(`w:${word}`);

    if (i + 1 < words.length) {
      add(`b:${word}_${words[i + 1]}`);
    }

    const padded = `^${word}$`;
    if (padded.length >= 3) {
      for (let k = 0; k <= padded.length - 3; k += 1) {
        add(`c3:${padded.slice(k, k + 3)}`);
      }
    }
    if (padded.length >= 4) {
      for (let k = 0; k <= padded.length - 4; k += 1) {
        add(`c4:${padded.slice(k, k + 4)}`);
      }
    }
  }

  return counts;
}

function softmax(logits: number[]): number[] {
  let maxLogit = -Infinity;
  for (let i = 0; i < logits.length; i += 1) {
    if (logits[i] > maxLogit) maxLogit = logits[i];
  }
  const exps = new Array<number>(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i += 1) {
    const val = Math.exp(logits[i] - maxLogit);
    exps[i] = val;
    sum += val;
  }
  for (let i = 0; i < exps.length; i += 1) {
    exps[i] /= sum;
  }
  return exps;
}

export function classifyMessage(text: string): ClassificationResult {
  const safeText = typeof text === 'string' ? text.slice(0, MAX_ASSISTANT_INPUT_CHARS) : '';
  const counts = extractFeatureCounts(safeText);
  if (counts.size === 0) {
    return {
      intent: 'fallback',
      rawIntent: 'fallback',
      confidence: 0,
      runnerUpConfidence: 0,
      maxCabIntentConfidence: 0,
    };
  }

  const sparseEntries: Array<[number, number]> = [];
  let normSq = 0;
  for (const [feat, tf] of counts.entries()) {
    const idx = vocabIndex.get(feat);
    if (idx === undefined) continue;
    const weighted = tf * model.idf[idx];
    sparseEntries.push([idx, weighted]);
    normSq += weighted * weighted;
  }

  if (sparseEntries.length === 0 || normSq === 0) {
    return {
      intent: 'fallback',
      rawIntent: 'fallback',
      confidence: 0,
      runnerUpConfidence: 0,
      maxCabIntentConfidence: 0,
    };
  }

  const invNorm = 1 / Math.sqrt(normSq);
  for (let i = 0; i < sparseEntries.length; i += 1) {
    sparseEntries[i][1] *= invNorm;
  }

  const numClasses = model.labels.length;
  const logits = new Array<number>(numClasses);
  for (let c = 0; c < numClasses; c += 1) {
    let z = model.biases[c] ?? 0;
    const wc = model.weights[c];
    for (let k = 0; k < sparseEntries.length; k += 1) {
      const [idx, val] = sparseEntries[k];
      z += (wc[idx] ?? 0) * val;
    }
    logits[c] = z;
  }

  const probs = softmax(logits);
  let top1Idx = 0;
  let top1Prob = -1;
  let top2Prob = -1;
  let maxCabIntentConfidence = 0;

  for (let c = 0; c < numClasses; c += 1) {
    const p = probs[c];
    if (!NON_CAB_INTENTS.has(model.labels[c]) && p > maxCabIntentConfidence) {
      maxCabIntentConfidence = p;
    }
    if (p > top1Prob) {
      top2Prob = top1Prob;
      top1Prob = p;
      top1Idx = c;
    } else if (p > top2Prob) {
      top2Prob = p;
    }
  }

  const safeTop2 = Math.max(0, top2Prob);
  const rawIntent = model.labels[top1Idx];
  const confident =
    top1Prob >= 0.5 || (top1Prob >= 0.42 && top1Prob - safeTop2 >= 0.14);

  return {
    intent: confident ? rawIntent : 'fallback',
    rawIntent,
    confidence: top1Prob,
    runnerUpConfidence: safeTop2,
    maxCabIntentConfidence,
  };
}
