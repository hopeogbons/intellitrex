import { NextResponse } from "next/server";

export async function GET() {
  try {
    const res = await fetch("https://api.alternative.me/fng/?limit=30", {
      next: { revalidate: 3600 },
    });
    if (!res.ok) {
      return NextResponse.json({ error: "Failed to fetch Fear & Greed" }, { status: 502 });
    }
    const data: unknown = await res.json();
    if (
      !data ||
      typeof data !== "object" ||
      !("data" in data) ||
      !Array.isArray(data.data) ||
      data.data.length === 0 ||
      !data.data.every(
        (entry) =>
          entry &&
          typeof entry === "object" &&
          "value" in entry &&
          typeof entry.value === "string" &&
          /^\d+$/.test(entry.value) &&
          Number(entry.value) <= 100 &&
          "value_classification" in entry &&
          typeof entry.value_classification === "string" &&
          "timestamp" in entry &&
          typeof entry.timestamp === "string" &&
          /^\d+$/.test(entry.timestamp)
      )
    ) {
      return NextResponse.json({ error: "Failed to fetch Fear & Greed" }, { status: 502 });
    }

    const entries = data.data.map(
      (d: { value: string; value_classification: string; timestamp: string }) => ({
        value: parseInt(d.value),
        classification: d.value_classification,
        date: new Date(parseInt(d.timestamp) * 1000).toISOString().split("T")[0],
      })
    );

    return NextResponse.json({
      current: entries[0],
      yesterday: entries[1],
      lastWeek: entries[7] || entries[entries.length - 1],
      lastMonth: entries[29] || entries[entries.length - 1],
      history: entries,
    });
  } catch {
    return NextResponse.json({ error: "Failed to fetch Fear & Greed" }, { status: 500 });
  }
}
