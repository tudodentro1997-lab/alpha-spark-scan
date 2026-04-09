import { scanMarket, searchAndAnalyze } from "./src/lib/binance-api";

async function run() {
  try {
    console.log("Running scan...");
    const res = await scanMarket();
    console.log("SCAN SUCCESS", res.length);
  } catch (e) {
    console.error("SCAN FAILED", e);
  }
}

run();
