/**
 * Dedicated Web Worker running a TRUE local Vision-Language Model (VLM):
 * `HuggingFaceTB/SmolVLM-256M-Instruct` (ONNX via `onnx-community/SmolVLM-256M-Instruct`).
 *
 * - Reads receipt/invoice/comprovante PIXELS directly (no Tesseract OCR!)
 * - Also handles text-only prompts (financial summaries & PDF statement batch enrichment)
 * - Runs 100% off the main thread with WASM threads capped at max 2 so UI stays fluid.
 */
const MODEL_ID = 'HuggingFaceTB/SmolVLM-256M-Instruct';

let processor = null;
let model = null;
let RawImageClass = null;
let initPromise = null;

function postProgress(payload) {
  self.postMessage({ type: 'progress', payload });
}

async function loadVLM() {
  if (model && processor) {
    postProgress({ status: 'ready', progress: 100, loaded: 0, total: 0, stage: 'IA de Visão pronta no dispositivo' });
    return { processor, model };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      postProgress({
        status: 'downloading',
        progress: 2,
        loaded: 0,
        total: 0,
        stage: 'Inicializando modelo de visão (SmolVLM)...',
      });

      const { AutoProcessor, AutoModelForVision2Seq, RawImage, env } = await import('@huggingface/transformers');
      RawImageClass = RawImage;
      env.allowLocalModels = false;
      env.useBrowserCache = true;

      // Cap WASM threads to max 2 so we never freeze the OS / browser UI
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
          postProgress({
            status: 'downloading',
            progress: pct,
            loaded: totalLoaded,
            total: totalSize,
            stage: `Baixando IA de Visão (${fileKey.split('/').pop()})...`,
          });
        } else if (info.status === 'initiate') {
          postProgress({
            status: 'downloading',
            progress: Math.max(3, Math.round(info.progress || 3)),
            loaded: 0,
            total: 0,
            stage: 'Conectando ao cache local...',
          });
        } else if (info.status === 'done') {
          postProgress({
            status: 'loading',
            progress: 96,
            loaded: 0,
            total: 0,
            stage: 'Carregando modelo de visão na memória...',
          });
        }
      };

      processor = await AutoProcessor.from_pretrained(MODEL_ID, {
        progress_callback: progressCallback,
      });

      const hasWebGPU = typeof navigator !== 'undefined' && Boolean(navigator.gpu);
      const dtypeConfig = {
        embed_tokens: 'fp16',
        vision_encoder: 'q4',
        decoder_model_merged: 'q4',
      };

      if (hasWebGPU) {
        try {
          model = await AutoModelForVision2Seq.from_pretrained(MODEL_ID, {
            dtype: dtypeConfig,
            device: 'webgpu',
            progress_callback: progressCallback,
          });
        } catch (gpuErr) {
          console.warn('[VLM] WebGPU fallback to WASM:', gpuErr);
          model = await AutoModelForVision2Seq.from_pretrained(MODEL_ID, {
            dtype: dtypeConfig,
            device: 'wasm',
            progress_callback: progressCallback,
          });
        }
      } else {
        model = await AutoModelForVision2Seq.from_pretrained(MODEL_ID, {
          dtype: dtypeConfig,
          device: 'wasm',
          progress_callback: progressCallback,
        });
      }

      postProgress({
        status: 'ready',
        progress: 100,
        loaded: 0,
        total: 0,
        stage: 'IA de Visão pronta!',
      });

      return { processor, model };
    } catch (err) {
      initPromise = null;
      postProgress({
        status: 'error',
        progress: 0,
        loaded: 0,
        total: 0,
        stage: 'Falha ao baixar o modelo de visão.',
        error: err?.message || String(err),
      });
      throw err;
    }
  })();

  return initPromise;
}

async function generateFromVision(imageBlob, systemPrompt, userPrompt, maxNewTokens = 180) {
  const { processor: proc, model: mdl } = await loadVLM();
  const image = await RawImageClass.fromBlob(imageBlob);

  const messages = [
    {
      role: 'user',
      content: [
        { type: 'image' },
        { type: 'text', text: `${systemPrompt}\n\n${userPrompt}` },
      ],
    },
  ];

  const prompt = proc.apply_chat_template(messages, { add_generation_prompt: true });
  const inputs = await proc(prompt, [image]);
  const promptLen = inputs.input_ids.dims[1];

  const outputIds = await mdl.generate({
    ...inputs,
    do_sample: false,
    max_new_tokens: maxNewTokens,
  });

  const generatedIds = outputIds.slice(null, [promptLen, null]);
  const decoded = proc.batch_decode(generatedIds, { skip_special_tokens: true });
  return String(decoded?.[0] || '').trim();
}

async function generateFromText(messages, maxNewTokens = 160) {
  const { processor: proc, model: mdl } = await loadVLM();
  const prompt = proc.apply_chat_template(messages, { add_generation_prompt: true });
  const inputs = await proc(prompt);
  const promptLen = inputs.input_ids.dims[1];

  const outputIds = await mdl.generate({
    ...inputs,
    do_sample: false,
    max_new_tokens: maxNewTokens,
  });

  const generatedIds = outputIds.slice(null, [promptLen, null]);
  const decoded = proc.batch_decode(generatedIds, { skip_special_tokens: true });
  return String(decoded?.[0] || '').trim();
}

self.addEventListener('message', async (event) => {
  const { id, type, payload } = event.data || {};

  if (type === 'init') {
    try {
      await loadVLM();
      self.postMessage({ id, ok: true });
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
    return;
  }

  if (type === 'vision_generate') {
    try {
      const text = await generateFromVision(
        payload.imageBlob,
        payload.systemPrompt || '',
        payload.userPrompt || '',
        payload.maxNewTokens || 180
      );
      self.postMessage({ id, ok: true, text });
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
    return;
  }

  if (type === 'generate') {
    try {
      const text = await generateFromText(payload.messages, payload.maxNewTokens || 150);
      self.postMessage({ id, ok: true, text });
    } catch (err) {
      self.postMessage({ id, ok: false, error: err?.message || String(err) });
    }
  }
});
