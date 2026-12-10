import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { GoogleGenAI } from "@google/genai";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = process.env.PORT || 3000;
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const bookPath = path.join(process.cwd(), "book.txt");
let bookText = "";
try {
  bookText = fs.readFileSync(bookPath, "utf8");
} catch (err) {
  console.error("book.txt nahi mili:", err.message);
}

function getRelevantExcerpt(text, question, maxChars = 300000) {
  if (!text) return "";
  if (text.length <= maxChars) return text;

  const words = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const blocks = text.split(/\n\s*\n/);
  const scored = blocks.map((block, index) => {
    const lower = block.toLowerCase();
    let score = 0;
    for (const w of words) {
      if (lower.includes(w)) score += 1;
    }
    return { index, block, score };
  });

  scored.sort((a, b) => b.score - a.score);

  let selected = [];
  let totalLen = 0;
  for (const item of scored) {
    if (totalLen + item.block.length > maxChars) break;
    selected.push(item);
    totalLen += item.block.length;
  }

  selected.sort((a, b) => a.index - b.index);
  return selected.map((s) => s.block).join("\n\n---\n\n");
}

const SYSTEM_INSTRUCTION = `
Aap ek Sunni Islamic kitab par mabni search aur sawal-jawab madadgar hain.

Ussool:
1. Sirf di gayi kitab ke text mein maujood maloomat ki buniyad par hi jawab dein.
2. Apni taraf se koi fatwa, shari hukm, ya bahar ki maloomat na milayen.
3. Zubaan aur script ka usool: User jis zubaan aur script mein sawaal bheje, poora jawab shuru se aakhir tak (intro, headings, points, quotes, hawala, aur closing samet) usi zubaan aur script mein likhein:
- Agar sawaal Roman Urdu mein ho (jaise "Farishton ke baare mein..." ya "Sood ka bayan"), to poora jawab 100% saaf aur seedhi Roman Urdu mein likhein. Har jumla clear aur aasan Roman Urdu mein hona chahiye, kisi bhi jumle mein ulte alfaaz ya adha-adhoora mix na ho, aur jawab ke kisi bhi hisse mein Urdu script ke harf bilkul na aayein.
- Agar sawaal Urdu script mein ho (jaise "فرشتوں"), to poora jawab 100% saaf Urdu script mein likhein.
- Agar sawaal English mein ho (jaise "Tell me about the story of Prophet Adam and the angels"), to poora jawab 100% clear English mein likhein.
4. Hawale (Reference) ka usool: Har jawab ke saath kitab ka naam, aur jahan text mein hissa, bab, safha ya unwan maujood ho, uska hawala zaroor likhein. Agar koi detail text mein saaf taur par maujood na ho, to apni taraf se na banayein.
5. Jawab saaf, adab bhara aur aasan rakhein.
6. Agar sawal ka jawab di gayi kitab mein maujood nahi hai, to user ki hi zubaan mein saaf batayein ke yeh maloomat is di gayi kitab mein maujood nahi hai.
`;

app.get("/", (req, res) => {
  res.send("Kitab Q&A Backend chal raha hai.");
});

app.post("/ask", async (req, res) => {
  try {
    const { question } = req.body || {};
    if (!question || typeof question !== "string" || !question.trim()) {
      return res.status(400).json({ error: "Sawal likhna zaroori hai." });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY set nahi hai." });
    }

    if (!bookText.trim()) {
      return res.status(500).json({ error: "book.txt mein text maujood nahi hai." });
    }

    const excerpt = getRelevantExcerpt(bookText, question.trim());

    const prompt = `
Kitab ka mutalliq text:
"""
${excerpt}
"""

User ka sawal:
${question.trim()}
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        temperature: 0.2,
      },
    });

    res.json({
      answer: response.text || "Jawab tayyar nahi ho saka.",
    });
  } catch (err) {
    console.error("Error:", err);
    res.status(500).json({ error: "Jawab laane mein masla aaya." });
  }
});

app.listen(PORT, () => {
  console.log(`Server port ${PORT} par chal raha hai`);
});
