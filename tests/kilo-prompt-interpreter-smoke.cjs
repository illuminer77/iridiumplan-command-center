const assert = require("node:assert/strict");

const endpoint = "https://api.kilo.ai/api/gateway/chat/completions";
const models = [
  "nvidia/nemotron-3.5-super-vl:free"
];
const prompt = "یک دوچرخه قرمز کنار یک در آبی در خیابان بارانی.";

(async () => {
  let lastError = "No free Kilo model returned a valid response.";
  for (const model of models) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: 2048,
          reasoning: { effort: "none" },
          ...(model.includes("super-vl") ? { response_format: { type: "json_object" } } : {}),
          messages: [
            {
              role: "system",
              content: 'You are a precise visual planning compiler. Return only JSON with image_prompt (overall English visual style and context, 40-1400 characters) and panels (array). Preserve the exact subject, actions, objects, colors, setting and counts. Do not invent unrelated content. If no exact stage count is requested, panels must be an empty array.'
            },
            { role: "user", content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(30000)
      });
      if (!response.ok) {
        lastError = model + " returned HTTP " + response.status;
        continue;
      }
      const data = await response.json();
      const rawContent = data?.choices?.[0]?.message?.content;
      const content = (typeof rawContent === "string"
        ? rawContent
        : Array.isArray(rawContent)
          ? rawContent.map(part => typeof part === "string" ? part : part?.text || "").join("\\n")
          : String(rawContent || "")).trim();
      let parsed = null;
      try { parsed = JSON.parse(content); } catch {
        const first = content.indexOf("{"), last = content.lastIndexOf("}");
        if (first >= 0 && last > first) parsed = JSON.parse(content.slice(first, last + 1));
      }
      const imagePrompt = String(parsed?.image_prompt || "").trim();
      assert.ok(imagePrompt.length >= 40 && imagePrompt.length <= 1400, model + " must return a bounded image_prompt");
      assert.ok(Array.isArray(parsed?.panels) && parsed.panels.length === 0, model + " must return an empty panels array when no exact count is requested");
      for (const term of ["bicycle", "door", "red", "blue"]) assert.ok(imagePrompt.toLowerCase().includes(term), "Prompt interpreter lost the requested subject: " + term);
      console.log("KILO_PROMPT_INTERPRETER_OK", JSON.stringify({ model, length: imagePrompt.length }));
      return;
    } catch (error) {
      lastError = model + ": " + (error.message || String(error));
    }
  }
  throw new Error("No Kilo free model passed the prompt-interpreter smoke test: " + lastError);
})().catch(error => {
  console.error(error);
  process.exit(1);
});
