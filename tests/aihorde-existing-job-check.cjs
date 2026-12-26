const api = "https://aihorde.net/api/v2";
const jobId = "8aa1b316-4ae3-438a-a4f8-c4abb4d1c527";

(async () => {
  const [modelsResponse, checkResponse] = await Promise.all([
    fetch(api + "/status/models", { signal: AbortSignal.timeout(20000) }),
    fetch(api + "/generate/check/" + jobId, { signal: AbortSignal.timeout(20000) })
  ]);
  const models = await modelsResponse.json().catch(() => []);
  const check = await checkResponse.json().catch(() => ({}));
  if (!modelsResponse.ok) throw new Error("AI Horde model status failed: " + JSON.stringify(models));
  if (!checkResponse.ok) throw new Error("AI Horde pending job check failed: " + JSON.stringify(check));
  const online = Array.isArray(models) ? models.filter(model => Number(model.count || 0) > 0) : [];
  console.log("AI_HORDE_LIVE_IMAGE_CAPACITY", JSON.stringify(online.slice(0, 25).map(model => ({
    name: model.name, workers: model.count, queued: model.queued, eta: model.eta
  }))));
  let cancellation = null;
  if (!check.done && Number(check.waiting || 0) > 0 && Number(check.processing || 0) === 0) {
    const response = await fetch(api + "/generate/status/" + jobId, { method: "DELETE", headers: { apikey: "0000000000", "Client-Agent": "Iridiumplan-CORA:1.1:anonymous-free-image-smoke" }, signal: AbortSignal.timeout(20000) });
    cancellation = { status: response.status, body: await response.json().catch(() => ({})) };
  }
  console.log("AI_HORDE_PREVIOUS_SMOKE_JOB", JSON.stringify({ check, cancellation }));
})().catch(error => {
  console.error(error);
  process.exit(1);
});
