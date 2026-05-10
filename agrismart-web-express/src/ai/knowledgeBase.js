/**
 * Knowledge Base — Loads AgriSmart domain knowledge into the vector store
 * Includes: agriculture guides, crop calendars, pest/disease info, Tunisian farming
 */
const { addDocuments } = require('./vectorStore');

/**
 * Built-in agriculture knowledge base for Tunisia
 * These are chunked documents that will be embedded and stored in ChromaDB
 */
const AGRICULTURE_KNOWLEDGE = [
  // ─── Olive cultivation ───
  {
    text: "L'olivier en Tunisie : L'olivier est la culture principale en Tunisie avec plus de 80 millions d'arbres. Les principales variétés sont Chemlali (sud), Chétoui (nord), et Oueslati (centre). La taille se fait entre janvier et mars. La récolte s'étend de novembre à février. L'olivier supporte la sécheresse mais produit mieux avec 400-600mm de pluie annuelle. Le sol idéal est argilo-calcaire avec un pH entre 7 et 8.5.",
    metadata: { source: 'agrismart-kb', topic: 'olive', lang: 'fr', crop: 'Olive' }
  },
  {
    text: "Olive tree diseases in Tunisia: Peacock Spot (Œil de paon / Spilocaea oleaginea) appears as circular dark spots on leaves, causing defoliation. Treatment: copper-based fungicides (Bordeaux mixture) applied in autumn. Olive Fruit Fly (Bactrocera oleae) is the most damaging pest, laying eggs in ripening fruit. Control: mass trapping with pheromone traps, spinosad bait sprays. Verticillium wilt attacks the vascular system — no cure, remove affected trees. Black Scale (Saissetia oleae): sooty mold indicator, treat with mineral oil.",
    metadata: { source: 'agrismart-kb', topic: 'olive-disease', lang: 'en', crop: 'Olive' }
  },
  // ─── Wheat cultivation ───
  {
    text: "Culture du blé en Tunisie : Le blé dur (Triticum durum) est le blé principal cultivé en Tunisie, utilisé pour le couscous et les pâtes. Semis en novembre-décembre, récolte en juin-juillet. Variétés recommandées : Karim, Khiar, Maali. Besoins en eau : 350-500mm. Le blé préfère les sols limoneux à argilo-limoneux avec pH 6.5-7.5. Fertilisation : 120 kg/ha d'azote en 2-3 apports (tallage, montaison, épiaison). Rotation recommandée : blé → légumineuse → blé.",
    metadata: { source: 'agrismart-kb', topic: 'wheat', lang: 'fr', crop: 'Wheat' }
  },
  {
    text: "Wheat diseases: Brown rust (Puccinia triticina) - orange-brown pustules on leaves. Apply fungicides (triazoles) at first symptoms. Septoria leaf blotch - tan lesions with dark dots. Resistant varieties + fungicide. Hessian fly (Mayetiola destructor) - delayed sowing after fly-free date reduces risk. Aphids transmit Barley Yellow Dwarf Virus — use seed treatment (imidacloprid) and monitor with yellow traps.",
    metadata: { source: 'agrismart-kb', topic: 'wheat-disease', lang: 'en', crop: 'Wheat' }
  },
  // ─── Date palm ───
  {
    text: "Palmier dattier en Tunisie : Cultivé principalement dans les oasis du sud (Tozeur, Kébili, Nefta). La variété Deglet Nour est la plus prestigieuse, exportée mondialement. Pollinisation manuelle en mars-avril. Récolte en octobre-novembre. Besoins en eau élevés : 15 000-20 000 m³/ha/an. Le charançon rouge (Rhynchophorus ferrugineus) est la menace principale — surveiller les signes de feuilles tombantes. La maladie du Bayoud (Fusarium oxysporum) est absente de Tunisie mais menace depuis l'Algérie.",
    metadata: { source: 'agrismart-kb', topic: 'date-palm', lang: 'fr', crop: 'Date Palm' }
  },
  // ─── Tomato ───
  {
    text: "Tomate en Tunisie : Culture maraîchère majeure, en plein champ et sous serre. Variétés : Rio Grande, Saint Pierre, Heinz. Plantation : février-mars (sous serre), avril-mai (plein champ). Le mildiou (Phytophthora infestans) est la maladie la plus dévastatrice — conditions favorables : humidité >80%, température 15-22°C. Traitement préventif : mancozèbe, métalaxyl. Mouche blanche (Bemisia tabaci) transmet le TYLCV — utiliser des filets anti-insectes. Tuta absoluta (mineuse de la tomate) : pièges à phéromones + Bacillus thuringiensis.",
    metadata: { source: 'agrismart-kb', topic: 'tomato', lang: 'fr', crop: 'Tomato' }
  },
  // ─── Potato ───
  {
    text: "Potato cultivation in Tunisia: Main growing regions are Cap Bon and Sahel. Two seasons: spring (Jan-Jun) and autumn (Aug-Dec). Common varieties: Spunta, Nicola, Désirée. Plant spacing: 30cm in-row, 70cm between rows. Requires 500-700mm water. Key diseases: Early blight (Alternaria solani) — brown concentric lesions, treat with chlorothalonil. Late blight (P. infestans) — dark water-soaked lesions, apply metalaxyl. Colorado beetle — handpicking + neem oil for organic, or spinosad. Scab (Streptomyces scabies) — maintain soil pH below 5.5, irrigate evenly.",
    metadata: { source: 'agrismart-kb', topic: 'potato', lang: 'en', crop: 'Potato' }
  },
  // ─── Citrus ───
  {
    text: "Agrumes en Tunisie : Les agrumes sont cultivés au Cap Bon (Nabeul, Hammamet) et dans la vallée de la Medjerda. Variétés principales : Maltaise (orange sanguine tunisienne, AOP), Valencia, Clémentine. Irrigation : 8000-12000 m³/ha/an par goutte-à-goutte. La tristeza (CTV) est le virus le plus dangereux — utiliser des porte-greffes tolérants. Cochenille farineuse (Planococcus citri) : traitement à l'huile de paraffine. Carence en fer (chlorose) fréquente en sols calcaires — apporter du chélate de fer.",
    metadata: { source: 'agrismart-kb', topic: 'citrus', lang: 'fr', crop: 'Citrus' }
  },
  // ─── Soil management ───
  {
    text: "Soil management in Tunisia: Tunisian soils are diverse — calcareous clay in the north, sandy in the south, silt along river valleys. Key challenges: erosion on slopes (build terraces, contour plowing), salinization in irrigated areas (leaching fraction >15%), organic matter depletion (add compost 10-20 t/ha). Soil testing: pH, EC, organic matter, NPK, CEC should be done every 2 years. Green manure crops (vetch, faba bean) improve nitrogen fixation. No-till practices reduce erosion by 60%.",
    metadata: { source: 'agrismart-kb', topic: 'soil', lang: 'en' }
  },
  // ─── Irrigation ───
  {
    text: "Irrigation intelligente : L'irrigation goutte-à-goutte économise 40-60% d'eau par rapport à l'irrigation gravitaire. Programmer l'irrigation tôt le matin (avant 8h) ou le soir pour réduire l'évaporation. L'ETc (évapotranspiration de la culture) = ET0 × Kc. Coefficients Kc : olivier 0.55-0.75, blé 0.4-1.15 selon le stade, tomate 0.6-1.15. Capteurs d'humidité du sol : placer à 20cm et 40cm de profondeur. Seuil d'irrigation : déclencher quand l'humidité descend sous 50% de la réserve utile.",
    metadata: { source: 'agrismart-kb', topic: 'irrigation', lang: 'fr' }
  },
  // ─── Tunisian dialect vocabulary ───
  {
    text: "Vocabulaire agricole tunisien (derja) : غلّة (ghalla) = récolte/crop, فلاحة (fla7a) = agriculture, زيتون (zitoun) = olive, قمح (gam7) = blé/wheat, طماطم (tmatem) = tomate, بطاطا (b6a6a) = pomme de terre, حومة (7ouma) = champ/parcelle, سقاية (s9aya) = irrigation, سماد (smed) = engrais/fertilizer, آفة (efa) = pest, مرض (mrodh) = maladie/disease, حصاد (7sad) = récolte/harvest, زرع (zra3) = semer/planting, تقليم (t9lim) = taille/pruning.",
    metadata: { source: 'agrismart-kb', topic: 'tunisian-vocab', lang: 'ar-tn' }
  },
  // ─── Organic farming ───
  {
    text: "Agriculture biologique en Tunisie : La Tunisie est le premier pays africain en surface bio (plus de 300 000 ha). Principales productions bio : huile d'olive, dattes, agrumes, plantes aromatiques. Certification : label tunisien + EU organic pour l'export. Alternatives aux pesticides chimiques : Bacillus thuringiensis (Bt) contre les chenilles, soufre contre l'oïdium, bouillie bordelaise (cuivre) contre le mildiou, neem (azadirachtine) contre les pucerons, pyrèthre naturel contre les insectes volants.",
    metadata: { source: 'agrismart-kb', topic: 'organic', lang: 'fr' }
  },
  // ─── Climate in Tunisia ───
  {
    text: "Climate zones in Tunisia: North — Mediterranean (600-1000mm rain, mild winters). Center — semi-arid (300-600mm, hot summers). South — arid (<200mm, oasis agriculture). Climate change impacts: +1.5°C average since 1960, 20% less rainfall in south, more frequent droughts and heatwaves. Adaptation strategies: drought-resistant varieties, water harvesting (jessour, tabias), deficit irrigation, shifting planting dates 2-3 weeks earlier, shade nets for horticulture.",
    metadata: { source: 'agrismart-kb', topic: 'climate', lang: 'en' }
  },
  // ─── Fertilization ───
  {
    text: "Guide de fertilisation Tunisie : Ammonitrate 33.5% — azote pour la croissance. DAP (18-46-0) — phosphore pour l'enracinement. Sulfate de potassium (0-0-50) — potassium pour la qualité des fruits. Doses recommandées par culture : Olivier : N 80-120, P 40-60, K 100-150 kg/ha/an. Blé : N 100-140, P 50-70, K 30-50 kg/ha. Tomate : N 180-250, P 80-120, K 200-300 kg/ha. Appliquer le phosphore et le potassium à la plantation, l'azote fractionné en 2-3 apports.",
    metadata: { source: 'agrismart-kb', topic: 'fertilization', lang: 'fr' }
  },
];

/**
 * Seed the vector store with the built-in knowledge base
 */
async function seedKnowledgeBase() {
  console.log('📚 Seeding knowledge base...');
  const result = await addDocuments(AGRICULTURE_KNOWLEDGE);
  console.log(`📚 Knowledge base seeded: ${result.added || 0} documents`);
  return result;
}

/**
 * Process and ingest a raw text document (e.g., from PDF or pasted text)
 * Splits into chunks of ~500 chars with overlap
 */
function chunkText(text, chunkSize = 500, overlap = 80) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    chunks.push(text.slice(start, end).trim());
    start += chunkSize - overlap;
  }
  return chunks.filter((c) => c.length > 30);
}

async function ingestDocument(text, metadata = {}) {
  const chunks = chunkText(text);
  const docs = chunks.map((chunk, i) => ({
    text: chunk,
    metadata: { ...metadata, chunkIndex: String(i) },
  }));
  return addDocuments(docs);
}

module.exports = { seedKnowledgeBase, ingestDocument, chunkText, AGRICULTURE_KNOWLEDGE };
