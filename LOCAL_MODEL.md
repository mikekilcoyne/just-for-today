# Local Model (Ollama) Instructions

This file documents known limitations and required workarounds when running Just for Today with a local model via Ollama instead of the Anthropic API.

---

## When Ollama is used

The app falls back to Ollama when:
- `USE_OLLAMA=true` is set in `.env.local`, OR
- `ANTHROPIC_API_KEY` is not set

Recommended local model: `llama3.2-vision` (supports image input for calendar photo parsing)

---

## Known limitations vs. Claude

### 1. Time ranges instead of start times
**Problem:** Llama often outputs time ranges like `"11:00 – 12:30"` even when instructed to use start times only.
**Mitigation:** The app runs `sanitizeTime()` on all schedule data at load time and on every save to strip ranges down to start times automatically.

### 2. Comma-separated lists instead of newlines
**Problem:** Llama tends to return `secondaryMoves` and `niceToHaves` as comma-separated strings instead of newline-separated.
**Mitigation:** The system prompt repeats this constraint multiple times. If the UI still shows a single long line, edit the field directly — the bulleted display splits on newlines.

### 3. Vague or generic task names
**Problem:** Llama may write `"Call"` instead of `"Zoom call with Ben"`, or `"Project work"` instead of `"Work on Just for Today app"`.
**Mitigation:** Prompt includes multiple explicit examples. If output is still vague, edit the schedule block directly in the app.

### 4. Ignoring fixed calendar events
**Problem:** Llama may rename or move fixed calendar events passed in from a photo import.
**Mitigation:** Import your calendar photo *after* generating the plan, so fixed events are added on top rather than processed through Llama.

### 5. JSON format issues
**Problem:** Llama may wrap JSON in markdown code fences (` ```json ... ``` `).
**Mitigation:** The parse route extracts JSON from code fences automatically before parsing.

### 6. Slower and less accurate overall
Local models are meaningfully less capable than Claude Opus for complex reasoning tasks like day planning. For best results, set `ANTHROPIC_API_KEY` in `.env.local`.

---

## Recommended `.env.local` for local use

```
USE_OLLAMA=true
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2-vision
```

## Recommended `.env.local` for full Claude experience

```
ANTHROPIC_API_KEY=sk-ant-...
```

---

## If you see "Couldn't generate"

This means the API call failed. Check:
1. Is Ollama running? (`ollama serve` in terminal)
2. Is the model pulled? (`ollama pull llama3.2-vision`)
3. Is `ANTHROPIC_API_KEY` set correctly in `.env.local`?
4. Restart the dev server after changing `.env.local` (`npm run dev`)
