import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;
export async function askGemini(prompt: string, context = "") {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured.");
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
    contents: [
      "You are Nwoke AI, a precise and helpful writing, research and productivity assistant. " +
      "When editing text, preserve the user's intended meaning. Clearly distinguish facts from assumptions.\n\n" +
      (context ? `DOCUMENT CONTEXT:\n${context.slice(0, 24000)}\n\n` : "") +
      `USER REQUEST:\n${prompt}`,
    ],
  });
  return response.text || "I couldn't generate a response. Please try again.";
}
