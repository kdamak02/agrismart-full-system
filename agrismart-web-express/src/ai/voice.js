/**
 * Voice module — Groq Whisper STT (FREE)
 * TTS is handled client-side using the browser's SpeechSynthesis API (also FREE)
 */
const Groq = require('groq-sdk');
const fs = require('fs');
const path = require('path');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

/**
 * Transcribe audio file using Groq Whisper (FREE)
 * Supports Tunisian Arabic, French, English
 * @param {string} audioFilePath - Path to audio file (webm, mp3, wav, m4a)
 * @param {string} language - Optional language hint ('ar', 'fr', 'en')
 * @returns {Promise<{text: string, language: string, duration: number}>}
 */
async function transcribeAudio(audioFilePath, language = null) {
  const fileStream = fs.createReadStream(audioFilePath);

  const params = {
    model: 'whisper-large-v3',
    file: fileStream,
    response_format: 'verbose_json',
  };

  // Force Tunisian Arabic dialect detection — always set to 'ar'
  // Whisper handles Tunisian Derja well under the 'ar' language code
  params.language = 'ar';

  // Strong prompt hint for Tunisian dialect agriculture context
  params.prompt = "هذا تسجيل صوتي لفلاح تونسي يحكي بالدارجة التونسية على الفلاحة. كلمات شائعة: غلّة، فلاحة، زيتون، قمح، طماطم، سقاية، سماد، عتروس، دقلة نور، حرث، محصول، آفات، مرض، تربة.";

  const transcription = await groq.audio.transcriptions.create(params);

  // Clean up temp file
  try { fs.unlinkSync(audioFilePath); } catch (_) {}

  return {
    text: transcription.text,
    language: transcription.language || language || 'auto',
    duration: transcription.duration || 0,
  };
}

module.exports = { transcribeAudio };
