const DEFAULT_PAUSE_S = 60;
const MAX_PAUSE_S = 60 * 60;

/** Small client for any OpenAI-style chat API. Every caller must have a fallback for when it throws. */
export class Llm {
  #pausedUntil = {};
  #left = {}; // model -> requests left today, as the provider last told us

  constructor({ apiKey, baseUrl, models, fetch = globalThis.fetch }) {
    this.enabled = Boolean(apiKey);
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
    this.models = models;
    this.fetch = fetch;
  }

  /** False when there is no key, while waiting out a rate limit, or when `keep` or fewer requests are left for more important jobs. */
  available(use = 'main', { keep = 0 } = {}) {
    const model = this.models[use];
    if (keep && (this.#left[model] ?? Infinity) <= keep) return false;
    return this.enabled && Date.now() >= (this.#pausedUntil[model] ?? 0);
  }

  async complete({ use = 'main', system, user, timeoutMs = 5000, maxTokens = 800 }) {
    if (!this.available(use)) throw new Error('AI is not available right now');
    const model = this.models[use];
    const res = await this.fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        max_completion_tokens: maxTokens,
        reasoning_effort: 'low',
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const left = res.headers?.get('x-ratelimit-remaining-requests');
    if (left) this.#left[model] = Number(left);
    if (res.status === 429) {
      const seconds = Number(res.headers.get('retry-after')) || DEFAULT_PAUSE_S;
      this.#pausedUntil[model] = Date.now() + Math.min(seconds, MAX_PAUSE_S) * 1000;
    }
    if (!res.ok) throw new Error(`AI request failed with status ${res.status}`);
    const text = (await res.json()).choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error('AI sent an empty reply');
    return text;
  }

  async completeJson(options) {
    const text = await this.complete(options);
    const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    return JSON.parse(json);
  }
}
