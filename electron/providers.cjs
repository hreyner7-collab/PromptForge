'use strict'

const PROVIDER_DEFAULTS = {
  ollama: {
    label: 'Ollama (100% Free Local)',
    baseUrl: 'http://127.0.0.1:11434',
    model: 'llama3.2',
    needsKey: false,
    signupUrl: 'https://ollama.com/download',
    note: 'Runs 100% locally on your PC. Zero API key, zero cost, complete privacy.',
  },
  gemini: {
    label: 'Google Gemini (Free Tier)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    needsKey: true,
    signupUrl: 'https://aistudio.google.com/apikey',
    note: 'Generous free tier from Google AI Studio. Fast & high quality for coding prompts.',
  },
  groq: {
    label: 'Groq (Free Tier — Ultra Fast)',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    needsKey: true,
    signupUrl: 'https://console.groq.com/keys',
    note: 'Free tier with sub-second responses using Llama 3.3 70B.',
  },
  openrouter: {
    label: 'OpenRouter (Free Models)',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    needsKey: true,
    signupUrl: 'https://openrouter.ai/keys',
    note: 'Use any :free model on OpenRouter at $0 cost.',
  },
  'openai-compatible': {
    label: 'Custom OpenAI-Compatible',
    baseUrl: 'http://127.0.0.1:1234/v1',
    model: 'local-model',
    needsKey: false,
    signupUrl: '',
    note: 'Works with LM Studio, vLLM, DeepSeek, Together, OpenAI, or any OpenAI-compatible API.',
  },
  'local-rules': {
    label: 'Instant Offline Formatter (No AI Setup)',
    baseUrl: '',
    model: 'built-in',
    needsKey: false,
    signupUrl: '',
    note: 'Works immediately with zero setup or API key — structures rough coding notes cleanly offline.',
  },
}

function cleanModelOutput(text) {
  let out = String(text || '').trim()
  // Strip outer triple-backtick wrapper if a model wrapped the whole prompt
  const fenced = out.match(/^```(?:\w+)?\r?\n([\s\S]*?)\r?\n```$/)
  if (fenced) out = fenced[1].trim()
  // Strip wrapping double quotes if the entire response is quoted
  if (out.length > 2 && out.startsWith('"') && out.endsWith('"') && !out.slice(1, -1).includes('"')) {
    out = out.slice(1, -1).trim()
  }
  return out
}

function localRuleEnhance(input, profile) {
  const cleaned = String(input || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim()
  if (!cleaned) return ''

  const capFirst = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s)
  const ensurePeriod = (s) => (/[.!?]$/.test(s) ? s : `${s}.`)
  const id = profile?.id || 'claude-code'

  if (id === 'claude-code' || id === 'antigravity' || id === 'code-general') {
    const target =
      id === 'claude-code'
        ? 'Claude Code'
        : id === 'antigravity'
          ? 'Antigravity'
          : 'the codebase'
    return [
      `Goal: ${ensurePeriod(capFirst(cleaned))}`,
      '',
      'Constraints:',
      '- Inspect the relevant files and existing conventions before making edits.',
      '- Make the smallest clean change that fully solves the request without unrelated refactors.',
      '- Preserve existing behavior and edge-case handling.',
      '',
      `Verification (${target}):`,
      '- Run the relevant tests, typecheck, or build command and confirm everything passes before reporting done.',
    ].join('\n')
  }

  if (id === 'bug-fix') {
    return [
      `Issue: ${ensurePeriod(capFirst(cleaned))}`,
      '',
      'Task:',
      '- Reproduce or trace the root cause before editing any code.',
      '- Apply a minimal fix at the root cause rather than patching symptoms.',
      '- Add or run a verification check to confirm the bug is fixed without regressions.',
    ].join('\n')
  }

  if (id === 'architect-plan') {
    return [
      `Feature / Objective: ${ensurePeriod(capFirst(cleaned))}`,
      '',
      'Before writing code, provide a concise implementation plan covering:',
      '- Files to create or modify',
      '- Core architecture and edge cases',
      '- Verification steps',
      'Wait for confirmation before making edits.',
    ].join('\n')
  }

  if (id === 'email') {
    const firstLine = cleaned.split('\n')[0].slice(0, 60)
    return `Subject: ${capFirst(firstLine)}\n\nHi,\n\n${ensurePeriod(capFirst(cleaned))}\n\nBest regards,\n[Your Name]`
  }

  if (id === 'summarize') {
    const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean)
    const lead = sentences[0] || cleaned
    const bullets = sentences.slice(1, 5).map((s) => `- ${capFirst(s)}`)
    return bullets.length ? `${capFirst(lead)}\n\n${bullets.join('\n')}` : capFirst(lead)
  }

  return ensurePeriod(capFirst(cleaned))
}

async function fetchWithTimeout(url, options, timeoutMs = 45000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function listOllamaModels(baseUrl = 'http://127.0.0.1:11434') {
  const root = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '')
  try {
    const res = await fetchWithTimeout(`${root}/api/tags`, { method: 'GET' }, 4000)
    if (!res.ok) return { ok: false, models: [], error: `Ollama returned HTTP ${res.status}` }
    const data = await res.json()
    const models = Array.isArray(data.models) ? data.models.map((m) => m.name).filter(Boolean) : []
    return { ok: true, models }
  } catch (err) {
    return {
      ok: false,
      models: [],
      error: err?.name === 'AbortError' ? 'Ollama connection timed out' : 'Ollama is not running locally',
    }
  }
}

async function callOllama({ baseUrl, model, systemPrompt, userText }) {
  const root = String(baseUrl || 'http://127.0.0.1:11434').replace(/\/+$/, '')
  const res = await fetchWithTimeout(`${root}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: model || 'llama3.2',
      stream: false,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userText },
      ],
      options: { temperature: 0.25 },
    }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Ollama error (${res.status}): ${body.slice(0, 220) || 'Check that Ollama is running and the model is pulled.'}`)
  }
  const data = await res.json()
  return cleanModelOutput(data?.message?.content || data?.response || '')
}

async function callGemini({ apiKey, baseUrl, model, systemPrompt, userText }) {
  if (!apiKey) throw new Error('Gemini API key is required. Get a free key at aistudio.google.com/apikey.')
  const root = String(baseUrl || PROVIDER_DEFAULTS.gemini.baseUrl).replace(/\/+$/, '')
  const m = encodeURIComponent(model || PROVIDER_DEFAULTS.gemini.model)
  const url = `${root}/models/${m}:generateContent?key=${encodeURIComponent(apiKey)}`
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      generationConfig: { temperature: 0.25 },
    }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Gemini error (${res.status}): ${body.slice(0, 240)}`)
  }
  const data = await res.json()
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
  if (!text) throw new Error('Gemini returned an empty response.')
  return cleanModelOutput(text)
}

async function callOpenAICompatible({ providerId, apiKey, baseUrl, model, systemPrompt, userText }) {
  const defaults = PROVIDER_DEFAULTS[providerId] || PROVIDER_DEFAULTS['openai-compatible']
  if (defaults.needsKey && !apiKey) {
    throw new Error(`${defaults.label} requires an API key.`)
  }
  const root = String(baseUrl || defaults.baseUrl).replace(/\/+$/, '')
  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  if (providerId === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/hreyner7-collab/PromptForge'
    headers['X-Title'] = 'PromptForge'
  }
  const res = await fetchWithTimeout(`${root}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: model || defaults.model,
      temperature: 0.25,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userText },
      ],
    }),
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`${defaults.label} error (${res.status}): ${body.slice(0, 240)}`)
  }
  const data = await res.json()
  const text = data?.choices?.[0]?.message?.content || ''
  if (!text) throw new Error(`${defaults.label} returned an empty response.`)
  return cleanModelOutput(text)
}

async function enhanceText({ text, profile, providerConfig }) {
  const trimmed = String(text || '').trim()
  if (!trimmed) throw new Error('No text provided to enhance.')

  const providerId = providerConfig?.activeProvider || 'local-rules'
  const cfg = providerConfig?.providers?.[providerId] || {}

  if (providerId === 'local-rules') {
    return {
      result: localRuleEnhance(trimmed, profile),
      providerId,
      model: 'built-in',
    }
  }

  const systemPrompt = profile?.systemPrompt || 'Improve clarity and preserve meaning. Output only the rewritten text.'
  let result = ''
  if (providerId === 'ollama') {
    result = await callOllama({
      baseUrl: cfg.baseUrl || PROVIDER_DEFAULTS.ollama.baseUrl,
      model: cfg.model || PROVIDER_DEFAULTS.ollama.model,
      systemPrompt,
      userText: trimmed,
    })
  } else if (providerId === 'gemini') {
    result = await callGemini({
      apiKey: cfg.apiKey,
      baseUrl: cfg.baseUrl || PROVIDER_DEFAULTS.gemini.baseUrl,
      model: cfg.model || PROVIDER_DEFAULTS.gemini.model,
      systemPrompt,
      userText: trimmed,
    })
  } else {
    result = await callOpenAICompatible({
      providerId,
      apiKey: cfg.apiKey,
      baseUrl: cfg.baseUrl || PROVIDER_DEFAULTS[providerId]?.baseUrl,
      model: cfg.model || PROVIDER_DEFAULTS[providerId]?.model,
      systemPrompt,
      userText: trimmed,
    })
  }

  return {
    result,
    providerId,
    model: cfg.model || PROVIDER_DEFAULTS[providerId]?.model || 'unknown',
  }
}

async function testProvider(providerId, cfg) {
  const started = Date.now()
  if (providerId === 'local-rules') {
    return { ok: true, latencyMs: 1, message: 'Offline formatter is ready (zero setup needed).' }
  }
  if (providerId === 'ollama') {
    const list = await listOllamaModels(cfg?.baseUrl)
    if (!list.ok) return { ok: false, latencyMs: Date.now() - started, message: list.error }
    if (!list.models.length) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        message: 'Ollama is running, but no models are installed yet. Run: ollama pull llama3.2',
      }
    }
    return {
      ok: true,
      latencyMs: Date.now() - started,
      message: `Connected! Found ${list.models.length} local model(s): ${list.models.slice(0, 4).join(', ')}`,
      models: list.models,
    }
  }
  try {
    const out = await enhanceText({
      text: 'fix login bug',
      profile: {
        id: 'test',
        systemPrompt: 'Reply with a single short sentence confirming this prompt is ready.',
      },
      providerConfig: {
        activeProvider: providerId,
        providers: { [providerId]: cfg },
      },
    })
    return {
      ok: Boolean(out.result),
      latencyMs: Date.now() - started,
      message: `Connected in ${Date.now() - started}ms (${out.model}).`,
    }
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err?.message || String(err),
    }
  }
}

module.exports = {
  PROVIDER_DEFAULTS,
  cleanModelOutput,
  localRuleEnhance,
  listOllamaModels,
  enhanceText,
  testProvider,
}
