/**
 * OCR module — Tesseract.js for Arabic + French text extraction
 * Used for scanning soil reports, pesticide labels, handwritten notes
 */
const Tesseract = require('tesseract.js');
const fs = require('fs');

/**
 * Extract text from an image using Tesseract OCR
 * Supports Arabic + French for Tunisian documents
 * @param {string} imagePath - Path to the image file
 * @param {string[]} languages - Languages to detect, e.g., ['ara', 'fra']
 * @returns {Promise<{text: string, confidence: number, blocks: Array}>}
 */
async function extractText(imagePath, languages = ['ara', 'fra']) {
  const langString = languages.join('+');

  const result = await Tesseract.recognize(imagePath, langString, {
    logger: () => {}, // silent
  });

  // Clean up temp file
  try { fs.unlinkSync(imagePath); } catch (_) {}

  return {
    text: result.data.text.trim(),
    confidence: Math.round(result.data.confidence),
    blocks: result.data.blocks?.map((block) => ({
      text: block.text.trim(),
      confidence: Math.round(block.confidence),
      bbox: block.bbox,
    })).filter((b) => b.text.length > 0) || [],
  };
}

/**
 * Extract structured data from a soil analysis report
 * Attempts to parse pH, NPK, organic matter from OCR text
 * @param {string} ocrText - Raw OCR text
 * @returns {object} - Parsed soil data
 */
function parseSoilReport(ocrText) {
  const data = {};
  const text = ocrText.toLowerCase();

  // pH
  const phMatch = text.match(/ph\s*[=:]\s*([\d.]+)/i);
  if (phMatch) data.ph = parseFloat(phMatch[1]);

  // Nitrogen
  const nMatch = text.match(/(?:azote|nitrogen|n)\s*[=:]\s*([\d.]+)/i);
  if (nMatch) data.nitrogen = parseFloat(nMatch[1]);

  // Phosphorus
  const pMatch = text.match(/(?:phosph\w*|p2o5|p)\s*[=:]\s*([\d.]+)/i);
  if (pMatch) data.phosphorus = parseFloat(pMatch[1]);

  // Potassium
  const kMatch = text.match(/(?:potass\w*|k2o|k)\s*[=:]\s*([\d.]+)/i);
  if (kMatch) data.potassium = parseFloat(kMatch[1]);

  // Organic matter
  const omMatch = text.match(/(?:matière\s*organique|organic\s*matter|mo|om)\s*[=:]\s*([\d.]+)/i);
  if (omMatch) data.organicMatter = parseFloat(omMatch[1]);

  // EC (electrical conductivity)
  const ecMatch = text.match(/(?:ec|conductivit[ée]|ce)\s*[=:]\s*([\d.]+)/i);
  if (ecMatch) data.ec = parseFloat(ecMatch[1]);

  return data;
}

module.exports = { extractText, parseSoilReport };
