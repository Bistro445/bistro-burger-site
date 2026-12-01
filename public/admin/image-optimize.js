// Allège une photo AVANT son envoi dans Supabase (ajouté le 01/12/2026).
// Une photo de téléphone ou un PNG fait souvent 2 à 5 Mo ; le site n'a besoin que de 1200 px de large.
// La photo est redimensionnée (1200 px de large au plus) et enregistrée en WebP qualité 0,8
// (≈ 100 à 250 Ko au lieu de 2 Mo). Les GIF (animations) ne sont pas touchés.
// En cas de souci (navigateur trop ancien, image illisible), la photo d'origine est envoyée telle quelle :
// cette étape ne peut jamais empêcher un envoi.
(function () {
  "use strict";
  var MAX_WIDTH = 1200;
  var QUALITY = 0.8;
  var MIN_BYTES = 200 * 1024; // une image déjà légère et pas trop large n'est pas retouchée

  function loadImage(file) {
    if (window.createImageBitmap) {
      return window.createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () {
        return window.createImageBitmap(file);
      });
    }
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image illisible")); };
      img.src = url;
    });
  }

  function toBlob(canvas, type, quality) {
    return new Promise(function (resolve) { canvas.toBlob(resolve, type, quality); });
  }

  window.adminOptimizeImage = async function (file) {
    try {
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
      var img = await loadImage(file);
      var w = img.width, h = img.height;
      if (!w || !h) return file;
      if (file.size <= MIN_BYTES && w <= MAX_WIDTH) return file;
      var scale = Math.min(1, MAX_WIDTH / w);
      var canvas = document.createElement("canvas");
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      if (img.close) img.close();
      var blob = await toBlob(canvas, "image/webp", QUALITY);
      // Navigateur sans WebP : toBlob renvoie du PNG → on se rabat sur du JPEG.
      if (!blob || blob.type !== "image/webp") blob = await toBlob(canvas, "image/jpeg", QUALITY);
      if (!blob || blob.size >= file.size) return file;
      var name = String(file.name || "photo").replace(/\.[^.]+$/, "") + (blob.type === "image/webp" ? ".webp" : ".jpg");
      return new File([blob], name, { type: blob.type, lastModified: Date.now() });
    } catch (err) {
      console.warn("[admin] Photo envoyée sans allègement :", err && err.message);
      return file;
    }
  };
})();
