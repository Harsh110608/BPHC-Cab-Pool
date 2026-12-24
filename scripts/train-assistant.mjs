import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT_DIR, 'scripts', 'assistant-training-data.json');
const MODEL_OUT_PATH = path.join(ROOT_DIR, 'src', 'assistant', 'assistant-model.json');

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

export function normalizeText(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFeatureCounts(text) {
  const normalized = normalizeText(text);
  const counts = new Map();
  if (!normalized) return counts;

  const words = normalized.split(' ').filter(Boolean);
  const add = (feat) => counts.set(feat, (counts.get(feat) ?? 0) + 1);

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

function buildVectorizer(samples, labels) {
  const dfMap = new Map();
  const classDfMap = new Map();
  const docCounts = samples.map((s) => extractFeatureCounts(s.text));

  for (let i = 0; i < samples.length; i += 1) {
    const counts = docCounts[i];
    const intent = samples[i].intent;
    for (const feat of counts.keys()) {
      dfMap.set(feat, (dfMap.get(feat) ?? 0) + 1);
      let perClass = classDfMap.get(feat);
      if (!perClass) {
        perClass = new Map();
        classDfMap.set(feat, perClass);
      }
      perClass.set(intent, (perClass.get(intent) ?? 0) + 1);
    }
  }

  const scored = [];
  for (const [feat, df] of dfMap.entries()) {
    const isWord = feat.startsWith('w:');
    const isBigram = feat.startsWith('b:');
    const isC3 = feat.startsWith('c3:');
    const isC4 = feat.startsWith('c4:');

    const eligible =
      (isWord && df >= 2) ||
      (isBigram && df >= 2) ||
      (isC3 && df >= 3) ||
      (isC4 && df >= 4);
    if (!eligible) continue;

    // Score feature by concentration in top class (purity * log(1 + df)) + balanced type boost
    const perClass = classDfMap.get(feat);
    let maxClassCount = 0;
    for (const cnt of perClass.values()) {
      if (cnt > maxClassCount) maxClassCount = cnt;
    }
    const purity = maxClassCount / df;
    const typeBoost = isWord ? 0.55 : isBigram ? 0.45 : isC3 ? 0.25 : 0.1;
    const score = purity * Math.log(1 + df) + typeBoost;
    scored.push({ feat, score });
  }

  scored.sort((a, b) => b.score - a.score || a.feat.localeCompare(b.feat));
  const maxFeatures = Math.min(820, scored.length);
  const vocab = scored.slice(0, maxFeatures).map((item) => item.feat);
  vocab.sort();

  const vocabIndex = new Map(vocab.map((feat, idx) => [feat, idx]));
  const totalDocs = samples.length;
  const idf = vocab.map((feat) => {
    const df = dfMap.get(feat) ?? 1;
    return Math.log((1 + totalDocs) / (1 + df)) + 1;
  });

  return { vocab, vocabIndex, idf };
}

function vectorizeSparse(text, vocabIndex, idf) {
  const counts = extractFeatureCounts(text);
  const entries = [];
  let normSq = 0;

  for (const [feat, tf] of counts.entries()) {
    const idx = vocabIndex.get(feat);
    if (idx === undefined) continue;
    const weighted = tf * idf[idx];
    entries.push([idx, weighted]);
    normSq += weighted * weighted;
  }

  if (normSq > 0) {
    const invNorm = 1 / Math.sqrt(normSq);
    for (let i = 0; i < entries.length; i += 1) {
      entries[i][1] *= invNorm;
    }
  }

  return entries;
}

function softmax(logits) {
  let maxLogit = -Infinity;
  for (let i = 0; i < logits.length; i += 1) {
    if (logits[i] > maxLogit) maxLogit = logits[i];
  }
  const exps = new Array(logits.length);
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

function trainSoftmaxModel(trainSamples, labels, vocabSize, vocabIndex, idf, rng, opts = {}) {
  const epochs = opts.epochs ?? 750;
  const learningRate = opts.learningRate ?? 1.6;
  const l2Reg = opts.l2Reg ?? 0.0005;
  const l1Reg = opts.l1Reg ?? 0.00012;

  const numClasses = labels.length;
  const labelToIdx = new Map(labels.map((label, idx) => [label, idx]));

  const weights = Array.from({ length: numClasses }, () =>
    Array.from({ length: vocabSize }, () => (rng() - 0.5) * 0.01)
  );
  const biases = new Array(numClasses).fill(0);

  const vectors = trainSamples.map((s) => ({
    x: vectorizeSparse(s.text, vocabIndex, idf),
    y: labelToIdx.get(s.intent),
  }));

  const n = vectors.length;
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const gradW = Array.from({ length: numClasses }, () => new Float64Array(vocabSize));
    const gradB = new Float64Array(numClasses);

    for (let i = 0; i < n; i += 1) {
      const { x, y } = vectors[i];
      const logits = new Array(numClasses);
      for (let c = 0; c < numClasses; c += 1) {
        let z = biases[c];
        const wc = weights[c];
        for (let k = 0; k < x.length; k += 1) {
          z += wc[x[k][0]] * x[k][1];
        }
        logits[c] = z;
      }

      const probs = softmax(logits);
      for (let c = 0; c < numClasses; c += 1) {
        const diff = probs[c] - (c === y ? 1 : 0);
        gradB[c] += diff;
        const gwc = gradW[c];
        for (let k = 0; k < x.length; k += 1) {
          gwc[x[k][0]] += diff * x[k][1];
        }
      }
    }

    const lrStep = learningRate * (1 - (0.35 * epoch) / epochs);
    for (let c = 0; c < numClasses; c += 1) {
      biases[c] -= lrStep * (gradB[c] / n);
      const wc = weights[c];
      const gwc = gradW[c];
      for (let j = 0; j < vocabSize; j += 1) {
        const regTerm = l2Reg * wc[j];
        const updated = wc[j] - lrStep * (gwc[j] / n + regTerm);
        const l1Shrink = lrStep * l1Reg;
        if (updated > l1Shrink) {
          wc[j] = updated - l1Shrink;
        } else if (updated < -l1Shrink) {
          wc[j] = updated + l1Shrink;
        } else {
          wc[j] = 0;
        }
      }
    }
  }

  return { weights, biases };
}

function predictIndex(text, vocabIndex, idf, weights, biases) {
  const x = vectorizeSparse(text, vocabIndex, idf);
  const logits = new Array(weights.length);
  for (let c = 0; c < weights.length; c += 1) {
    let z = biases[c];
    const wc = weights[c];
    for (let k = 0; k < x.length; k += 1) {
      z += wc[x[k][0]] * x[k][1];
    }
    logits[c] = z;
  }
  const probs = softmax(logits);
  let bestIdx = 0;
  let bestProb = -1;
  for (let c = 0; c < probs.length; c += 1) {
    if (probs[c] > bestProb) {
      bestProb = probs[c];
      bestIdx = c;
    }
  }
  return { idx: bestIdx, prob: bestProb };
}

function roundNum(val, decimals = 3) {
  const factor = 10 ** decimals;
  const rounded = Math.round(val * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function main() {
  const rawJson = fs.readFileSync(DATA_PATH, 'utf8');
  const parsed = JSON.parse(rawJson);
  const intentsObj = parsed.intents;
  const labels = Object.keys(intentsObj);

  const allSamples = [];
  const trainSplit = [];
  const valSplit = [];
  const rng = createRng(20261224);

  for (const label of labels) {
    const utterances = intentsObj[label];
    const bucket = utterances.map((text) => ({ intent: label, text }));
    shuffleInPlace(bucket, rng);
    const valCount = Math.max(1, Math.round(bucket.length * 0.15));
    for (let i = 0; i < bucket.length; i += 1) {
      allSamples.push(bucket[i]);
      if (i < valCount) {
        valSplit.push(bucket[i]);
      } else {
        trainSplit.push(bucket[i]);
      }
    }
  }

  // 1. Stratified 85/15 Validation Evaluation
  const valVec = buildVectorizer(trainSplit, labels);
  const valModel = trainSoftmaxModel(
    trainSplit,
    labels,
    valVec.vocab.length,
    valVec.vocabIndex,
    valVec.idf,
    createRng(42)
  );

  let correct = 0;
  const mistakes = [];
  for (const sample of valSplit) {
    const pred = predictIndex(
      sample.text,
      valVec.vocabIndex,
      valVec.idf,
      valModel.weights,
      valModel.biases
    );
    const predLabel = labels[pred.idx];
    if (predLabel === sample.intent) {
      correct += 1;
    } else {
      mistakes.push(`"${sample.text}" (expected ${sample.intent}, got ${predLabel} @ ${pred.prob.toFixed(2)})`);
    }
  }

  const valAcc = ((correct / valSplit.length) * 100).toFixed(1);
  console.log(`Dataset: ${allSamples.length} utterances across ${labels.length} intents`);
  console.log(`Validation (85/15 stratified, n=${valSplit.length}): ${correct}/${valSplit.length} (${valAcc}%)`);
  if (mistakes.length > 0) {
    console.log('Misclassified validation examples:\n  - ' + mistakes.join('\n  - '));
  }

  // 2. Retrain on 100% of dataset & prune weights
  const fullVec = buildVectorizer(allSamples, labels);
  const fullModel = trainSoftmaxModel(
    allSamples,
    labels,
    fullVec.vocab.length,
    fullVec.vocabIndex,
    fullVec.idf,
    createRng(42)
  );

  let keptWeights = 0;
  const totalWeights = labels.length * fullVec.vocab.length;
  const prunedWeights = fullModel.weights.map((row) =>
    row.map((w) => {
      if (Math.abs(w) < 0.005) return 0;
      keptWeights += 1;
      return roundNum(w, 3);
    })
  );

  const exportObj = {
    labels,
    vocab: fullVec.vocab,
    idf: fullVec.idf.map((v) => roundNum(v, 3)),
    weights: prunedWeights,
    biases: fullModel.biases.map((b) => roundNum(b, 3)),
  };

  fs.mkdirSync(path.dirname(MODEL_OUT_PATH), { recursive: true });
  const serialized = JSON.stringify(exportObj);
  fs.writeFileSync(MODEL_OUT_PATH, serialized, 'utf8');

  const rawBytes = Buffer.byteLength(serialized, 'utf8');
  const gzipBytes = zlib.gzipSync(serialized).length;
  console.log(`Vocabulary size: ${fullVec.vocab.length} features`);
  console.log(`Non-zero weights after pruning (<0.005): ${keptWeights}/${totalWeights}`);
  console.log(
    `Exported ${path.relative(ROOT_DIR, MODEL_OUT_PATH)}: ${(rawBytes / 1024).toFixed(2)} KB raw (${(gzipBytes / 1024).toFixed(2)} KB gzipped)`
  );
}

main();
