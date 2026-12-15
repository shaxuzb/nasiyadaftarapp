import { generate, jsonOf, type GeminiSchema } from "./gemini";

/** What was said in the transaction sheet, as the sheet's fields. */
export interface SpokenTransaction {
  transcript: string;
  type: "debt" | "payment" | null;
  amount: number | null;
  note: string;
  dueDate: string | null;
}

const SCHEMA: GeminiSchema = {
  type: "OBJECT",
  properties: {
    transcript: { type: "STRING", description: "What was said, word for word, in the language and script used." },
    type: {
      type: "STRING",
      enum: ["debt", "payment", "unknown"],
      description: "debt: took goods or money on credit ('yoz', 'oldi', 'nasiya'). payment: paid back ('to'ladi', 'berdi', 'qaytardi'). unknown if not said.",
    },
    amount: { type: "NUMBER", description: "Plain number in the shop's currency; 0 if not said. '150 ming' = 150000, 'bir yarim million' = 1500000." },
    note: { type: "STRING", description: "What was taken or why, a few words ('2 qop un, 5 kg shakar'); empty if not said. Not the amount, the name or the date." },
    due_date: { type: "STRING", description: "Payback day as YYYY-MM-DD if said, else empty." },
  },
  required: ["transcript", "type", "amount", "note", "due_date"],
};

export async function parseSpokenTransaction(input: {
  audioWavBase64: string;
  today: string;
  currencyLabel: string;
  customerName: string;
  signal?: AbortSignal;
}): Promise<SpokenTransaction> {
  const parts = await generate({
    systemInstruction: [
      "You fill in a debt book's form from what a shopkeeper said about one customer's debt or payment.",
      `Today is ${input.today}. The currency is ${input.currencyLabel}. The customer is ${input.customerName}.`,
      "Turn spoken dates into YYYY-MM-DD from today: 'ertaga', 'indinga', '25-dekabrda', 'bir haftadan keyin', 'oy oxirida'.",
      "The speech may be Uzbek (Latin or Cyrillic), Russian, Kazakh, Kyrgyz, Tajik, Turkish, Turkmen or English. Write the note in the language spoken.",
    ].join("\n"),
    contents: [
      {
        role: "user",
        parts: [{ inlineData: { mimeType: "audio/wav", data: input.audioWavBase64 } }],
      },
    ],
    responseSchema: SCHEMA,
    signal: input.signal,
  });
  const raw = jsonOf<{ transcript?: string; type?: string; amount?: number; note?: string; due_date?: string }>(parts) ?? {};
  const amount = Number(raw.amount);
  const type = raw.type === "debt" || raw.type === "payment" ? raw.type : null;
  return {
    transcript: String(raw.transcript ?? "").trim(),
    type,
    amount: Number.isFinite(amount) && amount > 0 ? amount : null,
    note: String(raw.note ?? "").trim().slice(0, 250),
    dueDate: typeof raw.due_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.due_date) && raw.due_date >= input.today ? raw.due_date : null,
  };
}
