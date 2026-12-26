import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "https://illuminer77.github.io/iridiumplan-command-center";
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"]
});
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 1333 } });
  let loaded = false;
  let lastError = "";
  for (let attempt = 0; attempt < 12 && !loaded; attempt++) {
    try {
      const response = await page.goto(base + "/", { waitUntil: "domcontentloaded", timeout: 30000 });
      if (!response || !response.ok()) throw new Error("Live app HTTP response was not successful");
      await page.waitForFunction(() =>
        document.querySelector("#login") &&
        document.querySelector("#email") &&
        window.CoraFace &&
        typeof window.CoraFace.mount === "function",
        null,
        { timeout: 15000 }
      );
      loaded = true;
    } catch (error) {
      lastError = error.message;
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
  assert.ok(loaded, "Live Pages app did not load its login UI and Cora renderer: " + lastError);
  const title = await page.title();
  assert.match(title, /IRIDIUMPLAN/i);
  const asset = await page.request.get(base + "/assets/cora-renderpeople-sophia.fbx");
  assert.equal(asset.status(), 200, "Deployed Sophia FBX asset is not HTTP 200");
  const assetBytes = await asset.body();
  assert.ok(assetBytes.byteLength > 1_000_000, "Deployed Sophia FBX asset is incomplete");
  console.log(JSON.stringify({
    liveUrl: base + "/",
    title,
    loginUi: await page.locator("#login").count(),
    coraRenderer: await page.evaluate(() => typeof window.CoraFace.mount),
    modelAssetBytes: assetBytes.byteLength
  }, null, 2));
} finally {
  await browser.close();
}
