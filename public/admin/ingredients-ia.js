"use strict";
/* Liste d'ingrédients et allergènes des burgers et des plats (28/12/2026). L'IA propose (api/admin/fiche-ia.js, mode « ingredients »),
   le restaurant corrige. Enregistré dans la fiche : ingredients = [{ n: nom, a: [allergènes], v: [à vérifier] }], allergOk = vérifié.
   Le site n'affiche les allergènes que si allergOk est vrai ; toute modification de la liste le remet à faux. */
(() => {
  // Mêmes intitulés que api/_lib/allergenes.js.
  const ALLERGENES = ["Gluten", "Crustacés", "Œufs", "Poisson", "Arachides", "Soja", "Lait", "Fruits à coque", "Céleri", "Moutarde", "Sésame", "Sulfites", "Lupin", "Mollusques"];
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const only = (list) => ALLERGENES.filter((a) => Array.isArray(list) && list.includes(a));

  // before : élément du formulaire devant lequel placer le bloc ; item : fiche ouverte ; descInput : champ Description.
  // Renvoie { read() } : champs à ajouter à la fiche au moment d'enregistrer.
  window.attachIngredients = ({ before, item, descInput, getName, rubrique }) => {
    let rows = (Array.isArray(item.ingredients) ? item.ingredients : []).filter((r) => r && r.n).map((r) => ({ n: String(r.n), a: only(r.a), v: only(r.v) }));

    const box = el("section");
    box.style.cssText = "margin:18px 0; padding:14px; border:1px solid rgba(27,109,95,.25); border-radius:12px;";
    const btn = el("button", "btn-secondary", "✨ Proposer les ingrédients et allergènes");
    btn.type = "button";
    btn.style.marginTop = "10px";
    const status = el("p", "dashboard-note", "L'IA part de votre description. Sur le site, la liste s'affiche sous la description, puis les pictogrammes des allergènes à la fin.");
    status.setAttribute("role", "status");
    const list = el("div");
    const add = el("button", "btn-secondary", "+ Ajouter un ingrédient");
    add.type = "button";
    add.style.marginTop = "10px";
    const okLine = el("label");
    okLine.style.cssText = "display:flex; gap:10px; align-items:flex-start; margin-top:16px; font-weight:600; line-height:1.45; cursor:pointer;";
    const ok = el("input");
    ok.type = "checkbox";
    ok.checked = item.allergOk === true;
    ok.style.cssText = "width:20px; height:20px; flex:none; margin:1px 0 0;";
    okLine.append(ok, el("span", "", "J'ai vérifié les allergènes (étiquettes et recettes) : les afficher sur le site"));
    const okNote = el("p", "dashboard-note");
    box.append(el("span", "field-label", "Ingrédients et allergènes"), btn, status, list, add, okLine, okNote);
    before.insertAdjacentElement("beforebegin", box);

    // Prévient le formulaire (brouillon automatique).
    const notify = () => box.dispatchEvent(new Event("input", { bubbles: true }));
    const note = () => {
      okLine.style.display = rows.length ? "flex" : "none";
      okNote.textContent = !rows.length ? "" : ok.checked
        ? "Les allergènes seront visibles par les clients après « Enregistrer »."
        : "Sans cette case, le site affiche les ingrédients et invite le client à demander les allergènes à l'équipe.";
    };
    const changed = () => { ok.checked = false; note(); notify(); };
    ok.addEventListener("change", note);

    // Change l'ordre d'affichage. Les allergènes ne changent pas : la case « vérifié » reste cochée.
    function move(i, dir) {
      const j = i + dir;
      if (j < 0 || j >= rows.length) return;
      [rows[i], rows[j]] = [rows[j], rows[i]];
      draw();
      notify();
      const row = list.children[j];
      const same = row.querySelector('[data-move="' + dir + '"]');
      (same.disabled ? row.querySelector('[data-move="' + -dir + '"]') : same).focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
    }

    function draw() {
      list.replaceChildren(...rows.map((r, i) => {
        const row = el("div");
        row.style.cssText = "margin-top:10px; padding:10px; border-radius:10px; background:rgba(27,109,95,.06);";
        const top = el("div");
        top.style.cssText = "display:flex; gap:8px; align-items:center;";
        const name = el("input", "field");
        name.value = r.n;
        name.maxLength = 80;
        name.autocomplete = "off";
        name.placeholder = "Ingrédient";
        name.style.cssText = "margin:0; flex:1; min-width:0;";
        name.setAttribute("aria-label", "Ingrédient " + (i + 1));
        name.addEventListener("input", () => { r.n = name.value; ok.checked = false; note(); });
        name.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
        const del = el("button", "btn-secondary", "✕");
        del.type = "button";
        del.style.cssText = "width:44px; flex:none; margin:0; padding:10px 0;";
        del.setAttribute("aria-label", "Retirer " + (r.n || "cet ingrédient"));
        del.addEventListener("click", () => { rows.splice(i, 1); draw(); changed(); });
        top.append(name, del);
        const tags = el("div");
        tags.style.cssText = "display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;";
        tags.style.alignItems = "center";
        // Seuls les allergènes présents ou possibles sont affichés ; les autres s'ajoutent par la liste déroulante.
        ALLERGENES.filter((a) => r.a.includes(a) || r.v.includes(a)).forEach((a) => {
          const on = r.a.includes(a);
          const t = el("button");
          t.innerHTML = (window.allergenIcon ? window.allergenIcon(a, 22, true) : "") + " " + a + (on ? " ✕" : " ?");
          t.title = on ? "Retirer cet allergène" : "Possible : touchez pour confirmer qu'il est présent";
          t.type = "button";
          t.dataset.allergen = a;
          t.setAttribute("aria-pressed", String(on));
          t.style.cssText = "font:inherit; font-size:13px; padding:5px 10px; border-radius:999px; cursor:pointer; " +
            (on ? "background:#1B6D5F; color:#fff; border:1px solid #1B6D5F;" : "background:#FFF3DC; color:#7A4A00; border:1px dashed #C98A1B;");
          t.addEventListener("click", () => {
            r.a = on ? r.a.filter((x) => x !== a) : only(r.a.concat(a));
            r.v = r.v.filter((x) => x !== a);
            draw();
            changed();
          });
          tags.append(t);
        });
        const more = el("select");
        more.setAttribute("aria-label", "Ajouter un allergène à " + (r.n || "cet ingrédient"));
        more.style.cssText = "font:inherit; font-size:13px; padding:5px 8px; border-radius:999px; border:1px solid rgba(0,0,0,.2); background:#fff; color:#555;";
        more.append(new Option("+ Allergène", ""), ...ALLERGENES.filter((a) => !r.a.includes(a) && !r.v.includes(a)).map((a) => new Option(a, a)));
        more.addEventListener("change", () => {
          if (!more.value) return;
          r.a = only(r.a.concat(more.value));
          draw();
          changed();
        });
        tags.append(more);
        const arrows = el("div");
        arrows.style.cssText = "display:flex; gap:6px; margin-left:auto;";
        [[-1, "↑", "Monter "], [1, "↓", "Descendre "]].forEach(([dir, sign, verb]) => {
          const b = el("button", "btn-secondary", sign);
          b.type = "button";
          b.dataset.move = dir;
          b.disabled = i + dir < 0 || i + dir >= rows.length;
          b.title = verb.trim();
          b.setAttribute("aria-label", verb + (r.n || "cet ingrédient"));
          b.style.cssText = "width:44px; height:40px; margin:0; padding:0; font-size:18px; line-height:1;" + (b.disabled ? " opacity:.3; cursor:default;" : "");
          b.addEventListener("click", () => move(i, dir));
          arrows.append(b);
        });
        tags.append(arrows);
        row.append(top, tags);
        return row;
      }));
      note();
    }

    add.addEventListener("click", () => {
      rows.push({ n: "", a: [], v: [] });
      draw();
      changed();
      list.lastChild.querySelector("input").focus();
    });

    btn.addEventListener("click", async () => {
      if (rows.some((r) => r.n.trim()) && !confirm("Remplacer la liste actuelle par une nouvelle proposition ?")) return;
      btn.disabled = true;
      status.textContent = "Recherche des ingrédients et des allergènes…";
      try {
        const facts = document.getElementById(descInput.id + "-ia-precisions");
        const headers = await window.adminAuth.authHeader();
        const res = await fetch("/api/admin/fiche-ia", {
          method: "POST",
          headers: Object.assign({ "Content-Type": "application/json" }, headers),
          body: JSON.stringify({ mode: "ingredients", nom: getName(), rubrique, desc: descInput.value, ingredients: rows.map((r) => r.n.trim()).filter(Boolean).join(", "), precisions: facts ? facts.value : "" }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "L'IA n'a pas répondu. Réessayez dans une minute.");
        if (!box.isConnected) return; // fiche fermée entre-temps
        rows = json.items.map((r) => ({ n: r.n, a: only(r.a), v: only(r.v) }));
        draw();
        changed();
        status.textContent = (json.premium ? "Proposé avec le modèle premium. " : "Proposé avec le modèle standard. ") +
          "En vert : allergène présent. Avec « ? » : possible, à vérifier sur l'étiquette ou la recette. Touchez un « ? » pour confirmer l'allergène, un vert pour l'enlever." +
          (json.manque.length ? " Semble oublié : " + json.manque.join(", ") + "." : "");
      } catch (err) {
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    });

    draw();
    return {
      // Pour fiches-auto.js : contenu brut (avec les « ? ») et allergènes encore à vérifier.
      raw: () => ({ ingredients: rows.map((r) => ({ n: r.n, a: r.a, v: r.v })), allergOk: ok.checked }),
      pending: () => rows.filter((r) => r.n.trim() && r.v.length).map((r) => r.n.trim() + " : " + r.v.join(", ")),
      read() {
        const clean = rows.map((r) => ({ n: r.n.replace(/\s+/g, " ").trim(), a: r.a, v: r.v })).filter((r) => r.n);
        if (!clean.length) return {};
        // Une fois vérifiés, les « ? » n'ont plus lieu d'être.
        return { ingredients: clean.map((r) => (ok.checked || !r.v.length ? { n: r.n, a: r.a } : r)), allergOk: ok.checked };
      },
    };
  };
})();
