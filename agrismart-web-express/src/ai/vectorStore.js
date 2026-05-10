/**
 * Vector Store — ChromaDB wrapper for RAG
 * Uses ChromaDB's built-in default embedding function (all-MiniLM-L6-v2)
 * 100% FREE — no external API needed for embeddings
 */
const { ChromaClient } = require('chromadb');
const { v4: uuidv4 } = require('uuid');

const COLLECTION_NAME = 'agrismart_knowledge';

let client = null;
let collection = null;

/**
 * Initialize ChromaDB client and collection
 * Uses ChromaDB's default embedding function — no manual embeddings needed
 */
async function initVectorStore() {
  if (collection) return collection;
  try {
    const chromaUrl = process.env.CHROMA_URL;
    if (!chromaUrl) {
      console.warn('⚠️  CHROMA_URL is not configured — vector store disabled.');
      collection = null;
      return null;
    }

    client = new ChromaClient({ path: chromaUrl });
    collection = await client.getOrCreateCollection({
      name: COLLECTION_NAME,
      metadata: { 'hnsw:space': 'cosine' },
    });
    console.log(`🧠 ChromaDB collection "${COLLECTION_NAME}" ready (${await collection.count()} docs)`);
    return collection;
  } catch (err) {
    console.warn('⚠️  ChromaDB unavailable — RAG will use fallback context. Error:', err.message);
    collection = null;
    return null;
  }
}

/**
 * Add documents to the vector store
 * ChromaDB auto-embeds using its default embedding function (all-MiniLM-L6-v2)
 * @param {Array<{text: string, metadata: object}>} docs 
 */
async function addDocuments(docs) {
  const col = await initVectorStore();
  if (!col) return { added: 0, error: 'ChromaDB not available' };

  const ids = docs.map(() => uuidv4());
  const texts = docs.map((d) => d.text);
  const metadatas = docs.map((d) => d.metadata || {});

  // No manual embeddings — ChromaDB handles it automatically
  await col.add({ ids, documents: texts, metadatas });
  return { added: docs.length };
}

/**
 * Search for similar documents
 * ChromaDB auto-embeds the query using the same default function
 * @param {string} query 
 * @param {number} topK 
 * @returns {Promise<Array<{text: string, metadata: object, score: number}>>}
 */
async function searchDocuments(query, topK = 5) {
  const col = await initVectorStore();
  if (!col) return [];

  // Pass query text directly — ChromaDB embeds it automatically
  const results = await col.query({
    queryTexts: [query],
    nResults: topK,
    include: ['documents', 'metadatas', 'distances'],
  });

  if (!results.documents?.[0]) return [];

  return results.documents[0].map((doc, i) => ({
    text: doc,
    metadata: results.metadatas[0][i] || {},
    score: 1 - (results.distances[0][i] || 0), // cosine distance → similarity
  }));
}

/**
 * Get collection stats
 */
async function getStats() {
  const col = await initVectorStore();
  if (!col) return { count: 0, available: false };
  const count = await col.count();
  return { count, available: true };
}

module.exports = { initVectorStore, addDocuments, searchDocuments, getStats };
