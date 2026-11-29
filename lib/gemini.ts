import { GoogleGenAI } from '@google/genai';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

export interface ClassifiedGeminiError {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
}

function extractUpstreamPayload(error: unknown): {
  status?: number;
  apiStatus?: string;
  message: string;
} {
  const errObj = error as { status?: number; code?: number; message?: string } | null;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
      ? errObj.message
      : String(error ?? '');

  let status = typeof errObj?.status === 'number' ? errObj.status : undefined;
  let apiStatus: string | undefined;
  let parsedMessage = rawMessage;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; status?: string; message?: string };
      };
      if (typeof parsed?.error?.code === 'number') status = parsed.error.code;
      if (typeof parsed?.error?.status === 'string') apiStatus = parsed.error.status;
      if (typeof parsed?.error?.message === 'string') parsedMessage = parsed.error.message;
    } catch {
      // Keep raw message if not valid JSON
    }
  }

  return { status, apiStatus, message: parsedMessage };
}

export function classifyGeminiError(error: unknown): ClassifiedGeminiError {
  const { status, apiStatus, message } = extractUpstreamPayload(error);
  const upperMsg = message.toUpperCase();
  const upperApiStatus = (apiStatus ?? '').toUpperCase();

  if (message.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 503,
      code: 'API_KEY_MISSING',
      message:
        'Gemini API key is not configured on the server. Please check your key in Settings > Secrets.',
      retryable: false,
    };
  }

  if (
    status === 429 ||
    upperApiStatus === 'RESOURCE_EXHAUSTED' ||
    upperMsg.includes('RESOURCE_EXHAUSTED') ||
    upperMsg.includes('EXCEEDED YOUR CURRENT QUOTA') ||
    upperMsg.includes('RATE LIMIT')
  ) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Gemini API quota or rate limit was reached (429 RESOURCE_EXHAUSTED). Wait a few moments and retry, or select a billing-enabled API key in Settings > Secrets to increase your quota.',
      retryable: true,
    };
  }

  if (
    status === 403 ||
    upperApiStatus === 'PERMISSION_DENIED' ||
    upperMsg.includes('PERMISSION_DENIED') ||
    upperMsg.includes('API_KEY_INVALID') ||
    upperMsg.includes('API KEY NOT VALID')
  ) {
    return {
      status: status === 400 ? 400 : 403,
      code: upperMsg.includes('API_KEY_INVALID') ? 'API_KEY_INVALID' : 'PERMISSION_DENIED',
      message:
        'Gemini API rejected the configured key (403/400). Please check or select a valid API key in Settings > Secrets.',
      retryable: false,
    };
  }

  if (status === 404 || upperApiStatus === 'NOT_FOUND') {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      message: 'The requested Gemini model is unavailable. Please retry or check model configuration.',
      retryable: false,
    };
  }

  if (status === 503 || status === 504 || upperApiStatus === 'UNAVAILABLE' || upperMsg.includes('TIMED OUT')) {
    return {
      status: status === 504 || upperMsg.includes('TIMED OUT') ? 504 : 503,
      code: upperMsg.includes('TIMED OUT') ? 'REQUEST_TIMEOUT' : 'SERVICE_UNAVAILABLE',
      message: 'Gemini API is temporarily overloaded or timed out. Please retry in a few seconds.',
      retryable: true,
    };
  }

  return {
    status: status && status >= 400 && status < 600 ? status : 500,
    code: upperApiStatus || 'GEMINI_API_ERROR',
    message: message || 'Unable to complete Gemini API request.',
    retryable: status === 500 || status === 502 || status === 503,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithOptionalTimeout<T>(promise: Promise<T>, timeoutMs?: number): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) {
    return promise;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini request timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runGeminiWithRetry<T>(
  operation: (model: string) => Promise<T>,
  options: {
    primaryModel?: string;
    fallbackModel?: string;
    retriesPerModel?: number;
    baseDelayMs?: number;
    timeoutMs?: number;
  } = {}
): Promise<{ result: T; model: string }> {
  const primaryModel = options.primaryModel ?? PRIMARY_GEMINI_MODEL;
  const fallbackModel = options.fallbackModel ?? FALLBACK_GEMINI_MODEL;
  const retriesPerModel = options.retriesPerModel ?? 1;
  const baseDelayMs = options.baseDelayMs ?? 700;
  const timeoutMs = options.timeoutMs;

  const models =
    fallbackModel && fallbackModel !== primaryModel
      ? [primaryModel, fallbackModel]
      : [primaryModel];

  let lastError: unknown = null;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    for (let attempt = 0; attempt <= retriesPerModel; attempt++) {
      try {
        const result = await runWithOptionalTimeout(operation(model), timeoutMs);
        return { result, model };
      } catch (err) {
        lastError = err;
        const classified = classifyGeminiError(err);

        // Do not retry non-retryable client/auth errors
        if (!classified.retryable) {
          throw err;
        }

        // On quota exhaustion (429) or timeout, move quickly to fallback model
        if (attempt < retriesPerModel) {
          await sleep(baseDelayMs * (attempt + 1));
          continue;
        }
      }
    }
  }

  throw lastError;
}
