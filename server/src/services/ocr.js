import path from 'node:path';
import { createRequire } from 'node:module';
import { createWorker } from 'tesseract.js';

// Розпізнавання тексту на фото документа нейромережею Tesseract (LSTM, українська модель).
// Усе виконується на нашому сервері: модель встановлюється разом із npm-залежностями,
// тому фото документа не передається стороннім сервісам і ключі API не потрібні.
const require = createRequire(import.meta.url);
const MODEL_DIR = path.join(path.dirname(require.resolve('@tesseract.js-data/ukr/package.json')), '4.0.0_best_int');
const LSTM_ONLY = 1;
const TIMEOUT_MS = 60_000;

async function run(image) {
  // Воркер створюється на одне фото і завершується: у паузах пам'ять сервера вільна
  const worker = await createWorker('ukr', LSTM_ONLY, {
    langPath: MODEL_DIR,
    cacheMethod: 'none',
    errorHandler: () => {}, // помилка повертається через проміс, а не зупиняє сервер
  });
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Розпізнавання триває надто довго')), TIMEOUT_MS);
    });
    // rotateAuto вирівнює невеликий нахил фото
    const { data } = await Promise.race([worker.recognize(image, { rotateAuto: true }), timeout]);
    return { text: data.text || '', confidence: (data.confidence || 0) / 100 };
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

// Фото обробляються по черзі, щоб кілька заявок одночасно не вичерпали пам'ять
let queue = Promise.resolve();
export function recognizeText(image) {
  const job = queue.then(() => run(image));
  queue = job.catch(() => {});
  return job;
}
