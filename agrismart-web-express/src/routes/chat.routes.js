const express = require('express');
const router = express.Router();
const prisma = require('../config/db');
const { authenticate } = require('../middleware/auth.middleware');

router.use(authenticate);

// GET /api/chat/messages
router.get('/messages', async (req, res) => {
  try {
    const messages = await prisma.chatMessage.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'asc' },
      take: 100
    });
    res.json(messages);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/chat/send — static responses, will be replaced by LLM
router.post('/send', async (req, res) => {
  try {
    const { content, language } = req.body;

    // Save user message
    const userMsg = await prisma.chatMessage.create({
      data: { userId: req.user.id, role: 'USER', content, language: language || 'fr' }
    });

    // Static AI responses — placeholder for LLM integration
    const responses = {
      irrigation: "D'après les données de vos capteurs, le taux d'humidité du sol dans la Zone A est de 35%. Je recommande d'activer l'irrigation pendant 45 minutes. Le système RL optimisera automatiquement la durée une fois intégré.",
      disease: "J'ai analysé les dernières détections de maladies. La plus récente est le mildiou sur vos tomates avec une confiance de 87.5%. Je recommande un traitement fongicide à base de cuivre dans les 48h.",
      weather: "Les prévisions pour les 7 prochains jours indiquent des températures entre 18°C et 32°C avec un risque de pluie mercredi. Aucune alerte climatique majeure pour votre région.",
      crop: "Pour la saison actuelle, je recommande de planifier la rotation vers le blé dur dans le champ B. Les conditions du sol (pH 7.2, bonne teneur en azote) sont favorables.",
      resources: "Votre consommation de fertilisants ce mois-ci est de 450 kg de NPK 15-15-15. C'est 12% de moins que le mois dernier. Le modèle prédictif sera intégré pour optimiser les doses.",
      default: "Je suis l'assistant AgriSmart. Je peux vous aider avec l'irrigation, la détection de maladies, les prévisions météo, la planification des cultures et la gestion des ressources. Comment puis-je vous aider ?"
    };

    const lowerContent = content.toLowerCase();
    let responseText = responses.default;
    if (lowerContent.includes('irrigat') || lowerContent.includes('eau') || lowerContent.includes('arros'))
      responseText = responses.irrigation;
    else if (lowerContent.includes('maladi') || lowerContent.includes('détect') || lowerContent.includes('feuill'))
      responseText = responses.disease;
    else if (lowerContent.includes('météo') || lowerContent.includes('temps') || lowerContent.includes('pluie') || lowerContent.includes('weather'))
      responseText = responses.weather;
    else if (lowerContent.includes('cultur') || lowerContent.includes('plant') || lowerContent.includes('récolt') || lowerContent.includes('crop'))
      responseText = responses.crop;
    else if (lowerContent.includes('ressourc') || lowerContent.includes('coût') || lowerContent.includes('fertili') || lowerContent.includes('pesticid'))
      responseText = responses.resources;

    const assistantMsg = await prisma.chatMessage.create({
      data: { userId: req.user.id, role: 'ASSISTANT', content: responseText, language: language || 'fr' }
    });

    res.json({ userMessage: userMsg, assistantMessage: assistantMsg });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/chat/messages — clear chat
router.delete('/messages', async (req, res) => {
  try {
    await prisma.chatMessage.deleteMany({ where: { userId: req.user.id } });
    res.json({ message: 'Chat history cleared' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
