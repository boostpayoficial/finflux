/**
 * Dedicated Web Worker for local client-side LLM (runs completely off the main thread
 * so the UI never freezes on desktop or budget mobile devices).
 *
 * Caching strategy:
 * - On first run, downloads model into Cache API (`transformers-cache`) and requests persistent storage.
 * - On every subsequent open, detects the cached ONNX weights directly in Cache API and loads with
 *   `local_files_only: true` (ZERO re-download, ZERO unnecessary network requests!).
 * - Falls back to remote download ONLY if the cache is missing or corrupted.
 */
let llmPipeline = null;
let initPromise = null;
const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

async function hasModelInBrowserCache() {
  try {
    if (typeof caches === 'undefined') return false;
    const cacheNames = await caches.keys();
    for (const name of cacheNames) {
      if (!name.includes('transformers')) continue;
      const cache = await caches.open(name);
      const keys = await cache.keys();
      const hasOnnxWeight = keys.some(
        (req) =>
          req.url.includes('Qwen2.5-0.5B-Instruct') &&
          req.url.endsWith('.onnx')
      );
      if (hasOnnxWeight) return true;
    }
  } catch (err) {
    console.warn('[AI Cache Check]', err);
  }
  return false;
}

async function loadModel() {
  if (llmPipeline) {
    self.postMessage({
      type: 'progress',
      payload: { status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'Assistente pronto!' },
    });
    return llmPipeline;
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const cachedAlready = await hasModelInBrowserCache();

      self.postMessage({
        type: 'progress',
        payload: {
          status: cachedAlready ? 'loading' : 'downloading',
          progress: cachedAlready ? 50 : 2,
          loaded: 0,
          total: 0,
          fromCache: cachedAlready,
          stage: cachedAlready ? 'Abrindo assistente...' : 'Preparando seu assistente...',
        },
      });

      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      env.cacheKey = 'transformers-cache';

      // Balanced WASM threading: cap to 2 on mobile phones (keeps UI silky smooth),
      // allow up to 6 on desktops for faster inference.
      if (env.backends?.onnx?.wasm) {
        const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 2;
        const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
        env.backends.onnx.wasm.numThreads = isMobile
          ? Math.min(2, Math.max(1, Math.floor(cores / 4)))
          : Math.min(6, Math.max(2, Math.floor(cores / 2)));
      }

      const fileProgress = new Map();
      const progressCallback = (info) => {
        if (!info) return;
        const fileKey = info.file || 'model';
        if (info.status === 'progress' && info.total > 0) {
          fileProgress.set(fileKey, { loaded: info.loaded || 0, total: info.total || 0 });
          let totalLoaded = 0;
          let totalSize = 0;
          for (const val of fileProgress.values()) {
            totalLoaded += val.loaded;
            totalSize += val.total;
          }
          const pct = totalSize > 0
            ? Math.min(97, Math.max(3, Math.round((totalLoaded / totalSize) * 100)))
            : Math.round(info.progress || 5);
          self.postMessage({
            type: 'progress',
            payload: {
              status: cachedAlready ? 'loading' : 'downloading',
              progress: cachedAlready ? Math.max(50, pct) : pct,
              loaded: cachedAlready ? 0 : totalLoaded,
              total: cachedAlready ? 0 : totalSize,
              fromCache: cachedAlready,
              stage: cachedAlready ? 'Abrindo assistente...' : 'Preparando recursos inteligentes...',
            },
          });
        } else if (info.status === 'done') {
          self.postMessage({
            type: 'progress',
            payload: {
              status: 'loading',
              progress: 96,
              loaded: 0,
              total: 0,
              fromCache: cachedAlready,
              stage: 'Finalizando configuração...',
            },
          });
        }
      };

      // Strictly try local cache first when weights are already stored on device!
      if (cachedAlready) {
        try {
          llmPipeline = await pipeline('text-generation', MODEL_ID, {
            dtype: 'q4',
            device: 'wasm',
            local_files_only: true,
            progress_callback: progressCallback,
          });
        } catch (cacheErr) {
          console.warn('[AI] Cache incompleto, recarregando:', cacheErr);
          llmPipeline = await pipeline('text-generation', MODEL_ID, {
            dtype: 'q4',
            device: 'wasm',
            local_files_only: false,
            progress_callback: progressCallback,
          });
        }
      } else {
        llmPipeline = await pipeline('text-generation', MODEL_ID, {
          dtype: 'q4',
          device: 'wasm',
          progress_callback: progressCallback,
        });
      }

      self.postMessage({
        type: 'progress',
        payload: { status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'Assistente pronto!' },
      });

      return llmPipeline;
    } catch (err) {
      initPromise = null;
      self.postMessage({
        type: 'progress',
        payload: {
          status: 'error',
          progress: 0,
          loaded: 0,
          total: 0,
          stage: 'Falha ao preparar o assistente.',
          error: err?.message || String(err),
        },
      });
      throw err;
    }
  })();

  return initPromise;
}

self.addEventListener('message', async (event) => {
  const { id, type, payload } = event.data || {};

  if (type === 'init') {
    try {
      await loadModel();
      self.postMessage({ id, ok: true });
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
    return;
  }

  if (type === 'generate') {
    try {
      const pipe = await loadModel();
      const output = await pipe(payload.messages, {
        max_new_tokens: payload.maxNewTokens || 140,
        do_sample: Boolean(payload.doSample),
        temperature: payload.temperature ?? 0.0,
        top_p: payload.topP ?? 0.9,
      });
      const text = String(output?.[0]?.generated_text?.at(-1)?.content || '').trim();
      self.postMessage({ id, ok: true, text });
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
  }
});
