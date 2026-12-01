"use strict";
// Relais des photos (ajouté le 01/12/2026).
//
// Pourquoi : les photos déposées depuis l'admin vivent dans Supabase Storage (espace `site-images`).
// Servies directement depuis Supabase, chaque visite les retéléchargeait chez Supabase (PNG d'environ
// 2,2 Mo chacune, sans cache navigateur) et l'offre gratuite (5 Go de « Cached Egress » par mois) était
// dépassée en novembre 2026.
//
// Ce que fait ce module :
//  1. Dans les données PUBLIQUES du site (data.generated.js, accueil, llms.txt), les adresses
//     https://<projet>.supabase.co/storage/v1/object/public/site-images/<fichier> deviennent
//     https://bistroburgergardanne.com/media/site-images/<fichier>. L'admin, lui, lit Supabase
//     directement : les adresses enregistrées dans Supabase ne changent pas.
//  2. La route /media/site-images/<fichier> va chercher la photo chez Supabase UNE SEULE fois,
//     l'allège (WebP, 1200 px de large au plus) si le module `sharp` est installé, la garde sur
//     le disque du serveur Hostinger et la sert avec un cache navigateur d'un an (les noms de
//     fichiers sont uniques : une photo remplacée dans l'admin a toujours un nouveau nom).
//
// Interrupteur : variable d'environnement MEDIA_RELAY=off → retour exact à l'ancien
// fonctionnement (photos servies par Supabase), sans toucher au code.
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");

const BUCKET = "site-images";
const ROUTE_PREFIX = "/media/" + BUCKET + "/";
const CACHE_DIR = process.env.MEDIA_CACHE_DIR || path.join(os.tmpdir(), "bistro-burger-media");
const MAX_WIDTH = 1200;
const WEBP_QUALITY = 78;
const MAX_SOURCE_BYTES = 15 * 1024 * 1024; // garde-fou : on ne relaie pas un fichier énorme
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(png|jpe?g|webp|gif)$/i;
const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

let sharp = null;
try {
  sharp = require("sharp"); // facultatif : sans lui, les photos sont relayées telles quelles
} catch {
  sharp = null;
}

function enabled(env = process.env) {
  return String(env.MEDIA_RELAY || "").toLowerCase() !== "off" && !!env.SUPABASE_URL;
}

function storagePrefix(supabaseUrl) {
  return String(supabaseUrl || "").replace(/\/+$/, "") + "/storage/v1/object/public/" + BUCKET + "/";
}

// Remplace les adresses Supabase des photos par les adresses du relais, partout dans un objet
// (copie : l'objet d'origine n'est pas modifié).
function rewriteUrls(data, env = process.env, origin) {
  if (!enabled(env) || data == null) return data;
  const from = storagePrefix(env.SUPABASE_URL);
  const to = String(origin || env.SITE_URL || "https://bistroburgergardanne.com").replace(/\/+$/, "") + ROUTE_PREFIX;
  const json = JSON.stringify(data);
  if (!json.includes(from)) return data;
  return JSON.parse(json.split(from).join(to));
}

function ensureCacheDir() {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    return true;
  } catch (err) {
    console.warn("[mediaRelay] Dossier de cache indisponible (" + CACHE_DIR + ") : " + err.message);
    return false;
  }
}

// Une seule récupération à la fois par photo, même si 20 visiteurs arrivent en même temps.
const inflight = new Map();

async function fetchAndStore(file, wantsWebp, env) {
  const ext = file.split(".").pop().toLowerCase();
  const convert = !!sharp && wantsWebp && ext !== "gif" && ext !== "webp";
  const key = crypto.createHash("sha1").update(file).digest("hex") + (convert ? ".webp" : "." + ext);
  const diskPath = path.join(CACHE_DIR, key);
  const type = convert ? "image/webp" : TYPES[ext];

  if (fs.existsSync(diskPath)) return { diskPath, type };

  if (!inflight.has(key)) {
    inflight.set(
      key,
      (async () => {
        const res = await fetch(storagePrefix(env.SUPABASE_URL) + encodeURIComponent(file));
        if (!res.ok) {
          const err = new Error("Supabase a répondu " + res.status);
          err.status = res.status === 404 || res.status === 400 ? 404 : 502;
          throw err;
        }
        let buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_SOURCE_BYTES) throw Object.assign(new Error("Fichier trop lourd"), { status: 502 });
        if (convert) {
          try {
            buf = await sharp(buf).rotate().resize({ width: MAX_WIDTH, withoutEnlargement: true }).webp({ quality: WEBP_QUALITY }).toBuffer();
          } catch (err) {
            // Conversion impossible : on garde l'original (le site reste correct, juste plus lourd).
            console.warn("[mediaRelay] Conversion impossible pour " + file + " : " + err.message);
            const fallback = path.join(CACHE_DIR, crypto.createHash("sha1").update(file).digest("hex") + "." + ext);
            fs.writeFileSync(fallback, buf);
            return { diskPath: fallback, type: TYPES[ext] };
          }
        }
        if (ensureCacheDir()) {
          const tmp = diskPath + "." + process.pid + ".tmp";
          fs.writeFileSync(tmp, buf);
          fs.renameSync(tmp, diskPath);
          return { diskPath, type };
        }
        return { buffer: buf, type };
      })().finally(() => inflight.delete(key))
    );
  }
  return inflight.get(key);
}

// Route Express : app.get("/media/site-images/:file", mediaRelay.handler)
function handler(req, res) {
  const env = process.env;
  const file = req.params.file;
  if (!enabled(env) || !FILE_RE.test(file || "")) return res.status(404).type("text/plain").send("Not found");
  const wantsWebp = /image\/webp/i.test(req.headers.accept || "");
  fetchAndStore(file, wantsWebp, env)
    .then((out) => {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("Vary", "Accept");
      res.type(out.type);
      if (out.buffer) return res.send(out.buffer);
      return res.sendFile(out.diskPath);
    })
    .catch((err) => {
      if (err.status !== 404) console.error("[mediaRelay] " + file + " : " + err.message);
      // En cas de souci, on renvoie vers la photo d'origine chez Supabase : le visiteur la voit quand même.
      if (err.status === 404) return res.status(404).type("text/plain").send("Not found");
      res.setHeader("Cache-Control", "no-store");
      return res.redirect(302, storagePrefix(env.SUPABASE_URL) + encodeURIComponent(file));
    });
}

module.exports = { rewriteUrls, handler, enabled, ROUTE_PREFIX, hasSharp: () => !!sharp, CACHE_DIR };
