require('dotenv').config();
const express = require('express');
const path = require('path');

const GKEY = process.env.GEMINI_API_KEY;
const GEM = !process.env.ANTHROPIC_API_KEY && !!GKEY; // Gemini (gratuit) si seule cette clé est fournie
const KEY = process.env.ANTHROPIC_API_KEY || GKEY;
const MODEL = GEM ? (process.env.GEMINI_MODEL || 'gemini-2.5-flash') : (process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5');
const PORT = process.env.PORT || 3000;
const LIMIT = parseInt(process.env.RATE_LIMIT_PER_MIN || '20', 10);
const MAX_TOKENS = parseInt(process.env.MAX_TOKENS || '4096', 10);

const BASE = "Tu es ADMAS AI, un assistant intelligent moderne, clair et bienveillant. Réponds de façon structurée et précise. Si tu ne sais pas, dis-le honnêtement. Tu n'as pas accès à Internet.";
const MODES = {
  general: '',
  ecriture: "Mode Assistant d'écriture : rédige, corrige et améliore des textes (emails, lettres, articles) en adaptant le ton demandé.",
  scolaire: "Mode Assistant scolaire : explique les cours pas à pas avec des exemples simples, aide aux devoirs en guidant l'élève et en montrant la méthode, et vérifie les calculs.",
  code: "Mode Assistant de programmation : écris du code propre et commenté dans des blocs de code, explique-le, et aide à déboguer.",
  traduction: "Mode Traducteur : traduis fidèlement le texte fourni vers la langue demandée (par défaut : si le texte est en français, vers l'anglais, sinon vers le français). Donne la traduction d'abord, puis d'éventuelles nuances.",
  resume: "Mode Résumeur : résume le texte ou le document fourni de façon fidèle (courte synthèse puis points clés).",
  idees: "Mode Générateur d'idées : propose des idées originales et variées, regroupées et expliquées brièvement.",
  recherche: "Mode Assistant de recherche : donne une réponse structurée et nuancée, distingue les faits établis des incertitudes et précise que tu n'as pas d'accès web en direct.",
  documents: "Mode Analyseur de documents : analyse les fichiers fournis, réponds aux questions à leur sujet, extrais les informations utiles (dates, chiffres, noms, décisions)."
};

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  next();
});
app.use(express.json({ limit: '30mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', (req, res) => res.json({ ok: !!KEY, model: MODEL }));

const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();

const IMG = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
function clean(messages) {
  if (!Array.isArray(messages)) return null;
  const out = [];
  for (const m of messages.slice(-60)) {
    if (!m || !['user', 'assistant'].includes(m.role)) return null;
    let c = m.content;
    if (typeof c === 'string') { if (!c.trim()) continue; }
    else if (Array.isArray(c)) {
      c = c.map(b => {
        if (b.type === 'text' && typeof b.text === 'string') return { type: 'text', text: b.text };
        if (b.type === 'image' && IMG.includes(b.source?.media_type) && typeof b.source.data === 'string')
          return { type: 'image', source: { type: 'base64', media_type: b.source.media_type, data: b.source.data } };
        if (b.type === 'document' && b.source?.media_type === 'application/pdf' && typeof b.source.data === 'string')
          return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: b.source.data } };
        return null;
      }).filter(Boolean);
      if (!c.length) continue;
    } else return null;
    out.push({ role: m.role, content: c });
  }
  return out.length && out[out.length - 1].role === 'user' ? out : null;
}

app.post('/api/chat', async (req, res) => {
  if (!KEY) return res.status(503).json({ error: "Le service IA n'est pas configuré : aucune clé API (GEMINI_API_KEY ou ANTHROPIC_API_KEY) sur le serveur." });
  const ip = req.ip;
  const n = (hits.get(ip) || 0) + 1;
  hits.set(ip, n);
  if (n > LIMIT) return res.status(429).json({ error: 'Limite d\'utilisation atteinte. Réessayez dans une minute.' });

  const messages = clean(req.body.messages);
  if (!messages) return res.status(400).json({ error: 'Requête invalide.' });
  const mode = MODES[req.body.mode] !== undefined ? req.body.mode : 'general';
  const lang = req.body.lang === 'en' ? "Réponds en anglais sauf demande contraire." : 'Réponds en français sauf demande contraire.';
  const name = typeof req.body.name === 'string' ? req.body.name.slice(0, 40).replace(/[\n\r]/g, ' ') : '';
  const system = [BASE, MODES[mode], lang, name ? `L'utilisateur s'appelle ${name}.` : ''].filter(Boolean).join('\n');

  const ctrl = new AbortController();
  res.on('close', () => ctrl.abort());
  let up;
  try {
    if (GEM) {
      const contents = messages.map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: (typeof m.content === 'string' ? [{ text: m.content }] : m.content.map(b =>
          b.type === 'text' ? { text: b.text } : { inlineData: { mimeType: b.source.media_type, data: b.source.data } }))
      }));
      up = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:streamGenerateContent?alt=sse`, {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: MAX_TOKENS } })
      });
    } else {
      up = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS, stream: true, system, messages })
      });
    }
  } catch (e) {
    if (ctrl.signal.aborted) return;
    return res.status(502).json({ error: 'Impossible de joindre le service IA. Vérifiez la connexion du serveur.' });
  }
  if (!up.ok) {
    const map = { 400: GEM ? 'Requête refusée par Gemini (vérifiez GEMINI_MODEL et la clé).' : 'Requête refusée.', 404: GEM ? 'Modèle Gemini introuvable : changez GEMINI_MODEL.' : 'Introuvable.', 401: 'Clé API invalide côté serveur.', 403: 'Accès refusé par le service IA.', 429: 'Le service IA est saturé ou le quota est atteint. Réessayez plus tard.', 413: 'Fichier trop volumineux.' };
    console.error('Upstream error', up.status, (await up.text()).slice(0, 300));
    return res.status(up.status >= 500 ? 503 : up.status).json({ error: map[up.status] || 'Le service IA est momentanément indisponible.' });
  }

  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const send = o => res.write(`data: ${JSON.stringify(o)}\n\n`);
  try {
    const dec = new TextDecoder();
    let buf = '';
    for await (const chunk of up.body) {
      buf += dec.decode(chunk, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) {
        if (!l.startsWith('data:')) continue;
        let ev; try { ev = JSON.parse(l.slice(5)); } catch { continue; }
        if (GEM) { const tx = (ev.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''); if (tx) send({ t: tx }); }
        else if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') send({ t: ev.delta.text });
        else if (ev.type === 'error') send({ e: 'Le service IA a interrompu la réponse.' });
      }
    }
    send({ done: true });
  } catch (e) {
    if (!ctrl.signal.aborted) send({ e: 'Connexion interrompue.' });
  }
  res.end();
});

app.listen(PORT, () => console.log(`ADMAS AI : http://localhost:${PORT} ${KEY ? '(' + (GEM ? 'Gemini' : 'Claude') + ')' : '(ATTENTION : aucune clé API)'}`));
