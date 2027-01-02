import { NextRequest, NextResponse } from "next/server";

// Map our pair IDs to CoinGecko IDs
const PAIR_TO_COINGECKO: Record<string, string> = {
  XXBTZUSD: "bitcoin",
  XETHZUSD: "ethereum",
  SOLUSD: "solana",
  XXRPZUSD: "ripple",
  ARBUSD: "arbitrum",
  DOTUSD: "polkadot",
  LINKUSD: "chainlink",
  KSMUSD: "kusama",
  PYTHUSD: "pyth-network",
  SUIUSD: "sui",
};

type OhlcRow = [number, number, number, number, number];
type MarketPriceRow = [number, number];

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isOhlcRow(value: unknown): value is OhlcRow {
  if (!Array.isArray(value) || value.length !== 5 || !value.every(isFiniteNumber)) return false;
  const [time, open, high, low, close] = value;
  return time >= 0 && open >= 0 && high >= low && low >= 0 && close >= 0;
}

function isMarketPriceRow(value: unknown): value is MarketPriceRow {
  if (!Array.isArray(value) || value.length !== 2 || !value.every(isFiniteNumber)) return false;
  return value[0] >= 0 && value[1] >= 0;
}

export async function GET(req: NextRequest) {
  const pair = req.nextUrl.searchParams.get("pair") || "XXBTZUSD";
  const interval = req.nextUrl.searchParams.get("interval") || "1440";
  const limit = req.nextUrl.searchParams.get("limit") || "30";

  if (!Object.hasOwn(PAIR_TO_COINGECKO, pair)) {
    return NextResponse.json({ error: "Unsupported cryptocurrency pair" }, { status: 400 });
  }
  const numericLimit = Number(limit);
  if (
    !["60", "1440"].includes(interval) ||
    !/^\d+$/.test(limit) ||
    !Number.isSafeInteger(numericLimit) ||
    numericLimit < 1 ||
    numericLimit > 720
  ) {
    return NextResponse.json({ error: "Invalid interval or limit" }, { status: 400 });
  }
  const coinId = PAIR_TO_COINGECKO[pair];

  // Determine days from limit + interval
  let days = limit;
  if (interval === "60") days = "1";
  else if (parseInt(limit) > 365) days = "max";

  try {
    // Fetch OHLC data from CoinGecko
    const res = await fetch(
      `https://api.coingecko.com/api/v3/coins/${coinId}/ohlc?vs_currency=usd&days=${days}`,
      { next: { revalidate: 60 } }
    );

    if (!res.ok) {
      // Fallback to market_chart for simple price data
      const fallbackRes = await fetch(
        `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=${days}`,
        { next: { revalidate: 60 } }
      );
      if (!fallbackRes.ok) {
        return NextResponse.json({ error: "Failed to fetch prices" }, { status: 502 });
      }
      const fallbackData: unknown = await fallbackRes.json();

      if (
        !fallbackData ||
        typeof fallbackData !== "object" ||
        !("prices" in fallbackData) ||
        !Array.isArray(fallbackData.prices) ||
        !fallbackData.prices.every(isMarketPriceRow)
      ) {
        return NextResponse.json({ error: "Failed to fetch prices" }, { status: 502 });
      }
      const candles = fallbackData.prices.map(([time, price]) => ({
        time: Math.floor(time / 1000),
        open: price,
        high: price * 1.001,
        low: price * 0.999,
        close: price,
        volume: 0,
      }));
      return NextResponse.json({ pair, candles });
    }

    const ohlcData: unknown = await res.json();
    if (!Array.isArray(ohlcData) || !ohlcData.every(isOhlcRow)) {
      return NextResponse.json({ error: "Failed to fetch prices" }, { status: 502 });
    }

    // CoinGecko OHLC format: [[timestamp, open, high, low, close], ...]
    const candles = ohlcData.map(([time, open, high, low, close]) => ({
      time: Math.floor(time / 1000),
      open,
      high,
      low,
      close,
      volume: 0,
    }));

    return NextResponse.json({ pair, candles });
  } catch {
    return NextResponse.json({ error: "Failed to fetch prices" }, { status: 502 });
  }
}
