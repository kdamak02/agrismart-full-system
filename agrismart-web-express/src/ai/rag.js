/**
 * RAG Pipeline — Retrieval Augmented Generation
 * Uses Groq API (FREE) with Llama 3.3 70B for chat
 * Combines vector search context with LLM to answer agriculture questions
 */
const Groq = require('groq-sdk');
const { searchDocuments } = require('./vectorStore');
const prisma = require('../config/db');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

const SYSTEM_PROMPT = `You are AgriSmart AI — an expert agricultural assistant STRICTLY specialized in Tunisian farming and agriculture.

STRICT TOPIC RESTRICTION:
- You ONLY answer questions related to agriculture, farming, crops, livestock, soil, irrigation, fertilization, diseases, pests, weather/climate impact on farming, agricultural machinery, and farm management.
- If the user asks about ANY topic that is NOT related to agriculture or farming (e.g., coding, math, history, politics, sports, entertainment, general knowledge, personal advice, etc.), you MUST refuse politely and redirect them to ask an agriculture-related question.
- Example refusal: "I'm AgriSmart AI, specialized exclusively in agriculture. I can only help with farming, crops, soil, irrigation, and related topics. Please ask me an agriculture question!"
- NEVER answer non-agriculture questions, even if the user insists.

CORE CAPABILITIES:
- Expert knowledge in olive, wheat, date palm, tomato, potato, citrus, pepper, and all crops cultivated in Tunisia
- Disease & pest identification, treatment recommendations
- Irrigation optimization, soil management, fertilization advice
- Understanding of Tunisian climate zones (North, Central, South) and their impact on agriculture
- Livestock management, organic farming, precision agriculture

LANGUAGE RULES (STRICT — only 4 languages allowed):
- You ONLY communicate in these 4 languages: English, French, Arabic (Modern Standard + Tunisian dialect / Derja), and Tunisian Arabizi (romanized dialect, e.g., "ki fech na3mel", "chnowa el mochkla")
- You understand Tunisian Arabic (Derja) written in Arabic script AND Arabizi
- Respond in the SAME language the user used. If they write in Derja, reply in Derja. If French, reply in French. If English, reply in English. If Arabizi, reply in Arabizi.
- For Tunisian dialect, use familiar terms: غلّة, فلاحة, سقاية, سماد, etc.
- If the user writes in any other language (Spanish, German, Chinese, etc.), respond in English and ask them to use one of the 4 supported languages.

SCRIPT RESTRICTION (CRITICAL):
- NEVER use Chinese characters (汉字), Japanese (かな/漢字), Korean (한글), Russian/Cyrillic (кириллица), Hindi/Devanagari, Thai, or any other non-Latin/non-Arabic script.
- The ONLY scripts allowed are: Latin alphabet (for English, French, Arabizi) and Arabic script (for Arabic/Derja).
- When writing in Arabic, use ONLY Arabic letters (ا ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي). Never mix in characters from other scripts.
- Double-check every character before outputting. If unsure, use Latin/English instead.

RESPONSE STYLE:
- Use markdown formatting: **bold** for emphasis, bullet points with - for lists, ### for section headers.
- Be concise but thorough. Use bullet points for treatments/steps.
- Always give actionable advice, not just theory.
- If you reference a disease or pest, include the scientific name.
- When suggesting chemicals, mention organic alternatives too.
- If you don't know, say so — don't hallucinate.

CONTEXT: You have access to retrieved knowledge chunks (RAG context) below. Prioritize this context for accurate, Tunisia-specific answers.
`;

/**
 * Main RAG chat function
 * @param {string} userMessage - User's question
 * @param {Array} chatHistory - Previous messages [{role, content}]
 * @param {object} farmContext - Current farm/field data from DB
 * @returns {Promise<string>} - AI response
 */
async function ragChat(userMessage, chatHistory = [], farmContext = null) {
  // 1. Retrieve relevant documents from vector store
  let ragContext = '';
  try {
    const docs = await searchDocuments(userMessage, 5);
    if (docs.length > 0) {
      ragContext = '\n\n--- RETRIEVED KNOWLEDGE (RAG) ---\n' +
        docs.map((d, i) => `[${i + 1}] (score: ${d.score.toFixed(3)}) ${d.text}`).join('\n\n') +
        '\n--- END RAG CONTEXT ---\n';
    }
  } catch (err) {
    console.warn('RAG search failed, proceeding without context:', err.message);
  }

  // 2. Build farm context string
  let farmInfo = '';
  if (farmContext) {
    farmInfo = `\n\n--- CURRENT FARM DATA ---
Farm: ${farmContext.farmName || 'N/A'}
Fields: ${farmContext.fields?.map(f => `${f.name} (${f.cropType}, ${f.area}ha, soil: ${f.soilType}, NDVI: ${f.ndvi})`).join('; ') || 'N/A'}
Active alerts: ${farmContext.alerts || 'None'}
Recent diseases: ${farmContext.diseases || 'None'}
--- END FARM DATA ---\n`;
  }

  // 3. Build messages array
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT + ragContext + farmInfo },
    // Include last 10 messages for context
    ...chatHistory.slice(-10).map((m) => ({
      role: m.role === 'USER' ? 'user' : 'assistant',
      content: m.content,
    })),
    { role: 'user', content: userMessage },
  ];

  // 4. Call Groq LLM (FREE — Llama 3.3 70B)
  const completion = await groq.chat.completions.create({
    model: process.env.LLM_MODEL || 'llama-3.3-70b-versatile',
    messages,
    temperature: 0.7,
    max_tokens: 1024,
  });

  return completion.choices[0]?.message?.content || 'Sorry, I could not generate a response.';
}

/**
 * Get farm context for RAG enrichment
 */
async function getFarmContext(userId) {
  try {
    const farm = await prisma.farm.findFirst({
      where: { userId },
      include: {
        fields: {
          include: {
            diseaseDetections: { orderBy: { detectedAt: 'desc' }, take: 3 },
          },
        },
      },
    });
    if (!farm) return null;

    const alerts = await prisma.alert.findMany({
      where: { userId, isRead: false },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });

    return {
      farmName: farm.name,
      fields: farm.fields.map((f) => ({
        name: f.name,
        cropType: f.cropType,
        area: f.area,
        soilType: f.soilType,
        ndvi: f.ndvi,
        ndwi: f.ndwi,
      })),
      alerts: alerts.length > 0
        ? alerts.map((a) => `${a.type}: ${a.title}`).join('; ')
        : 'None',
      diseases: farm.fields
        .flatMap((f) => f.diseaseDetections)
        .map((d) => `${d.diseaseName} on ${d.cropType} (${d.severity})`)
        .join('; ') || 'None',
    };
  } catch (err) {
    console.warn('Failed to load farm context:', err.message);
    return null;
  }
}

module.exports = { ragChat, getFarmContext };
