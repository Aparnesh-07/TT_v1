import { GeminiExtractionProvider } from "@/lib/ai/gemini-provider";
import type { AIExtractionProvider } from "@/lib/ai/types";

export function getAIExtractionProvider(): AIExtractionProvider {
  const provider = (process.env.AI_PROVIDER || "gemini").toLowerCase();

  switch (provider) {
    case "gemini": {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error(
          "GEMINI_API_KEY is not configured. Add it to your environment variables."
        );
      }
      return new GeminiExtractionProvider(
        apiKey,
        process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"
      );
    }
    default:
      throw new Error(
        `Unsupported AI_PROVIDER "${provider}". Supported providers: gemini.`
      );
  }
}
