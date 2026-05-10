/**
 * Embeddings module — ChromaDB default embedder (all-MiniLM-L6-v2)
 * 100% FREE — no API key needed. Runs locally via chromadb-default-embed.
 * ChromaDB handles embedding automatically when no embeddings are passed.
 * This module is kept as a thin wrapper for manual use if needed.
 */

const EMBEDDING_MODEL = 'all-MiniLM-L6-v2 (local)';
const EMBEDDING_DIM = 384; // MiniLM output dimension

/**
 * Embeddings are handled automatically by ChromaDB's default embedding function.
 * No manual embedding generation needed — just pass documents/queries to ChromaDB
 * and it will embed them using the built-in all-MiniLM-L6-v2 model.
 *
 * This file exports stubs for backward compatibility.
 */

module.exports = { EMBEDDING_MODEL, EMBEDDING_DIM };
