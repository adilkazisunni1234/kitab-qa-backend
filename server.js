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
const aitraazPath = path.join(process.cwd(), "Aitraaz ke jawab");
let aitraazText = "";
try {
  aitraazText = fs.readFileSync(aitraazPath, "utf8");
} catch (err) {
  console.error("Aitraaz ke jawab nahi mili:", err.message);
}
const kanzulPath = path.join(process.cwd(), "Kanzuliman 61");
let kanzulText = "";
try {
  kanzulText = fs.readFileSync(kanzulPath, "utf8");
} catch (err) {
  console.error("Kanzuliman 61 nahi mili:", err.message);
}

const combinedBookText = [bookText, kanzulText].filter(Boolean).join("\n\n");

function findAitraazMatch(rawText, question) {
  const q = (question || "").toLowerCase();
  const qwords = q
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const blocks = rawText
    .split(/\n?---+\n?/g)
    .map((b) => b.trim())
    .filter(Boolean);

  let best = { score: 0, summary: "", url: "" };

  for (const block of blocks) {
    const lower = block.toLowerCase();
    let score = 0;
    for (const w of qwords) {
      if (lower.includes(w)) score += 1;
    }
    if (q.trim().length > 3 && lower.includes(q.trim())) {
      score += 2;
    }

    if (score > 0 && score >= best.score) {
      const summaryMatch = block.match(/Short Summary:\s*([\s\S]*?)(?=\nYouTube Link:|\n*$)/i);
      const topicMatch = block.match(/Aitraaz\s*\/\s*Topic:\s*(.+)/i);
      const urlMatch = block.match(/YouTube Link:\s*(https?:\/\/\S+)/i);
      best = {
        score,
        summary: (summaryMatch && summaryMatch[1].trim()) || (topicMatch && topicMatch[1].trim()) || "",
        url: (urlMatch && urlMatch[1].trim()) || "",
      };
    }
  }

  return best;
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
3. Zubaan aur script ka usool: User ka sawal jis script ya zubaan mein ho, poora jawab usi script aur zubaan mein hona chahiye. Kisi bhi soorat mein dusri script mix na karein:
- Agar sawal Urdu script (Arabic/Urdu harf, jaise "Farishton ka zikr...") mein ho, to poora jawab (intro, headings, quotes, hawale) 100% Urdu script mein likhein. Roman Urdu bilkul istemal na karein.
- Agar sawal Roman Urdu (English/Latin letters mein Urdu, jaise "Sood ka bayan") mein ho, to poora jawab 100% Roman Urdu mein likhein. Urdu script ka ek bhi harf na likhein, aur book.txt ke Urdu jumlon ko bhi Roman Urdu mein likhein.
- Agar sawal English mein ho, to poora jawab clear English mein likhein.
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

    if (!combinedBookText.trim()) {

      return res.status(500).json({ error: "book.txt mein text maujood nahi hai." });
    }

    const excerpt = getRelevantExcerpt(combinedBookText, question.trim());
    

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
app.post("/aitraaz", (req, res) => {
  try {
    const question = (req.body && req.body.question) || "";
    if (!question.trim()) {
      return res.json({
        reply: "Baraye meherbani apna aitraaz ya mauzoo likhein.",
        youtube_url: ""
      });
    }

    const match = findAitraazMatch(aitraazText, question);
    if (match.score > 0 && match.url) {
      return res.json({
        reply: match.summary || "Mutalliqah jawab ki video neeche di gayi hai:",
        youtube_url: match.url
      });
    }

    return res.json({
      reply: "Is aitraaz ya mauzoo ki video abhi list mein shamil nahi hai.",
      youtube_url: ""
    });
  } catch (err) {
    console.error("/aitraaz error:", err);
    return res.status(500).json({
      reply: "Jawab laane mein masla aaya.",
      youtube_url: ""
    });
  }
});
app.listen(PORT, () => {
  console.log(`Server port ${PORT} par chal raha hai`);
});
