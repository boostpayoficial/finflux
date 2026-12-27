/**
 * Dedicated Web Worker for local client-side LLM (runs completely off the main thread
 * so the UI never freezes on desktop or budget mobile devices).
 */
let llmPipeline = null;
let initPromise = null;
const MODEL_ID = 'onnx-community/Qwen2.5-0.5B-Instruct';

async function loadModel() {
  if (llmPipeline) {
    self.postMessage({
      type: 'progress',
      payload: { status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'IA pronta no dispositivo' },
    });
    return llmPipeline;
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      self.postMessage({
        type: 'progress',
        payload: { status: 'downloading', progress: 2, loaded: 0, total: 0, stage: 'Inicializando motor de IA local...' },
      });

      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      env.useBrowserCache = true;

      // Throttle WASM threads to max 2 so we NEVER starve the OS / browser UI
      if (env.backends?.onnx?.wasm) {
        const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 2;
        env.backends.onnx.wasm.numThreads = Math.min(2, Math.max(1, Math.floor(cores / 4)));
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
              status: 'downloading',
              progress: pct,
              loaded: totalLoaded,
              total: totalSize,
              stage: `Baixando modelo local (${fileKey.split('/').pop()})...`,
            },
          });
        } else if (info.status === 'initiate') {
          self.postMessage({
            type: 'progress',
            payload: {
              status: 'downloading',
              progress: Math.max(3, Math.round(info.progress || 3)),
              loaded: 0,
              total: 0,
              stage: 'Conectando ao cache local...',
            },
          });
        } else if (info.status === 'done') {
          self.postMessage({
            type: 'progress',
            payload: { status: 'loading', progress: 96, loaded: 0, total: 0, stage: 'Carregando modelo em segundo plano...' },
          });
        }
      };

      // Prefer WASM q4 with capped threads for predictable stability & low RAM on all devices
      llmPipeline = await pipeline('text-generation', MODEL_ID, {
        dtype: 'q4',
        device: 'wasm',
        progress_callback: progressCallback,
      });

      self.postMessage({
        type: 'progress',
        payload: { status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'Ambiente de IA pronto!' },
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
          stage: 'Falha ao baixar o modelo local.',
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
        temperature: payload.temperature ?? 0.3,
        top_p: payload.topP ?? 0.9,
      });
      const text = String(output?.[0]?.generated_text?.at(-1)?.content || '').trim();
      self.postMessage({ id, ok: true, text });
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
  }
});
