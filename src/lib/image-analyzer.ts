// ============================================================
// IMAGE ANALYZER — Google Gemini Flash Vision
// Converte imagem em ImageReading com padrão unificado
// (mesmo formato da análise técnica manual/automática)
// ============================================================

import type { ImageReading } from "./trading-brain";

const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent";

// Prompt estruturado que força Gemini a retornar JSON no padrão unificado
const SYSTEM_PROMPT = `Você é um analista técnico profissional de trading de criptomoedas.
Analise a imagem fornecida (gráfico, screenshot, notícia ou print de mercado) e retorne APENAS um JSON válido com esta estrutura exata:

{
  "tendencia": "Alta" | "Baixa" | "Lateral",
  "forca": "Forte" | "Moderada" | "Fraca",
  "rompimento": "Alta" | "Baixa" | "Rejeição" | "Indefinido",
  "volumeCarater": "Crescente" | "Decrescente" | "Neutro",
  "contextoGeral": "string curta descrevendo o que você viu",
  "confiancaLeitura": number entre 40 e 95
}

REGRAS CRÍTICAS:
- Siga EXATAMENTE o mesmo padrão de análise técnica: tendência, força, suporte/resistência visual, rompimento ou rejeição, volume
- A imagem é apenas outra ENTRADA do sistema de análise — não um módulo separado
- Se for notícia: derive o impacto em termos de tendência de mercado (bullish = Alta, bearish = Baixa)
- Se for print de rede social/hype: trate como sinal de sentimento, não técnico
- Responda SOMENTE com o JSON, sem markdown, sem explicações, sem texto adicional`;

// Converte base64 data URL para { mimeType, data }
function parseDataURL(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

// Analisa imagem via Gemini Vision
export async function analyzeImageWithGemini(
  imageBase64: string,
  apiKey: string
): Promise<ImageReading> {
  const parsed = parseDataURL(imageBase64);
  if (!parsed) throw new Error("Formato de imagem inválido");

  const body = {
    contents: [
      {
        parts: [
          { text: SYSTEM_PROMPT },
          {
            inline_data: {
              mime_type: parsed.mimeType,
              data: parsed.data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      topP: 0.8,
      maxOutputTokens: 512,
    },
  };

  const res = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err?.error?.message || `Gemini API error: ${res.status}`
    );
  }

  const data = await res.json();
  const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";

  // Parse JSON da resposta
  try {
    const jsonStr = text.trim().replace(/^```json?\n?/, "").replace(/\n?```$/, "");
    const parsed = JSON.parse(jsonStr);
    return {
      tendencia: parsed.tendencia || "Lateral",
      forca: parsed.forca || "Moderada",
      suporte: parsed.suporte || null,
      resistencia: parsed.resistencia || null,
      rompimento: parsed.rompimento || "Indefinido",
      volumeCarater: parsed.volumeCarater || "Neutro",
      contextoGeral: parsed.contextoGeral || "Análise via Gemini Vision",
      source: "image",
      confiancaLeitura: Math.min(95, Math.max(40, parsed.confiancaLeitura || 70)),
    };
  } catch {
    throw new Error("Gemini retornou resposta em formato inválido. Tente novamente.");
  }
}

// Analisa somente por texto (fallback sem API)
export function analyzeImageByText(description: string): ImageReading {
  const desc = description.toLowerCase();
  return {
    tendencia:
      desc.includes("alta") || desc.includes("subindo") || desc.includes("bullish") || desc.includes("rompimento de alta")
        ? "Alta"
        : desc.includes("baixa") || desc.includes("caindo") || desc.includes("bearish")
        ? "Baixa"
        : "Lateral",
    forca:
      desc.includes("forte") || desc.includes("explosivo") || desc.includes("grande volume")
        ? "Forte"
        : desc.includes("fraco") || desc.includes("devagar") || desc.includes("lento")
        ? "Fraca"
        : "Moderada",
    suporte: null,
    resistencia: null,
    rompimento:
      desc.includes("rompimento de alta") ? "Alta"
      : desc.includes("rompimento de baixa") ? "Baixa"
      : desc.includes("rejeição") || desc.includes("rejeicao") || desc.includes("pavio")
      ? "Rejeição"
      : "Indefinido",
    volumeCarater:
      desc.includes("volume crescente") || desc.includes("volume alto") || desc.includes("muito volume")
        ? "Crescente"
        : desc.includes("volume baixo") || desc.includes("sem volume")
        ? "Decrescente"
        : "Neutro",
    contextoGeral: description || "Descrição textual do usuário",
    source: "text",
    confiancaLeitura: 55,
  };
}

// Salva/recupera API key no localStorage
const STORAGE_KEY = "alpha_spark_gemini_key";

export function saveGeminiKey(key: string) {
  localStorage.setItem(STORAGE_KEY, key);
}

export function loadGeminiKey(): string {
  return localStorage.getItem(STORAGE_KEY) || "";
}
