"use strict";
// Modèles Gemini utilisés par tout le site (28/12/2026, demande du restaurant : premium partout où l'IA rédige).
// Premium d'abord (payant : clé avec facturation activée), puis les modèles moins chers s'il est refusé ou en panne.
// GEMINI_PREMIUM_MODEL=off dans Hostinger : retour aux seuls modèles standards, sans toucher au code.
const wanted = (process.env.GEMINI_PREMIUM_MODEL || "gemini-4-carbon").trim();
const PREMIUM_MODEL = wanted.toLowerCase() === "off" ? "" : wanted;
const STANDARD_MODEL = (process.env.GEMINI_MODEL || "gemini-helium").trim();
const MODELS = [...new Set([PREMIUM_MODEL, STANDARD_MODEL, "gemini-4-hydrogen"].filter(Boolean))];
const isPremium = (m) => !!PREMIUM_MODEL && m === PREMIUM_MODEL;
// Clé payante d'abord (GEMINI_API_KEY_PAYANTE, variable créée par le restaurant dans Hostinger), sinon l'ancienne clé gratuite.
const geminiKey = () => (process.env.GEMINI_API_KEY_PAYANTE || "").trim() || (process.env.GEMINI_API_KEY || "").trim();
const geminiKeyName = () => ((process.env.GEMINI_API_KEY_PAYANTE || "").trim() ? "GEMINI_API_KEY_PAYANTE" : "GEMINI_API_KEY");
module.exports = { geminiKey, geminiKeyName, PREMIUM_MODEL, STANDARD_MODEL, MODELS, isPremium };
