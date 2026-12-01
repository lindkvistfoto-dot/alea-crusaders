const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./kartakademin-renderer-BCO6QwOe.js","./colorToUniform-BmnfHcu-.js","./CanvasTextSystem-Asr-H5Rn.js","./CanvasPool-Bslw_h-q.js","./SharedSystems-DlK8cV3X.js"])))=>i.map(i=>d[i]);
import DiceBox from "https://unpkg.com/@3d-dice/dice-box@1.1.4/dist/dice-box.es.min.js";
//#region \0vite/modulepreload-polyfill.js
(function polyfill() {
	const relList = document.createElement("link").relList;
	if (relList && relList.supports && relList.supports("modulepreload")) return;
	for (const link of document.querySelectorAll("link[rel=\"modulepreload\"]")) processPreload(link);
	new MutationObserver((mutations) => {
		for (const mutation of mutations) {
			if (mutation.type !== "childList") continue;
			for (const node of mutation.addedNodes) if (node.tagName === "LINK" && node.rel === "modulepreload") processPreload(node);
		}
	}).observe(document, {
		childList: true,
		subtree: true
	});
	function getFetchOpts(link) {
		const fetchOpts = {};
		if (link.integrity) fetchOpts.integrity = link.integrity;
		if (link.referrerPolicy) fetchOpts.referrerPolicy = link.referrerPolicy;
		if (link.crossOrigin === "use-credentials") fetchOpts.credentials = "include";
		else if (link.crossOrigin === "anonymous") fetchOpts.credentials = "omit";
		else fetchOpts.credentials = "same-origin";
		return fetchOpts;
	}
	function processPreload(link) {
		if (link.ep) return;
		link.ep = true;
		const fetchOpts = getFetchOpts(link);
		fetch(link.href, fetchOpts);
	}
})();
//#endregion
//#region features/material/zip-import.js?v=0.34.92
async function readAleaImageZip(file) {
	if (!file || file.size < 22 || file.size > 600 * 1024 * 1024) throw Error("Välj en ZIP-fil på högst 600 MB.");
	const tailLength = Math.min(65557, file.size);
	const tail = new DataView(await file.slice(file.size - tailLength).arrayBuffer());
	let eocd = -1;
	for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 101010256 && i + 22 + tail.getUint16(i + 20, true) === tail.byteLength) {
		eocd = i;
		break;
	}
	if (eocd < 0) throw Error("ZIP-filen är ofullständig.");
	const count = tail.getUint16(eocd + 10, true), size = tail.getUint32(eocd + 12, true), offset = tail.getUint32(eocd + 16, true);
	if (!count || count > 120 || size > 1024 * 1024 || offset + size > file.size) throw Error("ZIP-paketets filindex är ogiltigt.");
	const central = new DataView(await file.slice(offset, offset + size).arrayBuffer());
	const decode = new TextDecoder("utf-8", { fatal: true });
	let pos = 0, total = 0, manifest = null;
	const entries = [];
	for (let i = 0; i < count; i++) {
		if (pos + 46 > central.byteLength || central.getUint32(pos, true) !== 33639248) throw Error("ZIP-indexet är skadat.");
		const flags = central.getUint16(pos + 8, true), method = central.getUint16(pos + 10, true), compressed = central.getUint32(pos + 20, true), plain = central.getUint32(pos + 24, true), nameLen = central.getUint16(pos + 28, true), extra = central.getUint16(pos + 30, true), comment = central.getUint16(pos + 32, true), local = central.getUint32(pos + 42, true);
		if (nameLen > 230 || pos + 46 + nameLen + extra + comment > central.byteLength) throw Error("ZIP-filnamnet är skadat.");
		const name = decode.decode(new Uint8Array(central.buffer, central.byteOffset + pos + 46, nameLen));
		pos += 46 + nameLen + extra + comment;
		if (!name || name.includes("/") || name.includes("\\") || name.includes("..") || /[\u0000-\u001f]/.test(name)) throw Error("Ogiltigt ZIP-filnamn.");
		if (method !== 0 || (flags & 1) !== 0 || compressed !== plain || plain > 20 * 1024 * 1024) throw Error("Importen kräver okomprimerade filer under 20 MB: " + name);
		const header = new DataView(await file.slice(local, local + 30).arrayBuffer());
		if (header.byteLength !== 30 || header.getUint32(0, true) !== 67324752) throw Error("Saknat lokalt filhuvud: " + name);
		const start = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
		if (start + plain > file.size) throw Error("Avklippt bild: " + name);
		const mime = /\.png$/i.test(name) ? "image/png" : /\.jpe?g$/i.test(name) ? "image/jpeg" : /\.webp$/i.test(name) ? "image/webp" : null;
		const blob = file.slice(start, start + plain, mime || "application/json");
		if (name === "manifest.json") {
			if (plain > 1024 * 1024) throw Error("För stort importmanifest.");
			try {
				manifest = JSON.parse(await blob.text());
			} catch (_) {
				throw Error("Ogiltigt importmanifest.");
			}
		} else if (mime) {
			total += plain;
			if (total > 500 * 1024 * 1024) throw Error("För mycket bilddata i importpaketet.");
			entries.push({
				name,
				file: new File([blob], name, { type: mime })
			});
		} else throw Error("Okänd filtyp i ZIP: " + name);
	}
	if (!manifest || manifest.schema_version !== 1 || !Array.isArray(manifest.images) || manifest.images.length !== entries.length) throw Error("ZIP-paketet saknar korrekt Alea-importmanifest.");
	const metadata = /* @__PURE__ */ new Map();
	for (const item of manifest.images) {
		if (!item || typeof item.filename !== "string" || metadata.has(item.filename) || typeof item.title !== "string" || !item.title.trim() || item.title.length > 160 || item.category !== "location" || String(item.description || "").length > 2e3) throw Error("Ogiltigt importmanifest för en bild.");
		metadata.set(item.filename, item);
	}
	for (const entry of entries) {
		const info = metadata.get(entry.name);
		if (!info || info.size_bytes !== entry.file.size) throw Error("Importmanifestet matchar inte " + entry.name);
		entry.title = info.title;
		entry.description = String(info.description || "");
	}
	return {
		campaignId: manifest.campaign_id,
		entries
	};
}
if (typeof window !== "undefined") window.aleaReadImageZip = readAleaImageZip;
//#endregion
//#region features/material/storage.js?v=0.34.92
var GIMLI_BUCKET = "campaign-materials", GIMLI_MAX_BYTES = 20 * 1024 * 1024;
var GIMLI_FORMATS = {
	"image/png": ["png", "image"],
	"image/jpeg": ["jpg", "image"],
	"image/webp": ["webp", "image"],
	"application/pdf": ["pdf", "document"],
	"text/plain": ["txt", "text"]
};
var GIMLI_CATEGORIES = {
	location: "Platser",
	npc: "SLP",
	monster: "Monster",
	item: "Föremål",
	map: "Kartor",
	document: "Dokument",
	other: "Övrigt"
};
var gimliRows = [], gimliPreviewUrl = "", gimliUploading = false;
function gimliMime(file) {
	const name = String(file?.name || "").toLowerCase();
	const exts = {
		".png": "image/png",
		".jpg": "image/jpeg",
		".jpeg": "image/jpeg",
		".webp": "image/webp",
		".pdf": "application/pdf",
		".txt": "text/plain"
	};
	const mime = exts[Object.keys(exts).find((x) => name.endsWith(x))];
	if (!mime || file.type && file.type !== mime) throw Error("Tillåtna filer är PNG, JPG, WebP, PDF och TXT.");
	return mime;
}
function gimliSignature(mime, bytes) {
	const a = [...bytes], str = (pos, n) => String.fromCharCode(...a.slice(pos, pos + n));
	if (mime === "image/png") return a.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
	if (mime === "image/jpeg") return a[0] === 255 && a[1] === 216 && a[2] === 255;
	if (mime === "image/webp") return str(0, 4) === "RIFF" && str(8, 4) === "WEBP";
	if (mime === "application/pdf") return str(0, 5) === "%PDF-";
	if (mime === "text/plain") return !a.some((x) => x === 0 || x < 9 || x > 13 && x < 32 || x === 127);
	return false;
}
async function gimliValidate(file) {
	if (!file || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > GIMLI_MAX_BYTES) throw Error("Filen måste vara mellan 1 byte och 20 MB.");
	const mime = gimliMime(file);
	if (!gimliSignature(mime, new Uint8Array(await file.slice(0, mime === "text/plain" ? Math.min(file.size, 4096) : 16).arrayBuffer()))) throw Error("Filens innehåll stämmer inte med filtypen.");
	return {
		mime,
		ext: GIMLI_FORMATS[mime][0],
		kind: GIMLI_FORMATS[mime][1]
	};
}
function gimliPath(campaign, id, filename) {
	const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
	if (!uuid.test(campaign) || !uuid.test(id) || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(filename) || filename.includes("..")) throw Error("Ogiltig lagringsadress.");
	return campaign + "/" + id + "/" + filename;
}
function gimliFilename(name, ext) {
	return (String(name || "material").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]/g, "-").replace(/\.[^.]+$/, "").replace(/\.+/g, "-").slice(0, 75) || "material") + "." + ext;
}
function gimliCanUpload() {
	return !!activeUser()?.admin || centralCampaignRole === "gm";
}
async function gimliStorage(path, options = {}) {
	const res = await mapStorageFetch("object/" + GIMLI_BUCKET + "/" + encodeStoragePath(path), options);
	if (!res.ok) {
		const json = await res.json().catch(() => null);
		throw Error(json?.message || json?.error || "Storage HTTP " + res.status);
	}
	return res;
}
async function gimliThumbnail(file, mime) {
	if (!mime.startsWith("image/") || typeof createImageBitmap !== "function") return null;
	let img;
	try {
		img = await createImageBitmap(file);
		if (!img.width || !img.height || img.width * img.height > 6e7) return null;
		const c = document.createElement("canvas"), scale = Math.min(1, 420 / Math.max(img.width, img.height));
		c.width = Math.max(1, Math.round(img.width * scale));
		c.height = Math.max(1, Math.round(img.height * scale));
		c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
		const blob = await new Promise((resolve) => c.toBlob(resolve, "image/webp", .78));
		return blob?.type === "image/webp" && blob.size > 0 ? blob : null;
	} catch (e) {
		console.warn("Miniatyr saknas", e);
		return null;
	} finally {
		img?.close?.();
	}
}
async function gimliUploadMaterial({ campaignId, file, title, category = "other", description = "", progress = () => {} }) {
	if (!gimliCanUpload()) throw Error("Endast SL får ladda upp.");
	if (String(campaignId || "") !== String(centralCampaignId || "") || !campaignId) throw Error("Välj aktiv kampanj.");
	if (!GIMLI_CATEGORIES[category]) throw Error("Ogiltig kategori.");
	title = String(title || "").trim();
	description = String(description || "");
	if (!title || title.length > 160 || description.length > 2e3) throw Error("Kontrollera titel och beskrivning.");
	const info = await gimliValidate(file), id = crypto.randomUUID();
	const original = gimliPath(campaignId, id, gimliFilename(file.name, info.ext));
	const thumb = gimliPath(campaignId, id, "thumb.webp"), uploaded = [];
	try {
		progress("Laddar upp fil…");
		await gimliStorage(original, {
			method: "POST",
			headers: {
				"Content-Type": info.mime,
				"x-upsert": "false"
			},
			body: file
		});
		uploaded.push(original);
		if (info.kind === "image") {
			progress("Skapar miniatyr…");
			const small = await gimliThumbnail(file, info.mime);
			if (small) {
				await gimliStorage(thumb, {
					method: "POST",
					headers: {
						"Content-Type": "image/webp",
						"x-upsert": "false"
					},
					body: small
				});
				uploaded.push(thumb);
			}
		}
		progress("Registrerar materialet…");
		const result = await dbJson("campaign_materials?select=*", {
			method: "POST",
			headers: { Prefer: "return=representation" },
			body: JSON.stringify({
				id,
				campaign_id: campaignId,
				title,
				description,
				category,
				asset_kind: info.kind,
				storage_bucket: GIMLI_BUCKET,
				storage_path: original,
				thumbnail_path: uploaded.includes(thumb) ? thumb : null,
				mime_type: info.mime,
				original_filename: String(file.name).slice(0, 160),
				file_size_bytes: file.size
			})
		});
		if (!Array.isArray(result) || result.length !== 1) throw Error("Kunde inte registrera materialet.");
		progress("Klart. Materialet är privat.");
		return result[0];
	} catch (error) {
		await gimliRollbackFiles(uploaded);
		throw error;
	}
}
async function gimliRollbackFiles(paths) {
	const failed = [];
	for (const path of paths.slice().reverse()) try {
		await gimliStorage(path, { method: "DELETE" });
	} catch (error) {
		failed.push(path);
		console.error("Gimli: orphan file requires cleanup", path, error);
	}
	if (failed.length) throw Error("Misslyckad uppladdning: osparade filer behöver rensas av SL.");
}
async function gimliReadFile(record, thumbnail = false) {
	if (record?.storage_bucket !== GIMLI_BUCKET) throw Error("Den här läsaren hanterar endast privata materialfiler.");
	return (await gimliStorage(thumbnail && record.thumbnail_path ? record.thumbnail_path : record.storage_path, { method: "GET" })).blob();
}
function gimliStatus(message, isError = false) {
	const status = $("gimliStatus");
	if (status) {
		status.textContent = message;
		status.classList.toggle("error", isError);
	}
}
async function gimliFileSelected(file) {
	if (gimliPreviewUrl) {
		URL.revokeObjectURL(gimliPreviewUrl);
		gimliPreviewUrl = "";
	}
	const preview = $("gimliPreview"), submit = $("gimliSubmit");
	if (preview) preview.replaceChildren();
	if (submit) submit.disabled = !file;
	if (!file) {
		gimliStatus("Välj en bild eller ett dokument.");
		return;
	}
	try {
		const info = await gimliValidate(file);
		const title = $("gimliTitle");
		if (title && !title.value) title.value = file.name.replace(/\.[^.]+$/, "").slice(0, 160);
		if (preview && info.kind === "image") {
			gimliPreviewUrl = URL.createObjectURL(file);
			const img = document.createElement("img");
			img.src = gimliPreviewUrl;
			img.alt = "Förhandsgranskning";
			preview.append(img);
		} else if (preview) preview.textContent = file.name + " · " + Math.ceil(file.size / 1024) + " kB";
		gimliStatus("Filen är validerad och redo att laddas upp.");
	} catch (e) {
		if (submit) submit.disabled = true;
		gimliStatus(e.message, true);
	}
}
async function gimliSubmitFile(event) {
	event?.preventDefault?.();
	if (gimliUploading) return;
	const input = $("gimliFile"), button = $("gimliSubmit");
	gimliUploading = true;
	if (button) button.disabled = true;
	try {
		const file = input?.files?.[0];
		const result = await gimliUploadMaterial({
			campaignId: centralCampaignId,
			file,
			title: $("gimliTitle")?.value || "",
			description: $("gimliDescription")?.value || "",
			category: $("gimliCategory")?.value || "other",
			progress: gimliStatus
		});
		if (input) input.value = "";
		if ($("gimliTitle")) $("gimliTitle").value = "";
		if ($("gimliDescription")) $("gimliDescription").value = "";
		await gimliFileSelected(null);
		gimliStatus("✓ " + result.title + " lagrad privat. Den är inte delad med spelarna.");
		await gimliLoadRecent();
	} catch (e) {
		gimliStatus("Uppladdningen misslyckades: " + e.message, true);
	} finally {
		gimliUploading = false;
		if (button) button.disabled = !input?.files?.length;
	}
}
async function gimliLoadRecent() {
	const box = $("gimliRecent");
	if (!box) return;
	if (!gimliCanUpload() || !centralCampaignId) {
		box.textContent = "Välj först en kampanj som du administrerar.";
		return;
	}
	try {
		const rows = await dbJson("campaign_materials?campaign_id=eq." + encodeURIComponent(centralCampaignId) + "&storage_bucket=eq.campaign-materials&select=id,title,category,asset_kind,mime_type,storage_bucket,storage_path,thumbnail_path,archived_at,created_at&order=created_at.desc&limit=12");
		gimliRows = Array.isArray(rows) ? rows : [];
		box.innerHTML = gimliRows.length ? gimliRows.map((row) => "<div class=\"gimli-row\"><span><b>" + escAttr(row.title) + "</b><small>" + escAttr(GIMLI_CATEGORIES[row.category] || "Övrigt") + " · " + escAttr(row.mime_type) + (row.archived_at ? " · Arkiverad" : " · Endast SL") + "</small></span><button type=\"button\" class=\"smallbtn\" onclick=\"gimliShowStored('" + row.id + "')\">Förhandsvisa</button></div>").join("") : "<p class=\"muted\">Inget material uppladdat ännu.</p>";
	} catch (e) {
		gimliStatus("Kunde inte visa material: " + e.message, true);
	}
}
async function gimliShowStored(id) {
	if (!gimliCanUpload()) return;
	const record = gimliRows.find((r) => r.id === id), preview = $("gimliStoredPreview");
	if (!record || !preview) return;
	try {
		const blob = await gimliReadFile(record, true);
		if (gimliPreviewUrl) {
			URL.revokeObjectURL(gimliPreviewUrl);
			gimliPreviewUrl = "";
		}
		gimliPreviewUrl = URL.createObjectURL(blob);
		preview.replaceChildren();
		if (record.asset_kind === "image") {
			const img = document.createElement("img");
			img.src = gimliPreviewUrl;
			img.alt = record.title;
			preview.append(img);
		} else {
			const a = document.createElement("a");
			a.href = gimliPreviewUrl;
			a.target = "_blank";
			a.rel = "noopener noreferrer";
			a.textContent = "Öppna " + record.title;
			preview.append(a);
		}
	} catch (e) {
		gimliStatus("Kunde inte läsa filen: " + e.message, true);
	}
}
var gimliZipBusy = false;
function gimliZipStatus(message, error = false) {
	const node = $("gimliZipStatus");
	if (node) {
		node.textContent = message;
		node.classList.toggle("error", error);
	}
}
async function gimliImportZip(event) {
	event?.preventDefault?.();
	if (gimliZipBusy || gimliUploading) return;
	const zip = $("gimliZipFile")?.files?.[0], button = $("gimliZipSubmit");
	if (!gimliCanUpload() || !centralCampaignId) {
		gimliZipStatus("Endast SL för en aktiv kampanj får importera.", true);
		return;
	}
	gimliZipBusy = true;
	if (button) button.disabled = true;
	const campaign = centralCampaignId;
	let imported = 0, skipped = 0, failed = 0, firstError = "";
	try {
		if (!zip) throw Error("Välj ZIP-paketet från Skelettbyn först.");
		if (typeof window.aleaReadImageZip !== "function") throw Error("ZIP-läsaren kunde inte starta. Ladda om Alea Crusaders.");
		gimliZipStatus("Kontrollerar bildpaketet…");
		const result = await window.aleaReadImageZip(zip);
		if (result.campaignId !== campaign) throw Error("ZIP-paketet hör till en annan kampanj.");
		for (let i = 0; i < result.entries.length; i++) {
			if (centralCampaignId !== campaign || !gimliCanUpload()) throw Error("Kampanjen eller din SL-behörighet ändrades – importen avbröts.");
			const entry = result.entries[i];
			gimliZipStatus("Bild " + (i + 1) + " av " + result.entries.length + ": " + entry.name + " · " + imported + " importerade, " + skipped + " befintliga");
			try {
				const existing = await dbJson("campaign_materials?campaign_id=eq." + encodeURIComponent(campaign) + "&category=eq.location&original_filename=eq." + encodeURIComponent(entry.name) + "&archived_at=is.null&select=id&limit=1");
				if (Array.isArray(existing) && existing.length) {
					skipped++;
					continue;
				}
				await gimliUploadMaterial({
					campaignId: campaign,
					file: entry.file,
					title: entry.title,
					category: "location",
					description: entry.description
				});
				imported++;
			} catch (error) {
				failed++;
				if (!firstError) firstError = String(error.message || error);
				console.error("Gimli: ZIP-bilden kunde inte importeras", entry.name, error);
			}
		}
		gimliZipStatus("✓ " + imported + " platsbilder importerade, " + skipped + " dubbletter överhoppade, " + failed + " misslyckades. Bilderna är privata." + (firstError ? " Första felet: " + firstError : ""), failed > 0);
		await gimliLoadRecent();
	} catch (error) {
		gimliZipStatus("Importen avbröts: " + error.message, true);
	} finally {
		gimliZipBusy = false;
		if (button) button.disabled = false;
	}
}
function gimliMountAdmin() {
	if (document.querySelector("[data-admin-section=\"materials\"]")) return;
	const place = document.querySelector(".admin-nav-card[onclick*=\"places\"]");
	if (!place) return;
	const button = document.createElement("button");
	button.type = "button";
	button.className = "admin-nav-card";
	button.onclick = () => openAdminSection("materials");
	button.innerHTML = "<span class=\"admin-nav-icon\">▧</span><span class=\"admin-nav-copy\"><b>Materiallagring</b><small>Gimli · säker uppladdning</small></span>";
	place.insertAdjacentElement("afterend", button);
	const section = document.createElement("section");
	section.className = "adminbox admin-detail hidden";
	section.dataset.adminSection = "materials";
	section.innerHTML = "<div class=\"adminsectionhead\"><h2>Gimli · Materiallagring</h2></div><p class=\"muted\">Endast SL kan se uppladdat material tills materialdelning införs.</p><form id=\"gimliForm\" class=\"gimli-form\" onsubmit=\"gimliSubmitFile(event)\"><label>Fil (JPG, PNG, WebP, PDF, TXT · max 20 MB)<input id=\"gimliFile\" type=\"file\" accept=\".jpg,.jpeg,.png,.webp,.pdf,.txt\" onchange=\"gimliFileSelected(this.files&&this.files[0])\" required></label><div id=\"gimliPreview\" class=\"gimli-preview\"></div><label>Titel<input id=\"gimliTitle\" maxlength=\"160\" required></label><label>Kategori<select id=\"gimliCategory\">" + Object.entries(GIMLI_CATEGORIES).map(([k, v]) => "<option value=\"" + k + "\">" + v + "</option>").join("") + "</select></label><label>Beskrivning<textarea id=\"gimliDescription\" maxlength=\"2000\" rows=\"2\"></textarea></label><div class=\"gimli-actions\"><button class=\"btn primary\" id=\"gimliSubmit\" type=\"submit\" disabled>Ladda upp privat</button><span id=\"gimliStatus\" role=\"status\" aria-live=\"polite\">Välj en fil.</span></div></form><div class=\"admin-subsection gimli-zip-import\"><div class=\"admin-subsection-head\"><h3>Platsbilder från Drive</h3></div><p class=\"muted\">Importera ZIP-paketet med Skelettbyns 39 bilder. Alla blir privata platsbilder, utan automatisk delning till spelarna. Redan importerade originalnamn hoppas över.</p><form id=\"gimliZipForm\" onsubmit=\"gimliImportZip(event)\"><label>Platsbilder (ZIP) <input id=\"gimliZipFile\" type=\"file\" accept=\".zip,application/zip\" required></label><div class=\"gimli-actions\"><button id=\"gimliZipSubmit\" type=\"submit\" class=\"btn primary\">Importera platsbilder</button><span id=\"gimliZipStatus\" role=\"status\" aria-live=\"polite\">Välj ZIP-paketet.</span></div></form></div><div class=\"admin-subsection\"><div class=\"admin-subsection-head\"><h3>Senaste uppladdningarna</h3><button type=\"button\" class=\"smallbtn\" onclick=\"gimliLoadRecent()\">Uppdatera</button></div><div id=\"gimliRecent\"></div><div id=\"gimliStoredPreview\" class=\"gimli-preview\"></div></div>";
	document.querySelector("#admin .admin-detail")?.insertAdjacentElement("beforebegin", section);
}
Object.assign(window, {
	gimliFileSelected,
	gimliSubmitFile,
	gimliImportZip,
	gimliLoadRecent,
	gimliShowStored,
	gimliMountAdmin
});
window.gimliMaterialApi = Object.freeze({
	canManage: gimliCanUpload,
	read: gimliReadFile,
	upload: gimliUploadMaterial,
	categories: GIMLI_CATEGORIES
});
//#endregion
//#region features/material/links.js?v=0.34.83
var ARAGORN_ENTITY_TYPES = Object.freeze({
	location: {
		label: "Plats",
		table: "campaign_locations"
	},
	npc: {
		label: "SLP",
		table: "campaign_npcs"
	},
	monster: {
		label: "Monster",
		table: "campaign_monsters"
	},
	combat_scene: {
		label: "Stridsscen",
		table: "campaign_combat_scenes"
	}
});
function createAragorn({ getSelected, getCampaign, getGeneration, canManage, request, escape, notify, reload, doc = () => document, confirmAction = (message) => window.confirm(message) }) {
	const state = {
		links: [],
		targets: [],
		kind: "location",
		search: "",
		linkSeq: 0,
		targetSeq: 0,
		timer: null,
		busy: false,
		syncBusy: false
	};
	const el = (id) => doc().getElementById(id);
	const active = (row, gen) => Boolean(row && canManage() && row.id === getSelected()?.id && row.campaign_id === getCampaign() && gen === getGeneration());
	const encode = (value) => encodeURIComponent(String(value));
	function status(message, error = false) {
		const node = el("aragornLinkStatus");
		if (node) {
			node.textContent = message;
			node.classList.toggle("is-error", error);
		}
	}
	function clear() {
		state.linkSeq++;
		state.targetSeq++;
		if (state.timer) clearTimeout(state.timer);
		state.timer = null;
		state.links = [];
		state.targets = [];
		state.search = "";
	}
	function html() {
		return "<section class=\"aragorn-links\" aria-label=\"Materialkopplingar\"><h4>Kopplade platser och personer</h4><p class=\"aragorn-help\">En bild kan kopplas till flera objekt. Kopplingar ändrar inte originalbilden.</p><div id=\"aragornLinkedList\" class=\"aragorn-linked-list\" aria-live=\"polite\">Hämtar kopplingar…</div><div class=\"aragorn-link-controls\"><label>Typ<select id=\"aragornTargetType\" onchange=\"aragornSetTargetType(this.value)\">" + Object.entries(ARAGORN_ENTITY_TYPES).map(([type, def]) => "<option value=\"" + type + "\"" + (state.kind === type ? " selected" : "") + ">" + def.label + "</option>").join("") + "</select></label><label>Sök objekt<input id=\"aragornTargetSearch\" type=\"search\" maxlength=\"80\" placeholder=\"Sök på namn…\" oninput=\"aragornSearchTargets(this.value)\"></label><label class=\"aragorn-target-label\">Välj objekt<select id=\"aragornTargetSelect\" aria-label=\"Välj objekt\"><option value=\"\">Hämtar objekt…</option></select></label><button type=\"button\" class=\"btn primary\" id=\"aragornLinkButton\" onclick=\"aragornLink()\">Koppla bild</button></div><p id=\"aragornLinkStatus\" role=\"status\" aria-live=\"polite\"></p></section>";
	}
	function renderLinks() {
		const box = el("aragornLinkedList");
		if (!box) return;
		box.innerHTML = state.links.length ? state.links.map((link) => "<div class=\"aragorn-linked-item\"><span><b>" + escape(link.name) + "</b><small>" + escape(ARAGORN_ENTITY_TYPES[link.entity_type]?.label || link.entity_type) + "</small></span><button type=\"button\" class=\"smallbtn\" onclick=\"aragornUnlink('" + escape(link.id) + "')\" aria-label=\"Koppla bort " + escape(link.name) + "\">Koppla bort</button></div>").join("") : "<p class=\"aragorn-help\">Inga kopplingar ännu.</p>";
	}
	async function loadLinks(row = getSelected(), gen = getGeneration()) {
		if (!active(row, gen)) return;
		const seq = ++state.linkSeq;
		try {
			const response = await request("campaign_material_links?campaign_id=eq." + encode(row.campaign_id) + "&material_id=eq." + encode(row.id) + "&select=id,entity_type,entity_id&order=created_at.asc&limit=250");
			if (seq !== state.linkSeq || !active(row, gen)) return;
			const links = (Array.isArray(response) ? response : []).filter((link) => Object.hasOwn(ARAGORN_ENTITY_TYPES, link.entity_type));
			const names = /* @__PURE__ */ new Map();
			await Promise.all(Object.entries(ARAGORN_ENTITY_TYPES).map(async ([kind, def]) => {
				const ids = [...new Set(links.filter((link) => link.entity_type === kind).map((link) => link.entity_id))];
				if (!ids.length) return;
				const targets = await request(def.table + "?campaign_id=eq." + encode(row.campaign_id) + "&id=in.(" + ids.map(encode).join(",") + ")&select=id,name&limit=250");
				for (const found of Array.isArray(targets) ? targets : []) names.set(kind + ":" + found.id, found.name);
			}));
			if (seq !== state.linkSeq || !active(row, gen)) return;
			state.links = links.map((link) => ({
				...link,
				name: names.get(link.entity_type + ":" + link.entity_id) || "Borttaget objekt"
			}));
			renderLinks();
		} catch (error) {
			if (seq === state.linkSeq && active(row, gen)) {
				const box = el("aragornLinkedList");
				if (box) box.textContent = "Kunde inte läsa kopplingarna.";
				status(error.message, true);
			}
		}
	}
	function renderTargets() {
		const select = el("aragornTargetSelect");
		if (!select) return;
		select.innerHTML = "<option value=\"\">" + (state.targets.length ? "Välj objekt…" : "Inga objekt hittades") + "</option>" + state.targets.map((target) => "<option value=\"" + escape(target.id) + "\">" + escape(target.name) + "</option>").join("");
	}
	async function loadTargets(row = getSelected(), gen = getGeneration()) {
		if (!active(row, gen)) return;
		const seq = ++state.targetSeq, kind = state.kind, def = ARAGORN_ENTITY_TYPES[kind];
		const search = state.search.slice(0, 80).replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
		const extra = search ? "&name=ilike.*" + encode(search) + "*" : "";
		const select = el("aragornTargetSelect");
		if (select) select.innerHTML = "<option value=\"\">Hämtar objekt…</option>";
		try {
			const result = await request(def.table + "?campaign_id=eq." + encode(row.campaign_id) + extra + "&select=id,name&order=name.asc&limit=100");
			if (seq !== state.targetSeq || kind !== state.kind || !active(row, gen)) return;
			state.targets = (Array.isArray(result) ? result : []).filter((target) => target.id && target.name);
			renderTargets();
		} catch (error) {
			if (seq === state.targetSeq && active(row, gen)) {
				state.targets = [];
				renderTargets();
				status("Kunde inte hämta objekt: " + error.message, true);
			}
		}
	}
	function setType(kind) {
		if (!Object.hasOwn(ARAGORN_ENTITY_TYPES, kind)) return;
		state.kind = kind;
		state.search = "";
		state.targets = [];
		const search = el("aragornTargetSearch");
		if (search) search.value = "";
		if (state.timer) clearTimeout(state.timer);
		state.targetSeq++;
		loadTargets();
	}
	function searchTargets(value) {
		state.search = String(value || "").slice(0, 80);
		if (state.timer) clearTimeout(state.timer);
		state.targetSeq++;
		state.timer = setTimeout(() => loadTargets(), 220);
	}
	async function link() {
		const row = getSelected(), gen = getGeneration(), kind = state.kind;
		const entityId = el("aragornTargetSelect")?.value || "";
		if (!active(row, gen) || state.busy) return;
		if (!state.targets.some((target) => target.id === entityId)) {
			status("Välj ett objekt i kampanjen.", true);
			return;
		}
		if (state.links.some((x) => x.entity_type === kind && x.entity_id === entityId)) {
			status("Bilden är redan kopplad till detta objekt.");
			return;
		}
		state.busy = true;
		const button = el("aragornLinkButton");
		if (button) button.disabled = true;
		try {
			await request("campaign_material_links?on_conflict=campaign_id,material_id,entity_type,entity_id", {
				method: "POST",
				headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
				body: JSON.stringify({
					campaign_id: row.campaign_id,
					material_id: row.id,
					entity_type: kind,
					entity_id: entityId
				})
			});
			if (active(row, gen)) {
				await loadLinks(row, gen);
				status("Kopplingen sparades. Originalbilden är oförändrad.");
			}
		} catch (error) {
			if (active(row, gen)) status("Kunde inte koppla bilden: " + error.message, true);
		} finally {
			state.busy = false;
			if (button) button.disabled = false;
		}
	}
	async function unlink(id) {
		const row = getSelected(), gen = getGeneration();
		if (!active(row, gen) || state.busy) return;
		const linked = state.links.find((link) => link.id === id);
		if (!linked || !confirmAction("Koppla bort " + linked.name + "? Bilden finns kvar i biblioteket.")) return;
		state.busy = true;
		try {
			await request("campaign_material_links?id=eq." + encode(linked.id) + "&campaign_id=eq." + encode(row.campaign_id) + "&material_id=eq." + encode(row.id), {
				method: "DELETE",
				headers: { Prefer: "return=minimal" }
			});
			if (active(row, gen)) {
				await loadLinks(row, gen);
				status("Kopplingen borttagen. Bilden är kvar.");
			}
		} catch (error) {
			if (active(row, gen)) status("Kunde inte ta bort kopplingen: " + error.message, true);
		} finally {
			state.busy = false;
		}
	}
	async function sync() {
		const campaign = getCampaign();
		if (!canManage() || !campaign || state.syncBusy || state.busy) return;
		state.syncBusy = true;
		const button = el("aragornSyncButton");
		if (button) button.disabled = true;
		notify("Hämtar äldre kampanjbilder…");
		try {
			const result = await request("rpc/aragorn_sync_legacy_materials", {
				method: "POST",
				headers: { Prefer: "return=representation" },
				body: JSON.stringify({ p_campaign_id: campaign })
			});
			if (campaign !== getCampaign()) return;
			await reload();
			notify("Synkroniserat: " + (Number(result?.added) || 0) + " nya bilder, " + (Number(result?.links_added) || 0) + " nya kopplingar. Inga filer kopierades.");
		} catch (error) {
			if (campaign === getCampaign()) notify("Synkronisering misslyckades: " + error.message, true);
		} finally {
			state.syncBusy = false;
			if (button) button.disabled = false;
		}
	}
	async function loadDetails(row, gen) {
		return Promise.allSettled([loadLinks(row, gen), loadTargets(row, gen)]);
	}
	return {
		state,
		html,
		clear,
		loadDetails,
		loadLinks,
		loadTargets,
		setType,
		searchTargets,
		link,
		unlink,
		sync
	};
}
var LEGOLAS_BUCKETS = new Set([
	"campaign-materials",
	"campaign-actor-images",
	"campaign-location-assets",
	"campaign-maps",
	"combat-scene-maps",
	"combat-icons"
]);
function legolasEscape(value) {
	return String(value ?? "").replace(/[&<>"']/g, (c) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	})[c]);
}
function legolasQuery(campaign, { page = 0, category = "all", search = "" } = {}) {
	if (!/^[a-f0-9-]{36}$/i.test(String(campaign || ""))) throw Error("Ogiltig kampanj.");
	const params = [
		"campaign_id=eq." + encodeURIComponent(campaign),
		"archived_at=is.null",
		"select=id,campaign_id,title,description,category,asset_kind,storage_bucket,storage_path,thumbnail_path,mime_type,created_at",
		"order=created_at.desc",
		"limit=25",
		"offset=" + Math.max(0, Math.floor(Number(page) || 0)) * 24
	];
	if (category !== "all" && [
		"location",
		"npc",
		"monster",
		"item",
		"map",
		"document",
		"other"
	].includes(category)) params.push("category=eq." + category);
	const term = String(search || "").slice(0, 80).replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
	if (term) params.push("or=" + encodeURIComponent("(title.ilike.*" + term + "*,description.ilike.*" + term + "*)"));
	return "campaign_materials?" + params.join("&");
}
function legolasClampScale(scale) {
	return Math.max(1, Math.min(6, Number.isFinite(scale) ? scale : 1));
}
function legolasPanLimit(viewport, fitSize, scale) {
	return Math.max(0, (Math.max(0, Number(fitSize) || 0) * legolasClampScale(scale) - Math.max(0, Number(viewport) || 0)) / 2);
}
function legolasPrivateImageSequence(rows, scope) {
	if (!/^[a-f0-9-]{36}$/i.test(String(scope || ""))) return [];
	return (Array.isArray(rows) ? rows : []).filter((row) => {
		const path = row?.storage_path;
		return row?.campaign_id === scope && row.asset_kind === "image" && LEGOLAS_BUCKETS.has(row.storage_bucket) && typeof path === "string" && path.startsWith(scope + "/") && !path.includes("..") && !path.includes("//");
	});
}
function createLegolas({ doc = () => document, win = () => window, getCampaign, isLoggedIn, isGM, query, read, onError = () => {} }) {
	const state = {
		campaign: "",
		rows: [],
		page: 0,
		hasNext: false,
		category: "all",
		search: "",
		selection: /* @__PURE__ */ new Map(),
		previewRows: [],
		index: 0,
		loadSeq: 0,
		thumbSeq: 0,
		viewerSeq: 0,
		thumbUrls: /* @__PURE__ */ new Map(),
		url: null,
		panelOpen: false,
		viewerOpen: false,
		scale: 1,
		tx: 0,
		ty: 0,
		pointers: /* @__PURE__ */ new Map(),
		pinchDistance: 0,
		pinchScale: 1,
		dragX: 0,
		dragY: 0,
		loading: false,
		searchTimer: null,
		lastFocus: null,
		viewerLastFocus: null,
		mounted: false,
		previousPage: "landing"
	};
	const el = (id) => doc().getElementById(id);
	const safe = legolasEscape;
	const campaign = () => String(getCampaign() || "");
	const authorized = () => Boolean(isLoggedIn() && campaign());
	const pageValid = (seq, scope) => state.panelOpen && seq === state.loadSeq && scope === campaign() && authorized();
	const buckets = LEGOLAS_BUCKETS;
	const categories = {
		all: "Alla kategorier",
		location: "Plats",
		npc: "SLP",
		monster: "Monster",
		item: "Föremål",
		map: "Karta",
		document: "Dokument",
		other: "Övrigt"
	};
	function notice(message, error = false) {
		const node = el("legolasNotice");
		if (node) {
			node.textContent = message;
			node.classList.toggle("is-error", error);
		}
		if (error) onError(message);
	}
	function releaseThumbs() {
		state.thumbSeq++;
		for (const url of state.thumbUrls.values()) win().URL.revokeObjectURL(url);
		state.thumbUrls.clear();
	}
	function releaseViewer() {
		state.viewerSeq++;
		state.pointers.clear();
		state.pinchDistance = 0;
		if (state.url) {
			win().URL.revokeObjectURL(state.url);
			state.url = null;
		}
	}
	function clearSelection() {
		state.selection.clear();
		updateQueue();
	}
	function cleanCampaign() {
		if (state.campaign === campaign()) return;
		if (state.viewerOpen) closeViewer();
		else releaseViewer();
		state.campaign = campaign();
		state.page = 0;
		state.rows = [];
		releaseThumbs();
		state.previewRows = [];
		state.index = 0;
		clearSelection();
	}
	function mount() {
		if (state.mounted || !doc().body) return;
		state.mounted = true;
		const nav = doc().createElement("button");
		nav.id = "materialNavBtn";
		nav.type = "button";
		nav.className = "btn legolas-nav alea-nav-art";
		nav.setAttribute("aria-current", "false");
		nav.title = "Materialpanel";
		nav.setAttribute("aria-label", "Öppna materialpanelen");
		nav.innerHTML = "<img class=\"alea-nav-asset alea-nav-asset--normal\" src=\"./assets/navigation/material-normal.avif\" alt=\"\" aria-hidden=\"true\" width=\"104\" height=\"104\" decoding=\"async\"><img class=\"alea-nav-asset alea-nav-asset--active\" src=\"./assets/navigation/material-active.avif\" alt=\"\" aria-hidden=\"true\" width=\"104\" height=\"104\" decoding=\"async\">";
		nav.addEventListener("click", () => openPanel());
		const target = el("landingCharactersNavBtn") || el("combatNavBtn") || el("mapNavBtn") || doc().querySelector("header .barspacer");
		if (target) target.insertAdjacentElement("beforebegin", nav);
		const panel = doc().createElement("section");
		panel.id = "legolasPanel";
		panel.className = "legolas-panel hidden";
		panel.setAttribute("role", "region");
		panel.setAttribute("aria-labelledby", "legolasTitle");
		panel.innerHTML = "<div class=\"legolas-panel-inner\"><header class=\"legolas-heading\"><div class=\"legolas-heading-copy\"><span class=\"legolas-eyebrow\">ALEA CRUSADERS · KAMPANJARKIV</span><h2 id=\"legolasTitle\">Material & bilder</h2><p id=\"legolasSubhead\">Kampanjens bilder och dokument</p></div><button type=\"button\" class=\"legolas-close\" id=\"legolasClosePanel\" aria-label=\"Stäng materialpanelen\">✕</button></header><div id=\"legolasGmQueue\" class=\"legolas-queue hidden\"><div class=\"legolas-queue-top\"><strong>Utvalda för visning</strong><span id=\"legolasQueueCount\">0 bilder</span></div><p>Förbered bilder i lugn och ro. Endast det material du aktivt visar blir synligt för spelarna.</p><div id=\"legolasQueueItems\" class=\"legolas-queue-items\"></div><div class=\"legolas-queue-actions\"><button type=\"button\" id=\"legolasPreviewQueue\">Förhandsvisa urval</button><button type=\"button\" id=\"legolasClearQueue\">Rensa urval</button></div></div><div class=\"legolas-library-heading\"><div><span class=\"legolas-eyebrow\">BLÄDDRA I ARKIVET</span><h3>Utforska material</h3></div><span id=\"legolasResults\" class=\"legolas-results\">Bilder och dokument</span></div><div class=\"legolas-filters\"><label>Sök<input id=\"legolasSearch\" type=\"search\" maxlength=\"80\" placeholder=\"Bild, plats, person…\" autocomplete=\"off\"></label><label>Kategori<select id=\"legolasCategory\">" + Object.entries(categories).map(([k, v]) => "<option value=\"" + k + "\">" + safe(v) + "</option>").join("") + "</select></label><button type=\"button\" id=\"legolasRefresh\">↻ Uppdatera</button></div><p id=\"legolasNotice\" class=\"legolas-notice\" role=\"status\" aria-live=\"polite\"></p><div id=\"legolasGrid\" class=\"legolas-grid\" aria-label=\"Tillgängliga material\"></div><nav class=\"legolas-pagination\"><button type=\"button\" id=\"legolasPrevious\">← Föregående</button><span id=\"legolasPageNumber\">Sida 1</span><button type=\"button\" id=\"legolasNext\">Nästa →</button></nav></div>";
		const viewer = doc().createElement("section");
		viewer.id = "legolasViewer";
		viewer.className = "legolas-viewer hidden";
		viewer.setAttribute("role", "dialog");
		viewer.setAttribute("aria-modal", "true");
		viewer.setAttribute("aria-labelledby", "legolasViewerTitle");
		viewer.innerHTML = "<header class=\"legolas-viewer-header\"><div class=\"legolas-viewer-heading\"><strong id=\"legolasViewerTitle\">Material</strong><span id=\"legolasViewerCount\"></span></div><div class=\"legolas-viewer-actions\"><button type=\"button\" id=\"legolasZoomOut\" title=\"Zooma ut\" aria-label=\"Zooma ut\">−</button><button type=\"button\" id=\"legolasZoomReset\" title=\"Anpassa till skärm\">1:1</button><button type=\"button\" id=\"legolasZoomIn\" title=\"Zooma in\" aria-label=\"Zooma in\">+</button><button type=\"button\" id=\"legolasFullscreen\" title=\"Helskärm\" aria-label=\"Helskärm\">⛶</button><button type=\"button\" id=\"legolasCloseViewer\" title=\"Stäng bildvisare\" aria-label=\"Stäng bildvisare\">✕</button></div></header><div class=\"legolas-stage\" id=\"legolasStage\" tabindex=\"0\" aria-label=\"Bild. Dra för att panorera, rulla eller nyp för att zooma.\"><div id=\"legolasMedia\" class=\"legolas-media\"><p>Hämtar material…</p></div></div><footer class=\"legolas-viewer-footer\"><button type=\"button\" id=\"legolasViewerPrevious\">← Föregående</button><span id=\"legolasViewerDescription\"></span><button type=\"button\" id=\"legolasViewerNext\">Nästa →</button></footer>";
		(doc().querySelector("main") || doc().body).append(panel);
		doc().body.append(viewer);
		el("legolasClosePanel").addEventListener("click", closePanel);
		el("legolasCloseViewer").addEventListener("click", closeViewer);
		el("legolasPrevious").addEventListener("click", () => turnPage(-1));
		el("legolasNext").addEventListener("click", () => turnPage(1));
		el("legolasRefresh").addEventListener("click", () => loadPage());
		el("legolasCategory").addEventListener("change", (event) => {
			state.category = event.target.value;
			state.page = 0;
			loadPage();
		});
		el("legolasSearch").addEventListener("input", (event) => {
			if (state.searchTimer) clearTimeout(state.searchTimer);
			state.search = event.target.value;
			state.page = 0;
			state.loadSeq++;
			state.searchTimer = setTimeout(() => loadPage(), 230);
		});
		el("legolasGrid").addEventListener("click", (event) => {
			const toggle = event.target.closest("[data-legolas-pick]");
			if (toggle) {
				toggleSelection(toggle.dataset.legolasPick);
				return;
			}
			const item = event.target.closest("[data-legolas-open]");
			if (item) openViewer(item.dataset.legolasOpen);
		});
		el("legolasQueueItems").addEventListener("click", (event) => {
			const button = event.target.closest("[data-legolas-remove]");
			if (button) toggleSelection(button.dataset.legolasRemove);
		});
		el("legolasPreviewQueue").addEventListener("click", () => openQueue());
		el("legolasClearQueue").addEventListener("click", clearSelection);
		el("legolasZoomIn").addEventListener("click", () => zoom(state.scale * 1.25));
		el("legolasZoomOut").addEventListener("click", () => zoom(state.scale / 1.25));
		el("legolasZoomReset").addEventListener("click", () => zoom(1));
		el("legolasFullscreen").addEventListener("click", toggleFullscreen);
		el("legolasViewerPrevious").addEventListener("click", () => stepViewer(-1));
		el("legolasViewerNext").addEventListener("click", () => stepViewer(1));
		el("legolasStage").addEventListener("wheel", wheel, { passive: false });
		el("legolasStage").addEventListener("pointerdown", pointerDown);
		el("legolasStage").addEventListener("pointermove", pointerMove);
		el("legolasStage").addEventListener("pointerup", pointerUp);
		el("legolasStage").addEventListener("pointercancel", pointerUp);
		doc().addEventListener("keydown", keyDown);
		const login = el("loginScreen");
		if (login && typeof MutationObserver !== "undefined") new MutationObserver(() => {
			if (!login.classList.contains("hidden")) reset();
		}).observe(login, {
			attributes: true,
			attributeFilter: ["class"]
		});
		viewer.addEventListener("click", (event) => {
			if (event.target === viewer) closeViewer();
		});
	}
	function syncScroll() {
		doc().body.classList.toggle("legolas-open", state.viewerOpen);
	}
	function updateQueue() {
		const wrapper = el("legolasGmQueue");
		if (!wrapper) return;
		const gm = isGM();
		wrapper.classList.toggle("hidden", !gm);
		const selected = [...state.selection.values()];
		el("legolasQueueCount").textContent = selected.length + " " + (selected.length === 1 ? "bild" : "bilder");
		el("legolasQueueItems").innerHTML = selected.length ? selected.map((row) => "<span class=\"legolas-queue-chip\">" + safe(row.title) + "<button type=\"button\" data-legolas-remove=\"" + safe(row.id) + "\" aria-label=\"Ta bort " + safe(row.title) + " ur urvalet\">×</button></span>").join("") : "<span class=\"legolas-queue-empty\">Välj bilder med knappen + Välj.</span>";
		el("legolasPreviewQueue").disabled = !selected.length;
		el("legolasClearQueue").disabled = !selected.length;
		el("legolasGrid")?.querySelectorAll("[data-legolas-pick]").forEach((button) => {
			const picked = state.selection.has(button.dataset.legolasPick);
			button.textContent = picked ? "✓ Vald" : "+ Välj";
			button.setAttribute("aria-pressed", String(picked));
		});
	}
	function toggleSelection(id) {
		if (!isGM() || !authorized()) return;
		const row = state.rows.find((row) => row.id === id);
		if (state.selection.has(id)) state.selection.delete(id);
		else if (row?.asset_kind === "image" && row.campaign_id === campaign()) state.selection.set(id, row);
		updateQueue();
	}
	function openPanel() {
		mount();
		if (!authorized()) return;
		cleanCampaign();
		const panel = el("legolasPanel");
		const main = doc().querySelector("main");
		const pages = Array.from(main?.querySelectorAll(":scope > section[id]") || []);
		if (state.panelOpen && !panel?.classList.contains("hidden")) {
			win().scrollTo?.({
				top: 0,
				left: 0,
				behavior: "instant"
			});
			loadPage();
			return;
		}
		state.lastFocus = doc().activeElement;
		state.previousPage = pages.find((page) => page.id !== "legolasPanel" && !page.classList.contains("hidden"))?.id || state.previousPage || "landing";
		for (const page of pages) if (page.id !== "legolasPanel") page.classList.add("hidden");
		state.panelOpen = true;
		panel.classList.remove("hidden");
		el("legolasSubhead").textContent = isGM() ? "Samla, förhandsvisa och dela kampanjens berättelser" : "Upptäck de bilder och dokument som SL har delat";
		updateQueue();
		syncScroll();
		win().scrollTo?.({
			top: 0,
			left: 0,
			behavior: "instant"
		});
		el("legolasClosePanel").focus({ preventScroll: true });
		loadPage();
	}
	function closePanel({ restorePage = true, restoreFocus = true } = {}) {
		const wasOpen = state.panelOpen;
		state.panelOpen = false;
		state.loadSeq++;
		if (state.searchTimer) clearTimeout(state.searchTimer);
		state.searchTimer = null;
		releaseThumbs();
		closeViewer({ restoreFocus: false });
		el("legolasPanel")?.classList.add("hidden");
		syncScroll();
		if (wasOpen && restorePage) {
			const main = doc().querySelector("main");
			if (!Array.from(main?.querySelectorAll(":scope > section[id]") || []).some((page) => page.id !== "legolasPanel" && !page.classList.contains("hidden"))) el(state.previousPage)?.classList.remove("hidden");
		}
		if (restoreFocus) state.lastFocus?.focus?.();
	}
	function reset() {
		closePanel();
		state.campaign = "";
		state.rows = [];
		state.page = 0;
		clearSelection();
	}
	function card(row) {
		const symbol = row.asset_kind === "image" ? "▧" : row.asset_kind === "document" ? "▤" : "≡";
		const picked = state.selection.has(row.id);
		return "<article class=\"legolas-card\"><button type=\"button\" class=\"legolas-card-preview\" data-legolas-open=\"" + safe(row.id) + "\" aria-label=\"Förhandsvisa " + safe(row.title) + "\"><span class=\"legolas-card-media\" data-legolas-thumb=\"" + safe(row.id) + "\">" + symbol + "</span><span class=\"legolas-card-kind\">" + (row.asset_kind === "image" ? "BILD" : row.asset_kind === "document" ? "DOKUMENT" : "MATERIAL") + "</span><span class=\"legolas-card-title\">" + safe(row.title) + "</span><small>" + safe(categories[row.category] || "Övrigt") + "</small></button>" + (isGM() && row.asset_kind === "image" ? "<button type=\"button\" class=\"legolas-pick\" data-legolas-pick=\"" + safe(row.id) + "\" aria-pressed=\"" + picked + "\">" + (picked ? "✓ Vald" : "+ Välj") + "</button>" : "") + (isGM() ? "<button type=\"button\" class=\"legolas-sam-share\" data-sam-share=\"" + safe(row.id) + "\">📁 Till spelarmapp</button>" : "") + "</article>";
	}
	function renderPage() {
		const box = el("legolasGrid");
		if (!box) return;
		box.innerHTML = state.rows.length ? state.rows.map(card).join("") : "<div class=\"legolas-empty\">" + (isGM() ? "Inget material i biblioteket. Lägg till bilder under Administration → Bildbibliotek." : "Inget material har delats med dig ännu.") + "</div>";
		el("legolasPageNumber").textContent = "Sida " + (state.page + 1);
		const results = el("legolasResults");
		if (results) results.textContent = state.rows.length + " material på sidan";
		el("legolasPrevious").disabled = state.page <= 0;
		el("legolasNext").disabled = !state.hasNext;
	}
	async function readMedia(row, thumbnail = false) {
		if (!authorized() || row?.campaign_id !== campaign() || !buckets.has(row?.storage_bucket)) throw Error("Materialet hör inte till din kampanj.");
		const path = thumbnail && row.thumbnail_path ? row.thumbnail_path : row.storage_path;
		if (typeof path !== "string" || !path.startsWith(campaign() + "/") || path.includes("..") || path.includes("//")) throw Error("Ogiltig filreferens.");
		return read(row.storage_bucket, path);
	}
	async function loadPage() {
		if (!state.panelOpen || !authorized()) return;
		cleanCampaign();
		const seq = ++state.loadSeq, scope = campaign();
		state.loading = true;
		notice("Hämtar material…");
		try {
			const items = await query(legolasQuery(scope, {
				page: state.page,
				category: state.category,
				search: state.search
			}));
			if (!pageValid(seq, scope)) return;
			releaseThumbs();
			state.rows = (Array.isArray(items) ? items : []).slice(0, 24);
			state.hasNext = Array.isArray(items) && items.length > 24;
			renderPage();
			updateQueue();
			notice(state.rows.length + " material på sidan" + (state.hasNext ? " · fler finns" : "") + ".");
			loadThumbnails(scope);
		} catch (error) {
			if (pageValid(seq, scope)) {
				state.rows = [];
				state.hasNext = false;
				releaseThumbs();
				renderPage();
				notice("Kunde inte hämta material: " + error.message, true);
			}
		} finally {
			if (seq === state.loadSeq) state.loading = false;
		}
	}
	async function loadThumbnails(scope) {
		const seq = state.thumbSeq, images = state.rows.filter((row) => row.asset_kind === "image");
		let next = 0;
		async function worker() {
			while (next < images.length) {
				const row = images[next++];
				try {
					const blob = await readMedia(row, true);
					if (seq !== state.thumbSeq || !state.panelOpen || scope !== campaign()) return;
					const placeholder = el("legolasGrid")?.querySelector("[data-legolas-thumb=\"" + row.id + "\"]");
					if (!placeholder) continue;
					const url = win().URL.createObjectURL(blob);
					state.thumbUrls.set(row.id, url);
					const img = doc().createElement("img");
					img.alt = "";
					img.loading = "lazy";
					img.src = url;
					placeholder.replaceChildren(img);
				} catch (_) {}
			}
		}
		await Promise.all([
			worker(),
			worker(),
			worker()
		]);
	}
	function turnPage(direction) {
		if (!state.panelOpen || state.loading) return;
		const next = state.page + direction;
		if (next < 0 || direction > 0 && !state.hasNext) return;
		state.page = next;
		loadPage();
	}
	function openQueue() {
		if (!isGM() || !authorized() || !state.selection.size) return;
		state.previewRows = [...state.selection.values()].filter((row) => row.campaign_id === campaign() && row.asset_kind === "image");
		state.index = 0;
		showViewer();
	}
	function previewMaterial(row) {
		if (!authorized() || !row || row.campaign_id !== campaign() || !buckets.has(row.storage_bucket)) return;
		cleanCampaign();
		state.previewRows = [row];
		state.index = 0;
		showViewer();
	}
	function previewSequence(rows, id) {
		if (!authorized()) return;
		cleanCampaign();
		const permitted = legolasPrivateImageSequence(rows, campaign());
		const index = permitted.findIndex((row) => row.id === id);
		if (index < 0) return;
		state.previewRows = permitted;
		state.index = index;
		showViewer();
	}
	function openViewer(id) {
		const row = state.rows.find((row) => row.id === id);
		if (!row || row.campaign_id !== campaign()) return;
		state.previewRows = state.rows.slice();
		state.index = state.previewRows.findIndex((r) => r.id === id);
		showViewer();
	}
	function showViewer() {
		if (!state.previewRows.length || !authorized()) return;
		state.viewerLastFocus = doc().activeElement;
		state.viewerOpen = true;
		el("legolasViewer").classList.remove("hidden");
		syncScroll();
		el("legolasCloseViewer").focus();
		renderViewer();
	}
	function stage() {
		return el("legolasStage");
	}
	function applyTransform() {
		const image = el("legolasMedia")?.querySelector("img");
		if (!image) return;
		const bounds = stage()?.getBoundingClientRect?.() || {
			width: 0,
			height: 0
		};
		const naturalW = image.naturalWidth || bounds.width, naturalH = image.naturalHeight || bounds.height;
		const fit = Math.min(bounds.width / naturalW, bounds.height / naturalH) || 1;
		const fitWidth = naturalW * fit, fitHeight = naturalH * fit;
		state.tx = Math.max(-legolasPanLimit(bounds.width, fitWidth, state.scale), Math.min(legolasPanLimit(bounds.width, fitWidth, state.scale), state.tx));
		state.ty = Math.max(-legolasPanLimit(bounds.height, fitHeight, state.scale), Math.min(legolasPanLimit(bounds.height, fitHeight, state.scale), state.ty));
		image.style.transform = "translate(" + state.tx + "px," + state.ty + "px) scale(" + state.scale + ")";
		el("legolasZoomReset").textContent = Math.round(state.scale * 100) + "%";
	}
	function zoom(scale) {
		state.scale = legolasClampScale(scale);
		if (state.scale === 1) {
			state.tx = 0;
			state.ty = 0;
		}
		applyTransform();
	}
	async function renderViewer() {
		if (!state.viewerOpen || !authorized()) return;
		releaseViewer();
		state.scale = 1;
		state.tx = 0;
		state.ty = 0;
		const seq = state.viewerSeq, row = state.previewRows[state.index];
		if (!row || row.campaign_id !== campaign()) {
			closeViewer();
			return;
		}
		el("legolasViewerTitle").textContent = row.title || "Material";
		el("legolasViewerCount").textContent = state.index + 1 + " / " + state.previewRows.length;
		el("legolasViewerDescription").textContent = row.description || "";
		el("legolasViewerPrevious").disabled = state.index === 0;
		el("legolasViewerNext").disabled = state.index >= state.previewRows.length - 1;
		const media = el("legolasMedia");
		media.textContent = "Laddar material…";
		el("legolasZoomReset").textContent = "100%";
		const image = row.asset_kind === "image";
		for (const id of [
			"legolasZoomIn",
			"legolasZoomOut",
			"legolasZoomReset"
		]) el(id).disabled = !image;
		try {
			const blob = await readMedia(row, false);
			if (seq !== state.viewerSeq || !state.viewerOpen || row !== state.previewRows[state.index] || row.campaign_id !== campaign()) return;
			const url = win().URL.createObjectURL(blob);
			state.url = url;
			media.replaceChildren();
			if (image) {
				const img = doc().createElement("img");
				img.src = url;
				img.alt = row.title;
				img.draggable = false;
				img.addEventListener("load", () => {
					if (seq === state.viewerSeq) applyTransform();
				});
				media.append(img);
			} else if (row.asset_kind === "document") {
				const frame = doc().createElement("iframe");
				frame.title = "Förhandsvisning: " + row.title;
				frame.src = url;
				media.append(frame);
				const link = doc().createElement("a");
				link.href = url;
				link.target = "_blank";
				link.rel = "noopener noreferrer";
				link.textContent = "Öppna dokumentet i ny flik";
				media.append(link);
			} else {
				const text = doc().createElement("pre");
				text.textContent = await blob.text();
				media.append(text);
			}
		} catch (error) {
			if (seq === state.viewerSeq && state.viewerOpen) media.textContent = "Kunde inte läsa material: " + error.message;
		}
	}
	function stepViewer(delta) {
		if (!state.viewerOpen) return;
		const index = state.index + delta;
		if (index < 0 || index >= state.previewRows.length) return;
		state.index = index;
		renderViewer();
	}
	function closeViewer({ restoreFocus = true } = {}) {
		if (!state.viewerOpen) {
			releaseViewer();
			return;
		}
		state.viewerOpen = false;
		releaseViewer();
		const viewer = el("legolasViewer");
		viewer?.classList.add("hidden");
		if (doc().fullscreenElement === viewer) doc().exitFullscreen?.().catch?.(() => {});
		syncScroll();
		if (restoreFocus) state.viewerLastFocus?.focus?.();
	}
	function toggleFullscreen() {
		const viewer = el("legolasViewer");
		if (!viewer || !state.viewerOpen) return;
		if (doc().fullscreenElement === viewer) {
			doc().exitFullscreen?.().catch?.(() => {});
			return;
		}
		viewer.requestFullscreen?.().catch?.(() => {});
	}
	function wheel(event) {
		if (!state.viewerOpen || !el("legolasMedia")?.querySelector("img")) return;
		event.preventDefault();
		zoom(state.scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12));
	}
	function pointerDown(event) {
		if (!state.viewerOpen || !el("legolasMedia")?.querySelector("img")) return;
		state.pointers.set(event.pointerId, {
			x: event.clientX,
			y: event.clientY
		});
		state.dragX = event.clientX - state.tx;
		state.dragY = event.clientY - state.ty;
		stage()?.setPointerCapture?.(event.pointerId);
		if (state.pointers.size >= 2) {
			const [a, b] = [...state.pointers.values()];
			state.pinchDistance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
			state.pinchScale = state.scale;
		}
	}
	function pointerMove(event) {
		if (!state.pointers.has(event.pointerId)) return;
		const previous = state.pointers.get(event.pointerId);
		state.pointers.set(event.pointerId, {
			x: event.clientX,
			y: event.clientY
		});
		if (state.pointers.size >= 2) {
			const [a, b] = [...state.pointers.values()];
			if (state.pinchDistance) zoom(state.pinchScale * Math.hypot(a.x - b.x, a.y - b.y) / state.pinchDistance);
		} else if (state.scale > 1) {
			state.tx += event.clientX - previous.x;
			state.ty += event.clientY - previous.y;
			applyTransform();
		}
	}
	function pointerUp(event) {
		state.pointers.delete(event.pointerId);
		if (state.pointers.size < 2) state.pinchDistance = 0;
		stage()?.releasePointerCapture?.(event.pointerId);
	}
	function keyDown(event) {
		if (state.viewerOpen) {
			if (event.key === "Escape") {
				closeViewer();
				event.preventDefault();
			} else if (event.key === "ArrowRight") {
				stepViewer(1);
				event.preventDefault();
			} else if (event.key === "ArrowLeft") {
				stepViewer(-1);
				event.preventDefault();
			} else if (event.key === "+" || event.key === "=") {
				zoom(state.scale * 1.25);
				event.preventDefault();
			} else if (event.key === "-") {
				zoom(state.scale / 1.25);
				event.preventDefault();
			}
		} else if (state.panelOpen && event.key === "Escape") {
			closePanel();
			event.preventDefault();
		}
	}
	function getStagedIds() {
		return isGM() && authorized() ? [...state.selection.keys()] : [];
	}
	return {
		state,
		mount,
		openPanel,
		closePanel,
		reset,
		loadPage,
		openViewer,
		closeViewer,
		openQueue,
		previewMaterial,
		previewSequence,
		toggleSelection,
		getStagedIds,
		zoom,
		stepViewer,
		readMedia
	};
}
//#endregion
//#region features/material/presentation.js?v=0.34.85
function createFrodo({ getCampaign, isAuthenticated, isGM, request, onPresentation = () => {}, onCleared = () => {}, onChange = () => {}, onNotice = () => {} }) {
	const state = {
		campaign: "",
		revision: 0,
		materialId: null,
		row: null,
		loaded: false,
		seenRevision: null,
		seq: 0,
		busy: false,
		lastError: ""
	};
	const campaign = () => String(getCampaign() || "");
	const allowed = () => Boolean(isAuthenticated() && campaign());
	const gm = () => allowed() && isGM();
	const enc = (x) => encodeURIComponent(String(x));
	const valid = (scope) => scope === campaign() && allowed();
	function reset() {
		state.seq++;
		state.campaign = "";
		state.revision = 0;
		state.materialId = null;
		state.row = null;
		state.loaded = false;
		state.seenRevision = null;
		state.busy = false;
		state.lastError = "";
		onChange(state);
	}
	function syncScope() {
		if (state.campaign === campaign()) return;
		reset();
		state.campaign = campaign();
	}
	function notify(message, error = false) {
		state.lastError = error ? message : "";
		onNotice(message, error);
	}
	async function refresh({ autoOpen = false, silent = false } = {}) {
		if (!allowed()) {
			reset();
			return null;
		}
		syncScope();
		const scope = campaign(), seq = ++state.seq;
		try {
			const records = await request("campaign_material_presentations?campaign_id=eq." + enc(scope) + "&select=campaign_id,material_id,revision&limit=1");
			if (seq !== state.seq || !valid(scope)) return null;
			const record = Array.isArray(records) ? records[0] : null;
			const revision = Number(record?.revision || 0);
			const id = record?.material_id || null;
			if (!Number.isSafeInteger(revision) || revision < 0) throw Error("Ogiltig revisionsinformation.");
			const changed = state.seenRevision !== revision || state.materialId !== id;
			let row = null;
			if (id) {
				const materials = await request("campaign_materials?campaign_id=eq." + enc(scope) + "&id=eq." + enc(id) + "&archived_at=is.null&select=id,campaign_id,title,description,category,asset_kind,storage_bucket,storage_path,thumbnail_path,mime_type,created_at,archived_at&limit=1");
				if (seq !== state.seq || !valid(scope)) return null;
				row = (Array.isArray(materials) ? materials : []).find((x) => x.id === id && x.campaign_id === scope && !x.archived_at) || null;
			}
			if (seq !== state.seq || !valid(scope)) return null;
			const hadMaterial = Boolean(state.materialId);
			state.revision = revision;
			state.materialId = row?.id || null;
			state.row = row;
			state.loaded = true;
			state.seenRevision = revision;
			onChange(state);
			if (!isGM() && autoOpen && changed) {
				if (row) onPresentation(row);
				else if (hadMaterial) onCleared();
			}
			return state;
		} catch (error) {
			if (seq === state.seq && valid(scope)) {
				if (!silent) notify("Kunde inte läsa aktuell visning: " + error.message, true);
			}
			return null;
		}
	}
	async function command(row) {
		if (!gm() || state.busy) return null;
		syncScope();
		const scope = campaign();
		if (row && (row.campaign_id !== scope || row.archived_at || !row.id)) {
			notify("Bilden tillhör inte din aktuella kampanj eller är arkiverad.", true);
			return null;
		}
		if (!state.loaded) {
			if (!await refresh() || !valid(scope)) return null;
		}
		const seq = ++state.seq;
		state.busy = true;
		onChange(state);
		try {
			const result = await request("rpc/frodo_set_presentation", {
				method: "POST",
				headers: { Prefer: "return=representation" },
				body: JSON.stringify({
					p_campaign_id: scope,
					p_material_id: row?.id || null,
					p_expected_revision: state.revision
				})
			});
			if (!valid(scope) || seq !== state.seq) return null;
			const revision = Number(result?.revision);
			if (!Number.isSafeInteger(revision) || revision <= state.revision) throw Error("Servern lämnade inget giltigt versionsnummer.");
			state.revision = revision;
			state.materialId = row?.id || null;
			state.row = row || null;
			state.seenRevision = revision;
			state.loaded = true;
			notify(row ? "Visas för deltagarna: " + row.title : "Visningen avslutad.");
			return result;
		} catch (error) {
			if (seq === state.seq && valid(scope)) {
				notify("Kunde inte ändra visning: " + error.message + ". Uppdatera status och försök igen.", true);
				state.loaded = false;
			}
			return null;
		} finally {
			state.busy = false;
			onChange(state);
		}
	}
	async function show(row) {
		return command(row);
	}
	async function stop() {
		return command(null);
	}
	function canShow(row) {
		return gm() && !state.busy && row?.campaign_id === campaign() && row?.id && !row.archived_at;
	}
	return {
		state,
		reset,
		refresh,
		show,
		stop,
		canShow
	};
}
//#endregion
//#region features/material/live-preview.js?v=0.35.21
function createLivePreview({ read, makeUrl, revokeUrl, onChange = () => {} }) {
	let key = "", url = "", phase = "empty", title = "", generation = 0;
	const state = () => ({
		key,
		url,
		phase,
		title
	});
	const emit = () => onChange(state());
	function release() {
		generation++;
		if (url) {
			const previous = url;
			url = "";
			revokeUrl(previous);
		}
	}
	function clear() {
		release();
		key = "";
		phase = "empty";
		title = "";
		emit();
	}
	function set(row, campaign) {
		const valid = Boolean(row?.id && row.campaign_id === campaign && row.asset_kind === "image" && typeof row.storage_path === "string" && row.storage_path.startsWith(campaign + "/"));
		const next = valid ? [
			campaign,
			row.id,
			row.storage_bucket,
			row.storage_path
		].join("|") : "";
		if (next === key) return;
		release();
		key = next;
		title = valid ? String(row.title || "Bild") : "";
		phase = valid ? "loading" : "empty";
		emit();
		if (!valid) return;
		const token = generation;
		(async () => {
			try {
				const blob = await read(row, false);
				if (token !== generation || next !== key) return;
				url = makeUrl(blob);
				phase = "ready";
				emit();
			} catch (_) {
				if (token !== generation || next !== key) return;
				phase = "error";
				emit();
			}
		})();
	}
	return {
		set,
		clear,
		getState: state
	};
}
//#endregion
//#region features/material/arcane-gallery-aspect.js?v=0.35.239&morph=7&side=2&lift=46&portrait=2
function arcaneMediaDimensions(element) {
	const w = Number(element?.videoWidth || element?.naturalWidth || 0);
	const h = Number(element?.videoHeight || element?.naturalHeight || 0);
	return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? {
		width: w,
		height: h
	} : null;
}
function arcaneFrameHeight(frameWidth, mediaWidth, mediaHeight, viewportHeight = 0) {
	const width = Number(frameWidth), w = Number(mediaWidth), h = Number(mediaHeight);
	if (![
		width,
		w,
		h
	].every((x) => Number.isFinite(x) && x > 0)) return null;
	const ratio = Math.max(.35, Math.min(4, w / h));
	const raw = (width * .748 / ratio + width * .1786) / .80495;
	const min = width * .72;
	const visibleHeight = Math.max(0, Number(viewportHeight) || 0);
	const max = Math.max(width * 1.9, visibleHeight * 1.22);
	return Math.round(Math.max(min, Math.min(raw, max)));
}
/** HERMES kit geometry: image opening 78% wide, fixed rigid top and bottom. */
function arcaneKitFrameHeight(frameWidth, mediaWidth, mediaHeight, viewportHeight = 0) {
	const width = Number(frameWidth), w = Number(mediaWidth), h = Number(mediaHeight);
	if (![
		width,
		w,
		h
	].every((x) => Number.isFinite(x) && x > 0)) return null;
	const ratio = Math.max(.35, Math.min(4, w / h));
	const desired = width * .78 / ratio + width * .17;
	const limit = Math.max(width * 2.2, Math.max(0, Number(viewportHeight) || 0) * 1.22);
	return Math.round(Math.max(width * .65, Math.min(desired, limit)));
}
/** Forget the last campaign's geometry before reusing a private viewer. */
function resetArcaneFrame(root) {
	const machine = root?.querySelector?.(".arcane-gallery-machine");
	machine?.style?.removeProperty?.("--arcane-frame-height");
	machine?.style?.removeProperty?.("--arcane-gear-angle");
	machine?.style?.removeProperty?.("--arcane-extension");
	root?.classList?.remove?.("arcane-gallery-fluid");
}
/** Position of the rigid-art actuator between retracted and extended states. */
function arcaneExtensionProgress(frameHeight, frameWidth) {
	const h = Number(frameHeight), w = Number(frameWidth);
	if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 0 || w <= 0) return 0;
	return Math.max(0, Math.min(1, (h / w - .72) / 1.23));
}
/** Rotation is derived from extension, never a timer: gears and frame stop together. */
function arcaneGearRotation(frameHeight, frameWidth) {
	return Math.round(arcaneExtensionProgress(frameHeight, frameWidth) * 540);
}
function sizeArcaneFrame(root, media, viewportHeight = 0) {
	const dimensions = arcaneMediaDimensions(media);
	const machine = root?.querySelector?.(".arcane-gallery-machine");
	const width = Number(machine?.getBoundingClientRect?.().width || machine?.clientWidth || 0);
	const fit = root?.classList?.contains?.("arcane-gallery-kit") ? arcaneKitFrameHeight : arcaneFrameHeight;
	let target = dimensions && fit(width, dimensions.width, dimensions.height, viewportHeight);
	if (target && root?.id === "arcaneGallery" && root?.classList?.contains("arcane-gallery-kit") && typeof window !== "undefined" && window.innerWidth >= 901 && viewportHeight > 0) {
		const desktopOverlap = 46;
		const reservedTop = 58;
		const reservedBottom = 28;
		const measuredTop = Number(machine?.getBoundingClientRect?.().top);
		const measuredAvailable = Number.isFinite(measuredTop) && measuredTop >= 0 ? viewportHeight - measuredTop - 12 : viewportHeight - reservedTop - reservedBottom + desktopOverlap;
		const rigidMinimum = width * .65;
		target = Math.round(Math.max(rigidMinimum, Math.min(target, Math.max(0, measuredAvailable))));
	}
	if (!target || !machine?.style?.setProperty) return null;
	machine.style.setProperty("--arcane-frame-height", target + "px");
	machine.style.setProperty("--arcane-gear-angle", arcaneGearRotation(target, width) + "deg");
	machine.style.setProperty("--arcane-extension", arcaneExtensionProgress(target, width).toFixed(3));
	root.classList.add("arcane-gallery-fluid");
	return target;
}
//#endregion
//#region features/material/arcane-morph-markup.js?telescope=03
function arcaneMorphMarkup() {
	return "<div class=\"arcane-gallery-morph\" aria-hidden=\"true\"><div class=\"arcane-gallery-gear arcane-gallery-gear--left\"><span class=\"arcane-gallery-gear-rotor\"></span><span class=\"arcane-gallery-gear-core\"></span></div><div class=\"arcane-gallery-gear arcane-gallery-gear--right\"><span class=\"arcane-gallery-gear-rotor\"></span><span class=\"arcane-gallery-gear-core\"></span></div><div class=\"arcane-gallery-piston arcane-gallery-piston--left\"><span class=\"arcane-gallery-piston-guide\"></span><span class=\"arcane-gallery-piston-rod\"></span><span class=\"arcane-gallery-piston-sleeve\"></span><span class=\"arcane-gallery-piston-collar arcane-gallery-piston-collar--top\"></span><span class=\"arcane-gallery-piston-collar arcane-gallery-piston-collar--bottom\"></span></div><div class=\"arcane-gallery-piston arcane-gallery-piston--right\"><span class=\"arcane-gallery-piston-guide\"></span><span class=\"arcane-gallery-piston-rod\"></span><span class=\"arcane-gallery-piston-sleeve\"></span><span class=\"arcane-gallery-piston-collar arcane-gallery-piston-collar--top\"></span><span class=\"arcane-gallery-piston-collar arcane-gallery-piston-collar--bottom\"></span></div><div class=\"arcane-kit-art\" aria-hidden=\"true\"><div class=\"arcane-kit-piston arcane-kit-piston--left\"><span class=\"arcane-kit-rod\"></span><img class=\"arcane-kit-actuator arcane-kit-actuator--closed\" src=\"./features/material/arcane-morphing-assets/v01/piston_closed_a.webp\" alt=\"\"><img class=\"arcane-kit-actuator arcane-kit-actuator--extended\" src=\"./features/material/arcane-morphing-assets/v01/piston_extended_a.webp\" alt=\"\"><img class=\"arcane-kit-socket arcane-kit-socket--top\" src=\"./features/material/arcane-morphing-assets/v01/blue_gem_left.webp\" alt=\"\"><img class=\"arcane-kit-socket arcane-kit-socket--bottom\" src=\"./features/material/arcane-morphing-assets/v01/blue_gem_left.webp\" alt=\"\"></div><div class=\"arcane-kit-piston arcane-kit-piston--right\"><span class=\"arcane-kit-rod\"></span><img class=\"arcane-kit-actuator arcane-kit-actuator--closed\" src=\"./features/material/arcane-morphing-assets/v01/piston_closed_b.webp\" alt=\"\"><img class=\"arcane-kit-actuator arcane-kit-actuator--extended\" src=\"./features/material/arcane-morphing-assets/v01/piston_extended_b.webp\" alt=\"\"><img class=\"arcane-kit-socket arcane-kit-socket--top\" src=\"./features/material/arcane-morphing-assets/v01/blue_gem_right.webp\" alt=\"\"><img class=\"arcane-kit-socket arcane-kit-socket--bottom\" src=\"./features/material/arcane-morphing-assets/v01/blue_gem_right.webp\" alt=\"\"></div><div class=\"arcane-kit-side arcane-kit-side--left\"><img src=\"./features/material/arcane-morphing-assets/v01/side_left_top.webp\" alt=\"\"><span class=\"arcane-kit-side-repeat\"><img class=\"arcane-kit-side-upper\" src=\"./features/material/arcane-morphing-assets/v01/side_left_outer.webp\" alt=\"\"><img class=\"arcane-kit-side-sleeve\" src=\"./features/material/arcane-morphing-assets/v01/side_left_inner.webp\" alt=\"\"></span><img src=\"./features/material/arcane-morphing-assets/v01/side_left_bottom.webp\" alt=\"\"></div><div class=\"arcane-kit-side arcane-kit-side--right\"><img src=\"./features/material/arcane-morphing-assets/v01/side_right_top.webp\" alt=\"\"><span class=\"arcane-kit-side-repeat\"><img class=\"arcane-kit-side-upper\" src=\"./features/material/arcane-morphing-assets/v01/side_right_outer.webp\" alt=\"\"><img class=\"arcane-kit-side-sleeve\" src=\"./features/material/arcane-morphing-assets/v01/side_right_inner.webp\" alt=\"\"></span><img src=\"./features/material/arcane-morphing-assets/v01/side_right_bottom.webp\" alt=\"\"></div><img class=\"arcane-kit-top\" src=\"./features/material/arcane-morphing-assets/v01/upper_frame.webp\" alt=\"\"><img class=\"arcane-kit-bottom\" src=\"./features/material/arcane-morphing-assets/v01/lower_frame.webp\" alt=\"\"><img class=\"arcane-kit-wheel arcane-kit-wheel--left\" src=\"./features/material/arcane-morphing-assets/v01/gear_west.webp\" alt=\"\"><img class=\"arcane-kit-wheel arcane-kit-wheel--right\" src=\"./features/material/arcane-morphing-assets/v01/gear_east.webp\" alt=\"\"></div></div>";
}
//#endregion
//#region features/material/goose-arcane-mechanics.js?v=10
function gooseDoorMechanicsMarkup(side) {
	if (side !== "left" && side !== "right") throw Error("INVALID_GOOSE_SIDE");
	return "<canvas class=\"goose-player-blue-ink goose-player-blue-ink--" + side + "\" aria-hidden=\"true\"></canvas><span class=\"goose-player-piston-source goose-player-piston-source--north\" aria-hidden=\"true\"><img alt=\"\"></span><span class=\"goose-player-piston-source goose-player-piston-source--south\" aria-hidden=\"true\"><img alt=\"\"></span>";
}
function gooseOriginalBlueInk(source, canvas) {
	if (!source || !canvas?.getContext || !source.naturalWidth || !source.naturalHeight) return false;
	const width = source.naturalWidth, height = source.naturalHeight;
	const scratch = source.ownerDocument?.createElement?.("canvas");
	if (!scratch?.getContext) return false;
	scratch.width = width;
	scratch.height = height;
	try {
		const ctx = scratch.getContext("2d", { willReadFrequently: true });
		if (!ctx) return false;
		ctx.drawImage(source, 0, 0, width, height);
		const image = ctx.getImageData(0, 0, width, height);
		const bytes = image.data;
		for (let k = 0; k < bytes.length; k += 4) {
			const r = bytes[k], g = bytes[k + 1], b = bytes[k + 2], a = bytes[k + 3];
			const blue = Math.max(0, Math.min(255, (b - r - 6) * 3, (b - g - 3) * 5));
			bytes[k] = 72;
			bytes[k + 1] = 192;
			bytes[k + 2] = 255;
			bytes[k + 3] = a > 40 && b > 52 ? Math.round(blue * a / 255) : 0;
		}
		canvas.width = width;
		canvas.height = height;
		canvas.getContext("2d")?.putImageData(image, 0, 0);
		return true;
	} catch {
		return false;
	}
}
//#endregion
//#region features/material/goose-player-shutter.js?v=10
var timings = Object.freeze({
	quarter: 525,
	secondQuarter: 1125,
	detent: 105,
	secondDetent: 260,
	charge: 980,
	release: 620,
	doors: 1780
});
function gooseRatchetDuration(from, to) {
	return Math.min(from, to) === 90 && Math.max(from, to) === 180 ? timings.secondQuarter : timings.quarter;
}
function gooseDetentDuration(angle) {
	return angle === 180 ? timings.secondDetent : timings.detent;
}
var LOCK_ORDER = Object.freeze([
	"north",
	"east",
	"south",
	"west"
]);
function gooseAssetManifestValid(assets) {
	return Boolean(assets && [
		"left",
		"right",
		"seal"
	].every((k) => typeof assets[k] === "string" && (assets[k].startsWith("./features/material/") || assets[k].startsWith("/features/material/")) && !assets[k].includes("..") && /\.webp(?:\?[^#]*)?$/.test(assets[k])));
}
function gooseQuarterKeyframes(start, end) {
	const delta = end - start;
	const heavy = Math.min(start, end) === 90 && Math.max(start, end) === 180;
	const offsets = heavy ? [
		0,
		.2,
		.42,
		.82,
		.94,
		1
	] : [
		0,
		.17,
		.28,
		.81,
		.92,
		1
	];
	return (heavy ? [
		0,
		.05,
		.09,
		.84,
		.96,
		1
	] : [
		0,
		.07,
		.09,
		.85,
		.96,
		1
	]).map((fraction, i) => ({
		transform: "rotate(" + (start + delta * fraction) + "deg)",
		offset: offsets[i]
	}));
}
function createGoosePlayerShutter({ host, assets, doc = () => document, win = () => window, isPlayer = () => false }) {
	if (!host || !gooseAssetManifestValid(assets)) throw Error("GOOSE_ASSETS_NOT_READY");
	const scene = doc().createElement("div");
	scene.className = "goose-player-shutter";
	scene.setAttribute("aria-hidden", "true");
	scene.innerHTML = "<div class=\"goose-player-door goose-player-door--left\"><img alt=\"\">" + gooseDoorMechanicsMarkup("left") + "<span class=\"goose-player-seal-half goose-player-seal-half--left\"></span><span class=\"goose-player-sapphire goose-player-sapphire--north\" aria-hidden=\"true\"></span><span class=\"goose-player-sapphire goose-player-sapphire--west\" aria-hidden=\"true\"></span><span class=\"goose-player-sapphire goose-player-sapphire--south\" aria-hidden=\"true\"></span></div><div class=\"goose-player-door goose-player-door--right\"><img alt=\"\">" + gooseDoorMechanicsMarkup("right") + "<span class=\"goose-player-seal-half goose-player-seal-half--right\"></span><span class=\"goose-player-sapphire goose-player-sapphire--north\" aria-hidden=\"true\"></span><span class=\"goose-player-sapphire goose-player-sapphire--east\" aria-hidden=\"true\"></span><span class=\"goose-player-sapphire goose-player-sapphire--south\" aria-hidden=\"true\"></span></div><div class=\"goose-player-seal\"><img alt=\"\"></div>";
	const left = scene.querySelector(".goose-player-door--left");
	const right = scene.querySelector(".goose-player-door--right");
	const seal = scene.querySelector(".goose-player-seal");
	const leftHalf = scene.querySelector(".goose-player-seal-half--left");
	const rightHalf = scene.querySelector(".goose-player-seal-half--right");
	const sapphires = LOCK_ORDER.map((name) => [...scene.querySelectorAll(".goose-player-sapphire--" + name)]);
	left.querySelector("img").src = assets.left;
	right.querySelector("img").src = assets.right;
	seal.querySelector("img").src = assets.seal;
	for (const [door, side] of [[left, "left"], [right, "right"]]) {
		const source = door.querySelector("img"), canvas = door.querySelector(".goose-player-blue-ink");
		const illuminate = () => {
			if (canvas) gooseOriginalBlueInk(source, canvas);
		};
		if (source.complete && source.naturalWidth) illuminate();
		else source.addEventListener?.("load", illuminate, { once: true });
		door.querySelectorAll?.(".goose-player-piston-source img").forEach((piece) => {
			piece.src = assets[side];
		});
	}
	for (const half of [leftHalf, rightHalf]) if (half) half.style.backgroundImage = "url(\"" + assets.seal + "\")";
	let phase = "closed", epoch = 0, active = /* @__PURE__ */ new Set(), disposed = false;
	const reduced = () => win().matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
	function cancel() {
		epoch++;
		for (const animation of active) animation.cancel();
		active.clear();
	}
	function setLights(count, pulseIndex = -1) {
		scene.dataset.unlockedLocks = String(count);
		sapphires.forEach((parts, index) => parts.forEach((stone) => {
			stone.classList.toggle("is-lit", index < count);
			stone.classList.toggle("is-pulsing", index === pulseIndex);
		}));
	}
	function paintClosed() {
		left.style.transform = "translateX(0%)";
		right.style.transform = "translateX(0%)";
		seal.style.transform = "rotate(0deg)";
		seal.style.opacity = "1";
		setLights(0);
		scene.classList.remove("goose-player-shutter--charged");
		for (const side of ["left", "right"]) {
			scene.classList.remove("goose-player-shutter--energizing-" + side);
			scene.classList.remove("goose-player-shutter--unlatched-" + side);
		}
		scene.classList.remove("goose-player-shutter--open");
		scene.classList.remove("goose-player-shutter--split");
	}
	function paintOpen() {
		left.style.transform = "translateX(-110%)";
		right.style.transform = "translateX(110%)";
		seal.style.transform = "rotate(360deg)";
		seal.style.opacity = "0";
		setLights(4);
		scene.classList.remove("goose-player-shutter--charged");
		for (const side of ["left", "right"]) {
			scene.classList.add("goose-player-shutter--energizing-" + side);
			scene.classList.add("goose-player-shutter--unlatched-" + side);
		}
		scene.classList.add("goose-player-shutter--split");
		scene.classList.add("goose-player-shutter--open");
	}
	async function shift(el, from, to, duration, token, frames = null) {
		if (token !== epoch || disposed) return false;
		if (reduced() || !el.animate || duration === 0) {
			Object.assign(el.style, to);
			return true;
		}
		const animation = el.animate(frames || [from, to], {
			duration,
			fill: "forwards",
			easing: frames ? "linear" : "cubic-bezier(.45,.03,.16,1)"
		});
		active.add(animation);
		try {
			await animation.finished;
		} catch {
			return false;
		} finally {
			active.delete(animation);
		}
		if (token !== epoch || disposed) {
			animation.cancel();
			return false;
		}
		Object.assign(el.style, to);
		animation.cancel();
		return true;
	}
	async function ratchet(from, to, token) {
		return shift(seal, { transform: "rotate(" + from + "deg)" }, { transform: "rotate(" + to + "deg)" }, gooseRatchetDuration(from, to), token, gooseQuarterKeyframes(from, to));
	}
	async function detent(angle, token) {
		const still = { transform: "rotate(" + angle + "deg)" };
		return shift(seal, still, still, gooseDetentDuration(angle), token);
	}
	function mount() {
		if (disposed) throw Error("GOOSE_DISPOSED");
		if (!isPlayer()) return false;
		if (!host.contains(scene)) host.append(scene);
		reset();
		return true;
	}
	function reset() {
		cancel();
		phase = "closed";
		paintClosed();
	}
	async function open() {
		if (disposed || !isPlayer() || phase !== "closed") return false;
		cancel();
		const token = epoch;
		phase = "opening";
		for (let index = 0; index < 4; index++) {
			const angle = index * 90;
			if (!await ratchet(angle, angle + 90, token)) return false;
			if (token !== epoch || disposed) return false;
			setLights(index + 1, index);
			if (index === 0 || index === 2) {
				const side = index === 0 ? "left" : "right";
				scene.classList.add("goose-player-shutter--energizing-" + side);
				const stopped = { transform: "rotate(" + (angle + 90) + "deg)" };
				if (!await shift(seal, stopped, stopped, timings.charge, token)) return false;
				scene.classList.add("goose-player-shutter--unlatched-" + side);
				if (!await shift(seal, stopped, stopped, timings.release, token)) return false;
			}
			if (index < 3 && !await detent(angle + 90, token)) return false;
		}
		scene.classList.add("goose-player-shutter--charged");
		setLights(4);
		scene.classList.remove("goose-player-shutter--charged");
		seal.style.opacity = "0";
		scene.classList.add("goose-player-shutter--split");
		const worked = await Promise.all([shift(left, { transform: "translateX(0%)" }, { transform: "translateX(-110%)" }, timings.doors, token), shift(right, { transform: "translateX(0%)" }, { transform: "translateX(110%)" }, timings.doors, token)]);
		if (token !== epoch || !worked.every(Boolean)) return false;
		phase = "open";
		paintOpen();
		return true;
	}
	async function close({ prepareFourByThree = () => {} } = {}) {
		if (disposed || !isPlayer() || phase !== "open") return false;
		cancel();
		const token = epoch;
		phase = "closing";
		scene.classList.remove("goose-player-shutter--open");
		await prepareFourByThree();
		if (token !== epoch || disposed) return false;
		const worked = await Promise.all([shift(left, { transform: "translateX(-110%)" }, { transform: "translateX(0%)" }, timings.doors, token), shift(right, { transform: "translateX(110%)" }, { transform: "translateX(0%)" }, timings.doors, token)]);
		if (token !== epoch || !worked.every(Boolean)) return false;
		scene.classList.remove("goose-player-shutter--split");
		seal.style.opacity = "1";
		seal.style.transform = "rotate(360deg)";
		for (let index = 3; index >= 0; index--) {
			if (!await ratchet((index + 1) * 90, index * 90, token)) return false;
			if (token !== epoch || disposed) return false;
			setLights(index);
			if (index === 2 || index === 0) {
				const side = index === 2 ? "right" : "left";
				scene.classList.remove("goose-player-shutter--unlatched-" + side);
				const stopped = { transform: "rotate(" + index * 90 + "deg)" };
				if (!await shift(seal, stopped, stopped, timings.release, token)) return false;
				scene.classList.remove("goose-player-shutter--energizing-" + side);
			}
			if (index > 0 && !await detent(index * 90, token)) return false;
		}
		phase = "closed";
		paintClosed();
		return true;
	}
	function destroy() {
		cancel();
		disposed = true;
		scene.remove();
	}
	return {
		scene,
		mount,
		open,
		close,
		reset,
		destroy,
		get phase() {
			return phase;
		}
	};
}
//#endregion
//#region features/material/arcane-gallery.js?v=0.35.239&morph=7&goose=10&carousel=03&seam=01&telescope=03&bronze=01&hatch=02&thumb=01&lift=46&wheel=1
var gooseAssets = Object.freeze({
	left: "./features/material/goose04/left.webp",
	right: "./features/material/goose04/right.webp",
	seal: "./features/material/goose04/seal.webp"
});
var encode = encodeURIComponent;
var safe = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	"\"": "&quot;",
	"'": "&#39;"
})[c]);
function arcaneGalleryImageIds(events) {
	return [...new Set((Array.isArray(events) ? events : []).map((x) => x?.material_id).filter((x) => typeof x === "string" && /^[a-f0-9-]{36}$/i.test(x)))].reverse();
}
function arcaneGalleryChooseSelection(rows, selected, live, previousLive) {
	const ids = new Set(rows.map((row) => row.id));
	if (live && live !== previousLive && ids.has(live)) return live;
	if (selected && ids.has(selected)) return selected;
	if (live && ids.has(live)) return live;
	return rows.at(-1)?.id || "";
}
function createArcaneGallery({ legolas, request, getCampaign, isLoggedIn, isGM, doc = () => document, win = () => window }) {
	const root = doc().createElement("section");
	root.id = "arcaneGallery";
	root.className = "arcane-gallery arcane-gallery-kit hidden";
	root.innerHTML = "<header class=\"arcane-gallery-heading\"><strong>ARCANE GALLERY</strong><span id=\"arcaneGalleryCount\"></span></header><div class=\"arcane-gallery-machine\"><div id=\"arcaneGalleryPicture\" class=\"arcane-gallery-picture\" tabindex=\"0\" role=\"button\" aria-label=\"Öppna bild i stor vy\"><img id=\"arcaneGalleryImage\" class=\"hidden\" alt=\"\"><span id=\"arcaneGalleryEmpty\">Väntar på bilder från spelledaren…</span></div><img class=\"arcane-gallery-overlay\" src=\"./features/material/arcane-gallery-overlay.webp?v=0.35.239\" alt=\"\" aria-hidden=\"true\">" + arcaneMorphMarkup() + "</div><div class=\"arcane-gallery-carousel\" data-hatch=\"half\" aria-label=\"Bildkarusell\"><div id=\"arcaneGalleryStrip\" class=\"arcane-gallery-strip arcane-gallery-carousel-track\" aria-label=\"Bläddra bland delade bilder\"></div><div class=\"arcane-gallery-carousel-shutter-window\" aria-hidden=\"true\"><img class=\"arcane-gallery-carousel-shutter\" src=\"./features/material/arcane-carousel-shutter-v02.webp\" alt=\"\" draggable=\"false\"></div><img class=\"arcane-gallery-carousel-frame\" src=\"./features/material/arcane-carousel-bronze-match.webp\" alt=\"\" aria-hidden=\"true\" draggable=\"false\"></div><div id=\"arcaneGalleryHatchTest\" class=\"arcane-gallery-hatch-test hidden\" role=\"group\" aria-label=\"Testa karusellucka\"><span>LUCKA · TEST</span><button type=\"button\" data-hatch-test=\"open\">Öppna</button><button type=\"button\" data-hatch-test=\"half\">Halv</button><button type=\"button\" data-hatch-test=\"closed\">Stäng</button></div><nav class=\"arcane-gallery-controls\" aria-label=\"Navigera mellan delade bilder\"><button type=\"button\" id=\"arcaneGalleryPrev\" class=\"arcane-gallery-prev\" aria-label=\"Föregående bild\">‹</button><p id=\"arcaneGalleryStatus\" class=\"arcane-gallery-status\" role=\"status\" aria-live=\"polite\"></p><button type=\"button\" id=\"arcaneGalleryNext\" class=\"arcane-gallery-next\" aria-label=\"Nästa bild\">›</button></nav>";
	const $ = (id) => doc().getElementById(id), state = {
		campaign: "",
		role: "",
		revision: -1,
		live: "",
		displayedLive: "",
		rows: [],
		selected: "",
		seq: 0,
		media: 0,
		original: "",
		thumbs: /* @__PURE__ */ new Map(),
		loadingThumbs: /* @__PURE__ */ new Set(),
		thumbGeneration: 0,
		observer: null
	};
	let pictureScale = 1;
	function resetPictureZoom() {
		pictureScale = 1;
		const img = root.querySelector("#arcaneGalleryImage");
		if (img) {
			img.style.transform = "";
			img.style.transformOrigin = "";
		}
	}
	const scope = () => String(getCampaign() || "");
	const allowed = () => isLoggedIn() && /^[a-f0-9-]{36}$/i.test(scope());
	let shutter = null, shutterMounted = false, shutterOpening = null, mounted = false;
	function disposeShutter() {
		shutter?.destroy();
		shutter = null;
		shutterMounted = false;
		shutterOpening = null;
	}
	function homeRatio() {
		return sizeArcaneFrame(root, {
			naturalWidth: 4,
			naturalHeight: 3
		}, win().innerHeight);
	}
	function ensureShutter() {
		if (!mounted || !allowed()) return null;
		if (!shutter) {
			const host = root.querySelector("#arcaneGalleryPicture");
			if (!host) return null;
			shutter = createGoosePlayerShutter({
				host,
				assets: gooseAssets,
				doc,
				win,
				isPlayer: allowed
			});
		}
		if (!shutterMounted) shutterMounted = shutter.mount();
		if (!shutterMounted) return null;
		if (shutter.phase === "closed") homeRatio();
		return shutter;
	}
	async function revealLoaded(img, seq, c, id) {
		if (seq !== state.media || c !== scope() || state.selected !== id || !allowed()) return;
		img.classList.remove("hidden");
		const gate = shutterMounted ? shutter : null;
		if (gate && gate.phase !== "open") {
			if (!shutterOpening) {
				const pending = gate.open();
				shutterOpening = pending;
				pending.finally(() => {
					if (shutterOpening === pending) shutterOpening = null;
				});
			}
			if (!await shutterOpening) return;
		}
		if (seq !== state.media || c !== scope() || state.selected !== id || !allowed()) return;
		sizeArcaneFrame(root, img, win().innerHeight);
		state.visible = id;
		$("arcaneGalleryEmpty")?.classList.add("hidden");
	}
	function releaseMain() {
		resetPictureZoom();
		state.media++;
		state.visible = "";
		if (state.original) win().URL.revokeObjectURL(state.original);
		state.original = "";
		const img = $("arcaneGalleryImage");
		if (img) {
			img.onload = null;
			img.onerror = null;
			img.removeAttribute("src");
			img.classList.add("hidden");
		}
	}
	function release() {
		releaseMain();
		state.thumbGeneration++;
		state.loadingThumbs.clear();
		for (const u of state.thumbs.values()) win().URL.revokeObjectURL(u);
		state.thumbs.clear();
		state.observer?.disconnect();
		state.observer = null;
	}
	function clear() {
		state.seq++;
		disposeShutter();
		release();
		state.campaign = "";
		state.role = "";
		state.revision = -1;
		state.live = "";
		state.displayedLive = "";
		state.rows = [];
		state.selected = "";
		resetArcaneFrame(root);
		root.classList.add("hidden");
		root.querySelector(".arcane-gallery-carousel")?.setAttribute("data-hatch", "half");
		const strip = $("arcaneGalleryStrip");
		if (strip) {
			strip.replaceChildren();
			strip.dataset.ids = "";
		}
	}
	const valid = (n, c) => n === state.seq && scope() === c && allowed();
	async function thumb(row, c) {
		if (!allowed() || scope() !== c || !state.rows.some((r) => r.id === row.id) || state.loadingThumbs.has(row.id)) return;
		state.loadingThumbs.add(row.id);
		const generation = state.thumbGeneration;
		try {
			let url = state.thumbs.get(row.id);
			if (!url) {
				const blob = await legolas.readMedia(row, true);
				if (generation !== state.thumbGeneration || !allowed() || scope() !== c || !state.rows.some((r) => r.id === row.id)) return;
				url = win().URL.createObjectURL(blob);
				state.thumbs.set(row.id, url);
			}
			const button = $("arcaneGalleryStrip")?.querySelector("[data-gallery-id=\"" + row.id + "\"]");
			if (!button) return;
			const img = doc().createElement("img");
			img.alt = "";
			img.loading = "lazy";
			img.decoding = "async";
			img.onload = () => {
				if (generation !== state.thumbGeneration || !allowed() || scope() !== c || button.querySelector("img") !== img) return;
				const width = img.naturalWidth, height = img.naturalHeight;
				if (width > 0 && height > 0) button.style.aspectRatio = width + " / " + height;
			};
			button.replaceChildren(img);
			img.src = url;
		} catch (_) {} finally {
			state.loadingThumbs.delete(row.id);
		}
	}
	function render() {
		root.classList.toggle("hidden", !allowed());
		if (!allowed()) return;
		const strip = $("arcaneGalleryStrip"), rows = state.rows, ids = rows.map((r) => r.id).join("|");
		const visible = new Set(rows.map((r) => r.id));
		for (const [id, url] of state.thumbs) if (!visible.has(id)) {
			win().URL.revokeObjectURL(url);
			state.thumbs.delete(id);
		}
		$("arcaneGalleryHatchTest")?.classList.toggle("hidden", !isGM());
		$("arcaneGalleryCount").textContent = rows.length + " " + (rows.length === 1 ? "delad bild" : "delade bilder");
		$("arcaneGalleryEmpty").classList.toggle("hidden", !!state.selected);
		if (strip.dataset.ids !== ids) {
			strip.dataset.ids = ids;
			state.observer?.disconnect();
			strip.innerHTML = rows.map((r, i) => "<button type=\"button\" class=\"arcane-gallery-tile\" data-gallery-id=\"" + safe(r.id) + "\" title=\"" + safe(r.title) + "\" aria-label=\"Visa " + safe(r.title) + "\"><span>" + (i + 1) + "</span></button>").join("");
			const lazy = (t) => {
				const r = rows.find((x) => x.id === t.dataset.galleryId);
				if (r) thumb(r, state.campaign);
			};
			if (typeof win().IntersectionObserver === "function") {
				state.observer = new (win()).IntersectionObserver((entries) => {
					for (const e of entries) if (e.isIntersecting) {
						state.observer?.unobserve(e.target);
						lazy(e.target);
					}
				}, {
					root: strip,
					rootMargin: "140px"
				});
				strip.querySelectorAll("[data-gallery-id]").forEach((t) => state.observer.observe(t));
			} else strip.querySelectorAll("[data-gallery-id]").forEach((t, i) => {
				if (i < 20) lazy(t);
			});
		}
		strip.querySelectorAll("[data-gallery-id]").forEach((t) => {
			const active = t.dataset.galleryId === state.selected;
			t.classList.toggle("is-active", active);
			t.setAttribute("aria-pressed", String(active));
		});
		const activeTile = strip.querySelector("[data-gallery-id=\"" + state.selected + "\"]");
		if (activeTile && strip.scrollTo && Number.isFinite(activeTile.offsetLeft)) {
			const left = Math.max(0, activeTile.offsetLeft - (strip.clientWidth - activeTile.clientWidth) / 2);
			strip.scrollTo({
				left,
				behavior: "instant"
			});
		}
		const row = rows.find((x) => x.id === state.selected), index = row ? rows.indexOf(row) : -1;
		const prev = $("arcaneGalleryPrev"), next = $("arcaneGalleryNext");
		if (prev) prev.disabled = index < 1;
		if (next) next.disabled = index < 0 || index === rows.length - 1;
		$("arcaneGalleryStatus").textContent = row ? row.title + " · " + (index + 1) + " / " + rows.length + (row.id === state.live ? " · Aktuell" : " · Tidigare") : "Inga bilder har delats ännu.";
	}
	async function select(id) {
		if (!allowed()) return;
		const row = state.rows.find((r) => r.id === id && r.campaign_id === scope());
		if (!row) return;
		state.selected = id;
		win().aleaGather?.render();
		render();
		const img = $("arcaneGalleryImage"), c = state.campaign;
		releaseMain();
		const n = state.media;
		ensureShutter();
		$("arcaneGalleryEmpty").textContent = "Framkallar bilden…";
		$("arcaneGalleryEmpty").classList.remove("hidden");
		try {
			const blob = await legolas.readMedia(row, false);
			if (n !== state.media || c !== scope() || state.selected !== id || !allowed()) return;
			state.original = win().URL.createObjectURL(blob);
			img.onload = () => {
				revealLoaded(img, n, c, id);
			};
			img.onerror = () => {
				if (n !== state.media || c !== scope() || state.selected !== id || !allowed()) return;
				releaseMain();
				$("arcaneGalleryEmpty").textContent = "Bilden kunde inte avkodas.";
				$("arcaneGalleryEmpty").classList.remove("hidden");
				$("arcaneGalleryStatus").textContent = "Bilden kan inte visas.";
			};
			img.src = state.original;
			img.alt = row.title;
			if (img.complete && img.naturalWidth) img.onload();
		} catch (_) {
			if (n === state.media && allowed() && c === scope()) {
				$("arcaneGalleryEmpty").textContent = "Bilden kunde inte läsas.";
				$("arcaneGalleryEmpty").classList.remove("hidden");
				$("arcaneGalleryStatus").textContent = "Bilden kan inte läsas.";
			}
		}
	}
	async function refresh() {
		if (!allowed()) return;
		const c = scope(), n = ++state.seq;
		try {
			const hist = [];
			let offset = 0;
			while (true) {
				const chunk = await request("campaign_material_presentation_history?campaign_id=eq." + encode(c) + "&select=revision,material_id&order=revision.desc&limit=100&offset=" + offset);
				if (!valid(n, c)) return;
				if (!Array.isArray(chunk)) throw Error("Historiken är inte tillgänglig");
				hist.push(...chunk);
				if (chunk.length < 100) break;
				offset += 100;
			}
			const ids = arcaneGalleryImageIds(hist), materials = [];
			for (let i = 0; i < ids.length; i += 40) {
				const found = await request("campaign_materials?campaign_id=eq." + encode(c) + "&id=in.(" + ids.slice(i, i + 40).map(encode).join(",") + ")&archived_at=is.null&select=id,campaign_id,title,description,category,asset_kind,storage_bucket,storage_path,thumbnail_path,mime_type,created_at");
				if (!valid(n, c)) return;
				if (Array.isArray(found)) materials.push(...found);
			}
			if (!valid(n, c)) return;
			const lookup = new Map(materials.filter((x) => x.campaign_id === c && x.asset_kind === "image").map((x) => [x.id, x]));
			state.rows = ids.map((id) => lookup.get(id)).filter(Boolean);
			const next = arcaneGalleryChooseSelection(state.rows, state.selected, state.live, state.displayedLive);
			state.displayedLive = state.live;
			if (!next) {
				state.selected = "";
				releaseMain();
				ensureShutter();
				shutter?.reset();
				shutterOpening = null;
				if (shutterMounted) homeRatio();
				$("arcaneGalleryEmpty").textContent = "Väntar på bilder från spelledaren…";
				render();
				return;
			}
			if (next !== state.selected || !$("arcaneGalleryImage").src) select(next);
			else render();
		} catch (e) {
			if (valid(n, c)) $("arcaneGalleryStatus").textContent = "Kunde inte läsa bildhistoriken: " + e.message;
		}
	}
	function sync(row, revision) {
		if (!allowed()) {
			if (state.campaign) clear();
			return;
		}
		const c = scope(), role = isGM() ? "gm" : "player";
		if (state.campaign !== c || state.role !== role) {
			clear();
			state.campaign = c;
			state.role = role;
		}
		const live = row?.campaign_id === c && row.asset_kind === "image" ? row.id : "";
		if (state.revision !== revision || state.live !== live) {
			state.revision = revision;
			state.live = live;
			refresh();
		}
	}
	async function testShutter(action) {
		if (!mounted || !allowed() || !isGM() || !state.selected || !state.original || action !== "open" && action !== "close") return false;
		const img = $("arcaneGalleryImage");
		if (!img?.complete || !img.naturalWidth) return false;
		const gate = ensureShutter();
		if (!gate || !["open", "closed"].includes(gate.phase)) return false;
		if (action === "open" && gate.phase === "open" || action === "close" && gate.phase === "closed") return true;
		const campaign = scope(), media = state.media, id = state.selected;
		if (!(action === "open" ? await gate.open() : await gate.close({ prepareFourByThree: homeRatio })) || gate !== shutter || !allowed() || !isGM() || scope() !== campaign || media !== state.media || state.selected !== id) return false;
		if (action === "open") sizeArcaneFrame(root, img, win().innerHeight);
		return true;
	}
	function testCarouselHatch(position) {
		if (!mounted || !allowed() || !isGM() || ![
			"open",
			"half",
			"closed"
		].includes(position)) return false;
		const carousel = root.querySelector(".arcane-gallery-carousel");
		if (!carousel) return false;
		carousel.dataset.hatch = position;
		root.querySelectorAll("[data-hatch-test]").forEach((button) => {
			button.setAttribute("aria-pressed", String(button.dataset.hatchTest === position));
		});
		return true;
	}
	function openFull() {
		const row = state.rows.find((r) => r.id === state.selected);
		if (!row || !allowed()) return;
		if (typeof legolas.previewSequence === "function") legolas.previewSequence(state.rows, row.id);
		else legolas.previewMaterial(row);
	}
	function step(delta) {
		if (!allowed()) return false;
		const index = state.rows.findIndex((row) => row.id === state.selected);
		const next = state.rows[index + delta];
		if (!next) return false;
		select(next.id);
		return true;
	}
	function mount() {
		mounted = true;
		const machine = root.querySelector(".arcane-gallery-machine");
		if (typeof win().ResizeObserver === "function" && machine) {
			let previousWidth = 0;
			new (win()).ResizeObserver((entries) => {
				const nextWidth = Math.round(entries[0]?.contentRect?.width || 0);
				if (!nextWidth || nextWidth === previousWidth) return;
				previousWidth = nextWidth;
				const img = $("arcaneGalleryImage");
				if (allowed() && state.original && img?.naturalWidth && (!shutterMounted || shutter?.phase === "open")) sizeArcaneFrame(root, img, win().innerHeight);
			}).observe(machine);
		}
		win().addEventListener?.("resize", () => {
			const img = $("arcaneGalleryImage");
			if (!allowed()) return;
			if (shutterMounted && shutter?.phase !== "open") homeRatio();
			else if (state.original && img?.naturalWidth) sizeArcaneFrame(root, img, win().innerHeight);
		});
		const pictureViewport = root.querySelector("#arcaneGalleryPicture");
		pictureViewport.addEventListener("wheel", (event) => {
			const img = $("arcaneGalleryImage");
			if (!allowed() || !state.original || !img?.naturalWidth || img.classList.contains("hidden")) return;
			event.preventDefault();
			const next = Math.max(1, Math.min(5, pictureScale * Math.exp(-event.deltaY * .0014)));
			if (next === pictureScale) return;
			if (pictureScale === 1) {
				const bounds = pictureViewport.getBoundingClientRect();
				img.style.transformOrigin = (event.clientX - bounds.left) / bounds.width * 100 + "% " + (event.clientY - bounds.top) / bounds.height * 100 + "%";
			}
			pictureScale = next;
			img.style.transform = next === 1 ? "" : "scale(" + next.toFixed(3) + ")";
			if (next === 1) img.style.transformOrigin = "";
		}, { passive: false });
		root.querySelector("#arcaneGalleryPicture").addEventListener("click", openFull);
		root.querySelector("#arcaneGalleryPicture").addEventListener("keydown", (e) => {
			if (e.key === "Enter" || e.key === " ") {
				e.preventDefault();
				openFull();
			} else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
				if (step(e.key === "ArrowLeft" ? -1 : 1)) e.preventDefault();
			}
		});
		root.querySelector("#arcaneGalleryHatchTest")?.addEventListener("click", (e) => {
			const button = e.target.closest("[data-hatch-test]");
			if (button) testCarouselHatch(button.dataset.hatchTest);
		});
		root.querySelectorAll("[data-hatch-test]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.hatchTest === "half")));
		root.querySelector("#arcaneGalleryPrev").addEventListener("click", () => step(-1));
		root.querySelector("#arcaneGalleryNext").addEventListener("click", () => step(1));
		const picture = root.querySelector("#arcaneGalleryPicture");
		let startTouch = null;
		picture.addEventListener("touchstart", (e) => {
			if (e.touches.length === 1) startTouch = {
				x: e.touches[0].clientX,
				y: e.touches[0].clientY
			};
			else startTouch = null;
		}, { passive: true });
		picture.addEventListener("touchend", (e) => {
			if (!startTouch || e.changedTouches.length !== 1) return;
			const dx = e.changedTouches[0].clientX - startTouch.x, dy = e.changedTouches[0].clientY - startTouch.y;
			startTouch = null;
			if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
		}, { passive: true });
		picture.addEventListener("touchcancel", () => startTouch = null, { passive: true });
		const strip = root.querySelector("#arcaneGalleryStrip");
		let drag = null, moved = false;
		strip.addEventListener("pointerdown", (e) => {
			if (e.pointerType === "mouse" && e.button === 0) {
				drag = {
					x: e.clientX,
					y: e.clientY,
					left: strip.scrollLeft,
					top: strip.scrollTop,
					vertical: win().innerWidth >= 901
				};
				moved = false;
			}
		});
		strip.addEventListener("pointermove", (e) => {
			if (drag) {
				const d = drag.vertical ? e.clientY - drag.y : e.clientX - drag.x;
				if (Math.abs(d) > 5) {
					if (drag.vertical) strip.scrollTop = drag.top - d;
					else strip.scrollLeft = drag.left - d;
					moved = true;
				}
			}
		});
		[
			"pointerup",
			"pointercancel",
			"pointerleave"
		].forEach((e) => strip.addEventListener(e, () => drag = null));
		strip.addEventListener("click", (e) => {
			if (moved) {
				moved = false;
				return;
			}
			const b = e.target.closest("[data-gallery-id]");
			if (b) select(b.dataset.galleryId);
		});
		strip.addEventListener("keydown", (e) => {
			if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
			if (!step(e.key === "ArrowRight" ? 1 : -1)) return;
			e.preventDefault();
			strip.querySelector("[data-gallery-id=\"" + state.selected + "\"]")?.focus?.({ preventScroll: true });
		});
		return root;
	}
	return {
		mount,
		sync,
		refresh,
		select,
		clear,
		step,
		testShutter,
		testCarouselHatch,
		state,
		root
	};
}
//#endregion
//#region features/material/frodo-ui.js?v=0.35.239&morph=3&goose=10&carousel=03&seam=01&telescope=03&bronze=01&hatch=02&thumb=01
function mountFrodo({ legolas, getCampaign, isLoggedIn, isGM, request, isRealtimeConnected = () => false, doc = () => document, win = () => window }) {
	const el = (id) => doc().getElementById(id);
	const gallery = createArcaneGallery({
		legolas,
		request,
		getCampaign,
		isLoggedIn,
		isGM,
		doc,
		win
	});
	const scope = () => String(getCampaign() || "");
	const authenticated = () => Boolean(isLoggedIn() && scope());
	let liveId = null, initialized = false, queuedStatus = "", queuedError = false;
	let stagedId = "", queueSignature = "", queueGeneration = 0, testBusy = false;
	const queueUrls = /* @__PURE__ */ new Map();
	const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	})[char]);
	function clearQueueImages() {
		queueGeneration++;
		for (const url of queueUrls.values()) win().URL.revokeObjectURL(url);
		queueUrls.clear();
	}
	async function loadQueueImages(rows, signature) {
		const generation = queueGeneration;
		let next = 0;
		async function worker() {
			while (next < rows.length) {
				const row = rows[next++];
				try {
					const blob = await legolas.readMedia(row, true);
					if (generation !== queueGeneration || signature !== queueSignature || !authenticated() || !isGM()) return;
					const slot = el("frodoQueueStrip")?.querySelector("[data-frodo-image=\"" + row.id + "\"]");
					if (!slot) continue;
					const url = win().URL.createObjectURL(blob);
					queueUrls.set(row.id, url);
					const image = doc().createElement("img");
					image.alt = "";
					image.decoding = "async";
					image.src = url;
					slot.replaceChildren(image);
				} catch (_) {}
			}
		}
		await Promise.all([worker(), worker()]);
	}
	function renderQueue(rows, gm) {
		const section = el("frodoQueueView"), strip = el("frodoQueueStrip");
		if (!section || !strip) return;
		section.classList.toggle("hidden", !gm);
		if (!gm || !authenticated()) {
			if (queueSignature) {
				clearQueueImages();
				queueSignature = "";
				stagedId = "";
				strip.replaceChildren();
			}
			return;
		}
		if (stagedId && !rows.some((row) => row.id === stagedId)) stagedId = "";
		if (!stagedId && rows.length) stagedId = rows[0].id;
		const signature = scope() + "|" + rows.map((row) => row.id + ":" + (row.thumbnail_path || row.storage_path)).join("|");
		if (signature !== queueSignature) {
			clearQueueImages();
			queueSignature = signature;
			const visible = rows.slice(0, 10);
			strip.innerHTML = "<button type=\"button\" id=\"frodoAddToQueue\" class=\"frodo-queue-add\" aria-label=\"Välj fler bilder i arkivet\"><span aria-hidden=\"true\">＋</span><small>Lägg till<br>bild</small></button>" + visible.map((row, index) => "<button type=\"button\" class=\"frodo-queue-tile\" data-frodo-id=\"" + escapeHtml(row.id) + "\" title=\"" + escapeHtml(row.title || "Bild") + "\"><span class=\"frodo-queue-art\" data-frodo-image=\"" + escapeHtml(row.id) + "\"><span aria-hidden=\"true\">▧</span></span><span class=\"frodo-queue-number\">" + (index + 1) + "</span><span class=\"frodo-queue-title\">" + escapeHtml(row.title || "Bild") + "</span></button>").join("") + (rows.length > 10 ? "<span class=\"frodo-queue-overflow\">+" + (rows.length - 10) + " till</span>" : "");
			if (visible.length) loadQueueImages(visible, signature);
		}
		for (const tile of strip.querySelectorAll("[data-frodo-id]")) {
			const selected = tile.dataset.frodoId === stagedId;
			tile.classList.toggle("is-selected", selected);
			tile.setAttribute("aria-pressed", String(selected));
		}
		const count = el("frodoQueueCount");
		if (count) count.textContent = rows.length + " " + (rows.length === 1 ? "bild" : "bilder") + " i urval";
		const staged = rows.find((row) => row.id === stagedId);
		const hint = el("frodoQueueHint");
		if (hint) hint.textContent = staged ? "Vald: " + (staged.title || "Bild") + " · Visas först när du trycker Visa vald bild." : "Välj bilder i arkivet nedanför. Inget delas innan du trycker Visa vald bild.";
	}
	const preview = createLivePreview({
		read: (row, thumbnail) => legolas.readMedia(row, thumbnail),
		makeUrl: (blob) => win().URL.createObjectURL(blob),
		revokeUrl: (url) => win().URL.revokeObjectURL(url),
		onChange: (s) => {
			const image = el("frodoGmImage"), status = el("frodoGmPreviewStatus");
			if (!image || !status) return;
			if (s.phase === "ready") {
				if (image.getAttribute("src") !== s.url) image.src = s.url;
				image.alt = "Bild som delas med spelarna: " + s.title;
				image.classList.remove("hidden");
				status.classList.add("hidden");
			} else {
				image.removeAttribute("src");
				image.classList.add("hidden");
				status.textContent = s.phase === "loading" ? "Laddar delad bild…" : s.phase === "error" ? "Bilden kunde inte laddas. Prova Visa stort." : "Ingen bild visas just nu.";
				status.classList.remove("hidden");
			}
		}
	});
	function selection() {
		return [...legolas.state.selection.values()].filter((x) => x.campaign_id === scope() && !x.archived_at && x.asset_kind === "image");
	}
	function notify(message, error = false) {
		queuedStatus = message;
		queuedError = error;
		render();
	}
	const frodo = createFrodo({
		getCampaign: scope,
		isAuthenticated: authenticated,
		isGM,
		request,
		onPresentation: (row) => {
			if (isGM()) return;
			const changedPicture = liveId !== row.id;
			liveId = row.id;
			if (changedPicture && legolas.state.viewerOpen) legolas.closeViewer({ restoreFocus: false });
			if (legolas.state.panelOpen) legolas.loadPage();
		},
		onCleared: () => {
			if (liveId) {
				legolas.closeViewer();
				liveId = null;
			}
			if (legolas.state.panelOpen) legolas.loadPage();
		},
		onChange: () => render(),
		onNotice: notify
	});
	function render() {
		const card = el("frodoPanel");
		if (!card) return;
		const state = frodo.state, gm = Boolean(isGM()), row = state.row;
		card.classList.toggle("frodo-is-gm", gm);
		el("legolasPanel")?.classList.toggle("legolas-atelier-gm", gm);
		const heading = el("frodoPanelTitle"), subtitle = el("frodoPanelSubtitle");
		if (heading) heading.textContent = "Arcane Gallery";
		if (subtitle) subtitle.textContent = "Gemensam visning för spelare och spelledare";
		card.classList.toggle("frodo-is-active", Boolean(state.materialId));
		const current = el("frodoCurrent");
		if (current) current.textContent = !state.loaded ? "Hämtar aktuell visning…" : state.materialId ? "Visas för deltagarna: " + (row?.title || "Bild") : "Ingen bild visas just nu.";
		const chip = el("frodoLiveStatus");
		if (chip) {
			chip.textContent = state.materialId ? "● LIVE" : "☾ Viloläge";
			chip.classList.toggle("is-live", Boolean(state.materialId));
		}
		const activeRow = gm && authenticated() && state.loaded && row?.id === state.materialId && row.campaign_id === scope() && !row.archived_at ? row : null;
		const gmPreview = el("frodoGmPreview");
		if (gmPreview) gmPreview.classList.add("hidden");
		preview.clear();
		const caption = el("frodoGmPreviewCaption");
		if (caption) caption.textContent = activeRow ? activeRow.asset_kind === "image" ? "Originalbilden som visas för deltagarna: " + (activeRow.title || "Bild") : "Ett dokument visas för deltagarna. Öppna det i stor vy." : "När du visar en bild syns den här, precis som för spelarna.";
		const sceneName = el("frodoSceneName");
		if (sceneName) sceneName.textContent = activeRow?.title || "Ingen aktiv visning";
		const sceneIndicator = el("frodoSceneIndicator");
		if (sceneIndicator) sceneIndicator.textContent = activeRow ? "● LIVE" : "—";
		const openLarge = el("frodoGmOpenLarge");
		if (openLarge) openLarge.disabled = !activeRow;
		el("frodoGatherControls")?.classList.toggle("hidden", !gm);
		el("frodoGmActions").classList.toggle("hidden", !gm);
		el("frodoGmAdmin")?.classList.toggle("hidden", !gm);
		el("frodoGooseTestControls")?.classList.toggle("hidden", !gm || !authenticated());
		for (const id of ["frodoGooseTestOpen", "frodoGooseTestClose"]) {
			const button = el(id);
			if (button) button.disabled = !gm || !authenticated() || testBusy;
		}
		el("frodoPlayerActions").classList.toggle("hidden", gm);
		const notice = el("frodoNotice");
		if (notice) {
			notice.textContent = queuedStatus;
			notice.classList.toggle("is-error", queuedError);
		}
		gallery.sync(state.row, state.revision);
		const rows = selection(), idx = rows.findIndex((x) => x.id === state.materialId);
		renderQueue(rows, gm);
		win().aleaGather?.render();
		for (const [id, disabled] of [
			["frodoShowQueue", !gm || !rows.length || state.busy],
			["frodoPrev", !gm || state.busy || idx <= 0],
			["frodoNext", !gm || state.busy || idx < 0 || idx >= rows.length - 1],
			["frodoStop", !gm || state.busy || !state.materialId],
			["frodoOpenCurrent", gm || !row]
		]) {
			const btn = el(id);
			if (btn) btn.disabled = disabled;
		}
	}
	async function testGoose(action) {
		if (!isGM() || !authenticated() || testBusy) return;
		testBusy = true;
		const status = el("frodoGooseTestStatus");
		if (status) status.textContent = action === "open" ? "Öppnar luckorna…" : "Stänger luckorna…";
		render();
		try {
			const success = await gallery.testShutter(action);
			if (status) status.textContent = success ? action === "open" ? "Luckorna öppna." : "Luckorna stängda." : "Vänta tills bilden och den pågående rörelsen är klara.";
		} catch (_) {
			if (status) status.textContent = "Lucktestet kunde inte genomföras.";
		} finally {
			testBusy = false;
			render();
		}
	}
	async function showRow(row) {
		if (!isGM()) return null;
		const result = await frodo.show(row);
		render();
		return result;
	}
	async function showQueue(index = 0) {
		if (!isGM()) return null;
		const rows = selection(), row = index === 0 && stagedId ? rows.find((item) => item.id === stagedId) : rows[index];
		if (!row) {
			notify("Välj en eller flera bilder med + Välj först.", true);
			return null;
		}
		return showRow(row);
	}
	async function step(delta) {
		if (!isGM()) return;
		const rows = selection(), idx = rows.findIndex((x) => x.id === frodo.state.materialId);
		const next = idx + delta;
		if (idx < 0 || next < 0 || next >= rows.length) return;
		await showRow(rows[next]);
	}
	async function refresh(silent = false) {
		const result = await frodo.refresh({
			silent,
			autoOpen: false
		});
		render();
		return result;
	}
	function canWatch() {
		return authenticated() && doc().visibilityState !== "hidden" && el("loginScreen")?.classList?.contains("hidden");
	}
	function mount() {
		if (initialized) return;
		const target = el("legolasGmQueue");
		if (!target?.parentElement) return;
		initialized = true;
		const panel = doc().createElement("section");
		panel.id = "frodoPanel";
		panel.className = "frodo-panel";
		panel.setAttribute("aria-label", "Materialvisning för deltagare");
		panel.innerHTML = "<div class=\"frodo-panel-heading\"><div class=\"frodo-heading-copy\"><span class=\"frodo-eyebrow\">ALEA CRUSADERS · BILDPRESENTATION</span><strong id=\"frodoPanelTitle\">Presentationsateljén</strong><small id=\"frodoPanelSubtitle\">Spelledarens kontrollpanel</small></div><span class=\"frodo-live-chip\" id=\"frodoLiveStatus\">☾ Viloläge</span><span id=\"frodoCurrent\" role=\"status\" aria-live=\"polite\">Hämtar aktuell visning…</span></div><button type=\"button\" id=\"frodoCloseMobile\" class=\"frodo-close-mobile\" aria-label=\"Stäng materialpanelen\" title=\"Tillbaka\">✕</button><div id=\"frodoGmPreview\" class=\"frodo-gm-preview hidden\" aria-label=\"Bild som visas för spelarna\"><div class=\"frodo-gm-preview-top\"><span>▣ SPELARNAS SKÄRM</span><button type=\"button\" id=\"frodoGmOpenLarge\" disabled>⛶ Visa stort</button></div><div class=\"frodo-gm-preview-stage\"><img id=\"frodoGmImage\" class=\"hidden\" alt=\"\"><p id=\"frodoGmPreviewStatus\" role=\"status\">Ingen bild visas just nu.</p></div><p id=\"frodoGmPreviewCaption\">När du visar en bild syns den här.</p><div class=\"frodo-scene-strip\"><span><small>AKTUELL SCEN</small><strong id=\"frodoSceneName\">Ingen aktiv visning</strong></span><span id=\"frodoSceneIndicator\" aria-hidden=\"true\">—</span></div></div><div id=\"frodoGooseTestControls\" class=\"frodo-goose-test-controls hidden\" role=\"group\" aria-label=\"Tillfälliga testknappar för GOOSE-luckorna\"><span class=\"frodo-goose-test-label\">GOOSE · TEST</span><button type=\"button\" id=\"frodoGooseTestOpen\">Öppna</button><button type=\"button\" id=\"frodoGooseTestClose\">Stäng</button><span id=\"frodoGooseTestStatus\" role=\"status\" aria-live=\"polite\"></span></div><div id=\"frodoGatherControls\" class=\"frodo-actions hidden\"><button type=\"button\" data-gather-view=\"image\" disabled>Samla spelarna</button><span data-gather-status=\"image\" role=\"status\"></span></div><details id=\"frodoGmAdmin\" class=\"frodo-gm-admin hidden\" open><summary><span>⚙ Bildadministration</span><small>Förberedelser · endast SL</small></summary><div class=\"frodo-gm-admin-body\"><div id=\"frodoQueueView\" class=\"frodo-queue-view hidden\"><div class=\"frodo-queue-heading\"><strong>▧ Kommande bilder</strong><span id=\"frodoQueueCount\">0 bilder i urval</span></div><div id=\"frodoQueueStrip\" class=\"frodo-queue-strip\" aria-label=\"Bildurval för nästa visning\"></div><p id=\"frodoQueueHint\" class=\"frodo-queue-hint\"></p></div><div id=\"frodoGmActions\" class=\"frodo-actions hidden\"><button type=\"button\" id=\"frodoShowQueue\" class=\"frodo-primary\">◉ Visa vald bild</button><button type=\"button\" data-gather-view=\"staged\" disabled>Dela och samla spelarna</button><button type=\"button\" id=\"frodoPrev\">← Föregående</button><button type=\"button\" id=\"frodoNext\">Nästa →</button><button type=\"button\" id=\"frodoStop\" class=\"frodo-stop\">■ Avsluta visning</button></div></div></details><details class=\"frodo-sound-note\"><summary>◖ Ljud &amp; atmosfär <span>⌄</span></summary><p>Använd Aleas befintliga Ljud-kontroll för musik och atmosfär.</p></details><div id=\"frodoPlayerActions\" class=\"frodo-actions hidden\"><button type=\"button\" id=\"frodoOpenCurrent\" class=\"frodo-primary\">Visa aktuell bild</button><button type=\"button\" id=\"frodoRefresh\">↻ Uppdatera</button></div><p id=\"frodoNotice\" aria-live=\"polite\" role=\"status\"></p>";
		target.insertAdjacentElement("beforebegin", panel);
		el("frodoGmPreview").insertAdjacentElement("beforebegin", gallery.mount());
		const help = el("legolasGmQueue")?.querySelector("p");
		if (help) help.textContent = "Förbered bilder privat i bildadministrationen. Bara ett uttryckligt visningskommando påverkar deltagarna.";
		el("frodoCloseMobile").addEventListener("click", () => el("legolasClosePanel")?.click());
		el("frodoGooseTestOpen").addEventListener("click", () => {
			testGoose("open");
		});
		el("frodoGooseTestClose").addEventListener("click", () => {
			testGoose("close");
		});
		el("frodoGmOpenLarge").addEventListener("click", () => {
			const row = frodo.state.row;
			if (isGM() && authenticated() && frodo.state.loaded && row && frodo.state.materialId === row.id && row.campaign_id === scope() && !row.archived_at) legolas.previewMaterial(row);
		});
		el("frodoQueueStrip").addEventListener("click", (event) => {
			const tile = event.target.closest("[data-frodo-id]");
			if (tile) {
				stagedId = tile.dataset.frodoId;
				render();
				return;
			}
			if (event.target.closest("#frodoAddToQueue")) {
				const search = el("legolasSearch");
				if (search) {
					search.scrollIntoView({
						behavior: "smooth",
						block: "center"
					});
					search.focus({ preventScroll: true });
				}
			}
		});
		el("frodoShowQueue").addEventListener("click", () => showQueue());
		el("frodoPrev").addEventListener("click", () => step(-1));
		el("frodoNext").addEventListener("click", () => step(1));
		el("frodoStop").addEventListener("click", () => frodo.stop());
		el("frodoOpenCurrent").addEventListener("click", () => {
			if (!isGM() && frodo.state.row) el("arcaneGallery")?.scrollIntoView({
				behavior: "smooth",
				block: "center"
			});
		});
		el("frodoRefresh").addEventListener("click", () => refresh());
		el("materialNavBtn")?.addEventListener("click", () => {
			refresh();
		});
		el("legolasGrid")?.addEventListener("click", () => {
			queueMicrotask(render);
		});
		el("legolasQueueItems")?.addEventListener("click", () => {
			queueMicrotask(render);
		});
		el("legolasClearQueue")?.addEventListener("click", () => {
			queueMicrotask(render);
		});
		doc().addEventListener("visibilitychange", () => {
			if (canWatch()) frodo.refresh({
				autoOpen: true,
				silent: true
			});
		});
		win().setInterval?.(() => {
			if (canWatch() && !isRealtimeConnected()) frodo.refresh({
				autoOpen: true,
				silent: true
			});
		}, 5e3);
		const login = el("loginScreen");
		if (login && typeof MutationObserver !== "undefined") new MutationObserver(() => {
			if (!login.classList.contains("hidden")) {
				gallery.clear();
				frodo.reset();
				preview.clear();
				clearQueueImages();
				queueSignature = "";
				stagedId = "";
				liveId = null;
				queuedStatus = "";
			} else if (canWatch()) frodo.refresh({
				autoOpen: true,
				silent: true
			});
		}).observe(login, {
			attributes: true,
			attributeFilter: ["class"]
		});
		render();
	}
	return {
		frodo,
		mount,
		refresh,
		showRow,
		showQueue,
		step,
		render,
		gatherGallery: {
			target(kind) {
				if (!authenticated() || !isGM()) return null;
				if (kind === "staged") {
					const row = selection().find((r) => r.id === stagedId);
					return row ? {
						id: row.id,
						prepare: async () => !!await showRow(row)
					} : null;
				}
				const id = gallery.state.selected;
				return id && gallery.state.rows.some((r) => r.id === id) ? { id } : null;
			},
			async accessible(id) {
				return (await request("campaign_materials?campaign_id=eq." + encodeURIComponent(scope()) + "&id=eq." + encodeURIComponent(id) + "&asset_kind=eq.image&archived_at=is.null&select=id&limit=1"))?.[0]?.id === id;
			},
			async focus(id, valid) {
				await refresh(true);
				if (!valid() || el("legolasPanel")?.classList.contains("hidden")) return false;
				await gallery.refresh();
				if (!valid() || el("legolasPanel")?.classList.contains("hidden") || !gallery.state.rows.some((r) => r.id === id)) return false;
				if (gallery.state.visible !== id) await gallery.select(id);
				return true;
			},
			visibleId: () => gallery.state.visible,
			closeViewer: () => {
				if (legolas.state.viewerOpen) legolas.closeViewer({ restoreFocus: false });
			}
		}
	};
}
function createSam({ getCampaign, isAuthenticated, isGM, request }) {
	const state = {
		campaign: "",
		rows: [],
		sharedIds: /* @__PURE__ */ new Set(),
		page: 0,
		hasNext: false,
		loading: false,
		busy: false,
		seq: 0,
		notice: ""
	};
	const campaign = () => String(getCampaign() || "");
	const authorized = () => Boolean(isAuthenticated() && campaign());
	const gm = () => authorized() && isGM();
	const enc = (x) => encodeURIComponent(String(x));
	function reset() {
		state.seq++;
		state.campaign = "";
		state.rows = [];
		state.sharedIds.clear();
		state.page = 0;
		state.hasNext = false;
		state.loading = false;
		state.busy = false;
		state.notice = "";
	}
	function sync() {
		if (state.campaign !== campaign()) {
			reset();
			state.campaign = campaign();
		}
	}
	async function load() {
		if (!authorized()) {
			reset();
			return [];
		}
		sync();
		const seq = ++state.seq, scope = campaign();
		state.loading = true;
		try {
			const shares = await request("campaign_material_shares?campaign_id=eq." + enc(scope) + "&revoked_at=is.null&select=id,material_id,created_at&order=created_at.desc&limit=25&offset=" + state.page * 24);
			if (seq !== state.seq || !authorized() || scope !== campaign()) return [];
			state.hasNext = Array.isArray(shares) && shares.length > 24;
			const visible = (Array.isArray(shares) ? shares : []).slice(0, 24);
			const ids = [...new Set(visible.map((s) => s.material_id).filter(Boolean))];
			let materials = [];
			if (ids.length) materials = await request("campaign_materials?campaign_id=eq." + enc(scope) + "&id=in.(" + ids.map(enc).join(",") + ")&archived_at=is.null&select=id,campaign_id,title,description,category,asset_kind,storage_bucket,storage_path,thumbnail_path,mime_type,created_at&limit=24");
			if (seq !== state.seq || !authorized() || scope !== campaign()) return [];
			const map = new Map((Array.isArray(materials) ? materials : []).map((r) => [r.id, r]));
			state.rows = visible.map((s) => ({
				...s,
				material: map.get(s.material_id) || null
			})).filter((s) => s.material);
			state.sharedIds = new Set(state.rows.map((s) => s.material_id));
			state.notice = "";
			return state.rows;
		} catch (error) {
			if (seq === state.seq && scope === campaign()) {
				state.notice = error.message;
				state.rows = [];
				state.hasNext = false;
			}
			return [];
		} finally {
			if (seq === state.seq) state.loading = false;
		}
	}
	async function change(row, shared) {
		if (!gm() || state.busy) return null;
		sync();
		if (!row || row.campaign_id !== campaign() || !row.id || row.archived_at) {
			state.notice = "Materialet tillhör inte den aktuella kampanjen eller är arkiverat.";
			return null;
		}
		const scope = campaign(), seq = ++state.seq;
		state.busy = true;
		try {
			const result = await request("rpc/sam_set_material_share", {
				method: "POST",
				headers: { Prefer: "return=representation" },
				body: JSON.stringify({
					p_campaign_id: scope,
					p_material_id: row.id,
					p_shared: shared
				})
			});
			if (seq !== state.seq || scope !== campaign()) return null;
			if (result?.campaign_id !== scope || result?.material_id !== row.id || result?.shared !== shared) throw Error("Servern bekräftade inte delningen.");
			if (shared) state.sharedIds.add(row.id);
			else state.sharedIds.delete(row.id);
			state.notice = shared ? result.changed ? "Materialet lades till i spelarmappen." : "Materialet finns redan i spelarmappen." : result.changed ? "Delningen återkallades." : "Materialet var redan återkallat.";
			return result;
		} catch (error) {
			if (seq === state.seq && scope === campaign()) state.notice = "Delningen misslyckades: " + error.message;
			return null;
		} finally {
			state.busy = false;
		}
	}
	async function share(row) {
		return change(row, true);
	}
	async function revoke(row) {
		return change(row, false);
	}
	async function shareMany(rows) {
		if (!gm()) return {
			shared: 0,
			failed: 0
		};
		let count = 0, failed = 0;
		for (const row of rows) {
			if (!gm() || !authorized()) break;
			if (await share(row)) count++;
			else failed++;
		}
		return {
			shared: count,
			failed
		};
	}
	async function page(delta) {
		const next = state.page + delta;
		if (next < 0 || delta > 0 && !state.hasNext || state.loading) return state.rows;
		state.page = next;
		return load();
	}
	return {
		state,
		reset,
		load,
		share,
		revoke,
		shareMany,
		page
	};
}
//#endregion
//#region features/material/player-folder-ui.js?v=0.35.239
function mountSam({ legolas, getCampaign, isLoggedIn, isGM, request, escape, doc = () => document, win = () => window }) {
	const el = (id) => doc().getElementById(id);
	const safe = (s) => escape(String(s ?? ""));
	const sam = createSam({
		getCampaign,
		isAuthenticated: isLoggedIn,
		isGM,
		request
	});
	let mounted = false, lastCampaign = "";
	function notice(text, error = false) {
		const node = el("samNotice");
		if (node) {
			node.textContent = String(text || "");
			node.classList.toggle("is-error", Boolean(error));
		}
	}
	function rows() {
		return [...legolas.state.selection.values()].filter((x) => x.campaign_id === getCampaign() && !x.archived_at);
	}
	function render() {
		if (!el("samPanel")) return;
		const gm = Boolean(isGM());
		const actions = el("samGmActions");
		if (actions) actions.classList.toggle("hidden", !gm);
		const selection = rows(), shareButton = el("samShareSelection");
		if (shareButton) {
			shareButton.disabled = !selection.length || sam.state.busy;
			shareButton.textContent = "📁 Dela markerade (" + selection.length + ")";
		}
		el("samSubtitle").textContent = gm ? "Material här ligger kvar för spelarna tills SL återkallar det." : "Här hittar du bilder och dokument som spelledaren har sparat åt dig.";
		el("samPage").textContent = "Sida " + (sam.state.page + 1);
		el("samPrev").disabled = sam.state.page <= 0 || sam.state.loading;
		el("samNext").disabled = !sam.state.hasNext || sam.state.loading;
		const list = el("samItems");
		if (!list) return;
		list.innerHTML = sam.state.loading ? "<p class=\"sam-empty\">Hämtar spelarmappen…</p>" : sam.state.rows.length ? sam.state.rows.map((entry) => {
			const m = entry.material;
			return "<article class=\"sam-item\"><button type=\"button\" data-sam-open=\"" + safe(m.id) + "\" class=\"sam-item-open\"><span class=\"sam-item-symbol\" aria-hidden=\"true\">" + (m.asset_kind === "image" ? "▧" : "▤") + "</span><span><strong>" + safe(m.title) + "</strong><small>" + safe(m.category || "Material") + " · " + safe((entry.created_at || "").slice(0, 10)) + "</small></span></button>" + (gm ? "<button type=\"button\" class=\"sam-revoke\" data-sam-revoke=\"" + safe(m.id) + "\"" + (sam.state.busy ? " disabled" : "") + ">Återkalla</button>" : "") + "</article>";
		}).join("") : "<p class=\"sam-empty\">" + (sam.state.notice ? safe(sam.state.notice) : "Inget material i spelarmappen än.") + "</p>";
	}
	async function load() {
		if (!isLoggedIn() || !getCampaign()) {
			sam.reset();
			render();
			return [];
		}
		if (lastCampaign !== getCampaign()) {
			lastCampaign = getCampaign();
			sam.reset();
		}
		const work = sam.load();
		render();
		const out = await work;
		render();
		if (sam.state.notice) notice(sam.state.notice, true);
		return out;
	}
	async function share(row) {
		if (!isGM() || !isLoggedIn() || sam.state.busy) return null;
		const result = await sam.share(row);
		render();
		if (result) {
			const message = sam.state.notice;
			await load();
			notice(message);
		} else notice(sam.state.notice || "Delningen kunde inte sparas.", true);
		return result;
	}
	async function shareById(id) {
		if (!isGM() || !id) return null;
		const row = legolas.state.rows.find((r) => r.id === id && r.campaign_id === getCampaign());
		if (!row) {
			notice("Materialet finns inte på den aktuella sidan.", true);
			return null;
		}
		return share(row);
	}
	async function shareSelection() {
		const list = rows();
		if (!isGM() || !list.length) return;
		if (!win().confirm("Dela " + list.length + " material permanent till spelarnas mapp?")) return;
		const result = await sam.shareMany(list);
		await load();
		notice(result.shared + " material behandlade" + (result.failed ? " · " + result.failed + " misslyckades." : "."), Boolean(result.failed));
	}
	async function revoke(id) {
		if (!isGM() || !id) return;
		const entry = sam.state.rows.find((x) => x.material_id === id);
		if (!entry?.material) return;
		if (!win().confirm("Återkalla \"" + entry.material.title + "\" från spelarmappen?")) return;
		if (await sam.revoke(entry.material)) {
			await load();
			notice("Delningen återkallades. Originalfilen är kvar.");
		} else notice(sam.state.notice || "Det gick inte att återkalla.", true);
	}
	function open(id) {
		const entry = sam.state.rows.find((x) => x.material_id === id);
		if (entry?.material && entry.material.campaign_id === getCampaign()) legolas.previewMaterial(entry.material);
	}
	async function changePage(direction) {
		const work = sam.page(direction);
		render();
		await work;
		render();
	}
	function mount() {
		if (mounted) return;
		const target = el("legolasGmQueue");
		if (!target) return;
		mounted = true;
		const section = doc().createElement("section");
		section.id = "samPanel";
		section.className = "sam-folder";
		section.setAttribute("aria-label", "Spelarmapp");
		section.innerHTML = "<div class=\"sam-header\"><div><span class=\"sam-eyebrow\">SPARADE FYND</span><h3>Spelarmapp</h3><p id=\"samSubtitle\"></p></div><button type=\"button\" id=\"samRefresh\">↻ Uppdatera</button></div><div class=\"sam-actions hidden\" id=\"samGmActions\"><button type=\"button\" id=\"samShareSelection\" class=\"sam-share-primary\">📁 Dela markerade (0)</button><span>SL kan även dela enskilda filer direkt från bildbiblioteket.</span></div><p id=\"samNotice\" class=\"sam-notice\" role=\"status\" aria-live=\"polite\"></p><div id=\"samItems\" class=\"sam-items\"><p class=\"sam-empty\">Öppna materialpanelen för att läsa mappen.</p></div><nav class=\"sam-pagination\" aria-label=\"Spelarmappens sidor\"><button type=\"button\" id=\"samPrev\">← Föregående</button><span id=\"samPage\">Sida 1</span><button type=\"button\" id=\"samNext\">Nästa →</button></nav>";
		target.insertAdjacentElement("beforebegin", section);
		el("samRefresh").addEventListener("click", () => load());
		el("samShareSelection").addEventListener("click", () => shareSelection());
		el("samPrev").addEventListener("click", () => changePage(-1));
		el("samNext").addEventListener("click", () => changePage(1));
		el("samItems").addEventListener("click", (event) => {
			const revokeButton = event.target.closest("[data-sam-revoke]");
			if (revokeButton) {
				revoke(revokeButton.dataset.samRevoke);
				return;
			}
			const openButton = event.target.closest("[data-sam-open]");
			if (openButton) open(openButton.dataset.samOpen);
		});
		el("legolasGrid").addEventListener("click", (event) => {
			const button = event.target.closest("[data-sam-share]");
			if (button) {
				event.preventDefault();
				shareById(button.dataset.samShare);
			} else if (event.target.closest("[data-legolas-pick]")) win().queueMicrotask?.(render);
		});
		el("legolasQueueItems").addEventListener("click", () => win().queueMicrotask?.(render));
		el("legolasClearQueue").addEventListener("click", () => win().queueMicrotask?.(render));
		el("materialNavBtn")?.addEventListener("click", () => {
			if (isLoggedIn()) load();
		});
		doc().addEventListener("visibilitychange", () => {
			if (doc().visibilityState === "visible" && legolas.state.panelOpen && isLoggedIn()) load();
		});
		const login = el("loginScreen");
		if (login && typeof MutationObserver !== "undefined") new MutationObserver(() => {
			if (!login.classList.contains("hidden")) {
				sam.reset();
				lastCampaign = "";
				render();
			}
		}).observe(login, {
			attributes: true,
			attributeFilter: ["class"]
		});
		render();
	}
	return {
		sam,
		mount,
		load,
		share,
		shareById,
		shareSelection,
		revoke,
		open,
		render
	};
}
//#endregion
//#region features/material/realtime.js?v=0.34.87
var GALADRIEL_TABLE = "campaign_material_signals";
function galadrielSocketUrl$1(base, key) {
	if (!/^https:\/\//.test(String(base || "")) || !key) throw Error("Säker Supabase-adress krävs.");
	return base.replace(/^https:/, "wss:").replace(/\/+$/, "") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(key) + "&vsn=1.0.0";
}
function galadrielPostgresConfig(campaign) {
	if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(campaign || ""))) throw Error("Ogiltigt kampanj-ID.");
	return {
		event: "*",
		schema: "public",
		table: GALADRIEL_TABLE,
		filter: "campaign_id=eq." + campaign,
		select: [
			"campaign_id",
			"presentation_revision",
			"folder_revision"
		]
	};
}
function createGaladriel({ getCampaign, getToken, isAuthenticated, supabaseUrl, publishableKey, onPresentation = () => {}, onFolder = () => {}, onStatus = () => {}, makeSocket = (url) => new WebSocket(url), clock = () => Date.now(), timers = {
	setInterval: (...args) => globalThis.setInterval(...args),
	clearInterval: (id) => globalThis.clearInterval(id)
} }) {
	const state = {
		started: false,
		connected: false,
		connecting: false,
		scope: "",
		socket: null,
		sessionToken: "",
		lastPresentation: -1,
		lastFolder: -1,
		joinRef: null,
		serial: 0,
		ref: 0,
		nextAttempt: 0,
		retryMs: 1e3,
		heartbeat: null,
		lifecycle: null,
		joinStarted: 0,
		lastReconcile: 0,
		lastFallback: 0,
		status: "Vilande"
	};
	const scope = () => String(getCampaign() || "");
	const credentials = () => Boolean(isAuthenticated() && scope() && getToken());
	const topic = (campaign) => "realtime:galadriel:" + campaign;
	function emitStatus(label) {
		state.status = label;
		try {
			onStatus(label, state.connected);
		} catch (_) {}
	}
	function send(topicName, event, payload = {}, joinRef = null) {
		if (!state.socket || state.socket.readyState !== 1) return null;
		const ref = String(++state.ref);
		state.socket.send(JSON.stringify({
			topic: topicName,
			event,
			payload,
			ref,
			join_ref: joinRef
		}));
		return ref;
	}
	function closeSocket() {
		state.serial++;
		state.connected = false;
		state.connecting = false;
		if (state.heartbeat) {
			timers.clearInterval(state.heartbeat);
			state.heartbeat = null;
		}
		const socket = state.socket;
		state.socket = null;
		if (socket) {
			socket.onopen = null;
			socket.onmessage = null;
			socket.onerror = null;
			socket.onclose = null;
			try {
				socket.close(1e3, "Galadriel reset");
			} catch (_) {}
		}
		state.joinRef = null;
		state.sessionToken = "";
		state.joinStarted = 0;
	}
	function reset() {
		closeSocket();
		state.scope = "";
		state.lastPresentation = -1;
		state.lastFolder = -1;
		state.retryMs = 1e3;
		state.nextAttempt = 0;
		state.lastReconcile = 0;
		state.lastFallback = 0;
		emitStatus("Vilande");
	}
	function call(action) {
		try {
			const result = action();
			if (result?.catch) result.catch(() => {});
		} catch (_) {}
	}
	function reconcile() {
		if (!credentials()) return;
		state.lastReconcile = clock();
		call(onPresentation);
		call(onFolder);
	}
	function applySignal(row, source = "postgres_changes") {
		if (!state.connected || !credentials() || state.scope !== scope() || row?.campaign_id !== scope()) return false;
		const presentation = Number(row.presentation_revision), folder = Number(row.folder_revision);
		if (!Number.isSafeInteger(presentation) || presentation < 0 || !Number.isSafeInteger(folder) || folder < 0) return false;
		if (presentation > state.lastPresentation) {
			state.lastPresentation = presentation;
			if (source === "postgres_changes") call(onPresentation);
		}
		if (folder > state.lastFolder) {
			state.lastFolder = folder;
			if (source === "postgres_changes") call(onFolder);
		}
		return true;
	}
	function reconnect() {
		closeSocket();
		if (!credentials()) {
			emitStatus("Vilande");
			return;
		}
		state.nextAttempt = clock() + state.retryMs;
		state.retryMs = Math.min(3e4, state.retryMs * 2);
		emitStatus("Reservläge · återansluter");
	}
	function onFrame(event, serial) {
		if (serial !== state.serial || !credentials() || state.scope !== scope()) return;
		let frame;
		try {
			frame = JSON.parse(event.data);
		} catch (_) {
			return;
		}
		if (!frame || Array.isArray(frame) || typeof frame !== "object") return;
		if (frame.topic === topic(state.scope) && frame.event === "phx_reply" && frame.ref === state.joinRef) {
			if (frame.payload?.status === "ok" && Array.isArray(frame.payload?.response?.postgres_changes) && frame.payload.response.postgres_changes.length) {
				state.connected = true;
				state.connecting = false;
				state.retryMs = 1e3;
				state.lastPresentation = -1;
				state.lastFolder = -1;
				emitStatus("Ansluten · realtid");
				reconcile();
			} else {
				emitStatus("Prenumerationen nekades · reservläge");
				reconnect();
			}
			return;
		}
		if (frame.topic === topic(state.scope) && frame.event === "postgres_changes") {
			const data = frame.payload?.data;
			if (data?.schema === "public" && data?.table === "campaign_material_signals" && (data.type === "INSERT" || data.type === "UPDATE")) applySignal(data.record);
		} else if (frame.event === "phx_error" || frame.event === "phx_close") reconnect();
	}
	function connect() {
		if (!state.started || !credentials() || state.socket || state.connecting) return false;
		const campaign = scope(), token = getToken();
		let url, configuration;
		try {
			url = galadrielSocketUrl$1(supabaseUrl, publishableKey);
			configuration = galadrielPostgresConfig(campaign);
		} catch (_) {
			emitStatus("Realtime saknas · reservläge");
			return false;
		}
		let socket;
		try {
			socket = makeSocket(url);
		} catch (_) {
			reconnect();
			return false;
		}
		state.socket = socket;
		state.scope = campaign;
		state.sessionToken = token;
		state.connecting = true;
		state.connected = false;
		state.joinStarted = clock();
		state.lastFallback = clock();
		const serial = ++state.serial;
		emitStatus("Ansluter till Galadriel…");
		socket.onopen = () => {
			if (serial !== state.serial || !credentials() || state.scope !== scope()) return;
			state.joinRef = send(topic(campaign), "phx_join", {
				config: {
					broadcast: {
						ack: false,
						self: false
					},
					presence: { enabled: false },
					postgres_changes: [configuration],
					private: false
				},
				access_token: token
			});
			if (state.heartbeat) timers.clearInterval(state.heartbeat);
			state.heartbeat = timers.setInterval(() => {
				if (serial !== state.serial || !credentials()) {
					reconnect();
					return;
				}
				const latest = getToken();
				if (latest && latest !== state.sessionToken) {
					state.sessionToken = latest;
					send(topic(campaign), "access_token", { access_token: latest }, state.joinRef);
				}
				send("phoenix", "heartbeat", {}, null);
			}, 2e4);
		};
		socket.onmessage = (event) => onFrame(event, serial);
		socket.onerror = () => {
			if (serial === state.serial) emitStatus("Nätverksfel · reservläge");
		};
		socket.onclose = () => {
			if (serial === state.serial) reconnect();
		};
		return true;
	}
	function tick() {
		if (!state.started) return;
		if (!credentials()) {
			if (state.scope || state.socket || state.connected) reset();
			return;
		}
		if (state.scope && state.scope !== scope()) reset();
		if (state.connecting && state.joinStarted && clock() - state.joinStarted >= 15e3) reconnect();
		if (!state.socket && clock() >= state.nextAttempt) connect();
		const now = clock();
		if (!state.connected) {
			if (now - state.lastFallback >= 15e3) {
				state.lastFallback = now;
				reconcile();
			}
		} else if (now - state.lastReconcile >= 6e4) reconcile();
	}
	function start() {
		if (state.started) return;
		state.started = true;
		tick();
		state.lifecycle = timers.setInterval(tick, 5e3);
	}
	function stop() {
		state.started = false;
		if (state.lifecycle) {
			timers.clearInterval(state.lifecycle);
			state.lifecycle = null;
		}
		reset();
	}
	return {
		state,
		start,
		stop,
		reset,
		tick,
		reconcile,
		applySignal,
		status: () => ({
			connected: state.connected,
			scope: state.scope,
			status: state.status
		})
	};
}
//#endregion
//#region features/material/galadriel-ui.js?v=0.34.91
function mountGaladriel({ legolas, frodoUi, samUi, getCampaign, getToken, isAuthenticated, isGM, verifyVisible, supabaseUrl, publishableKey, doc = () => document, win = () => window, makeSocket }) {
	const el = (id) => doc().getElementById(id);
	let mounted = false, refreshSequence = 0;
	async function refreshPresentation() {
		if (!isAuthenticated() || !getCampaign()) return;
		try {
			await frodoUi.frodo.refresh({
				autoOpen: true,
				silent: true
			});
			if (legolas.state.panelOpen) legolas.loadPage();
		} catch (_) {}
	}
	async function refreshFolder() {
		if (!isAuthenticated() || !getCampaign()) return;
		const panelOpen = legolas.state.panelOpen;
		const displayed = legolas.state.viewerOpen ? legolas.state.previewRows[legolas.state.index] : null;
		if (!panelOpen && !displayed) return;
		const campaign = getCampaign(), seq = ++refreshSequence;
		if (panelOpen) await samUi.load();
		if (seq !== refreshSequence || campaign !== getCampaign() || !isAuthenticated()) return;
		if (!isGM() && displayed && displayed.campaign_id === campaign && legolas.state.viewerOpen && legolas.state.previewRows[legolas.state.index]?.id === displayed.id) {
			let visible = null;
			try {
				visible = await verifyVisible(displayed.id, campaign);
			} catch (_) {
				visible = null;
			}
			if (seq !== refreshSequence || campaign !== getCampaign() || !isAuthenticated()) return;
			if (visible === false && legolas.state.viewerOpen && legolas.state.previewRows[legolas.state.index]?.id === displayed.id) legolas.closeViewer();
		}
		if (panelOpen && seq === refreshSequence) legolas.loadPage();
	}
	const galadriel = createGaladriel({
		getCampaign,
		getToken,
		isAuthenticated,
		supabaseUrl,
		publishableKey,
		makeSocket,
		onPresentation: refreshPresentation,
		onFolder: refreshFolder,
		onStatus: (status, connected) => {
			const node = el("galadrielStatus");
			if (node) {
				node.textContent = "✨ Galadriel · " + status;
				node.classList.toggle("galadriel-connected", connected);
				node.setAttribute("data-live", connected ? "yes" : "no");
			}
		}
	});
	function mount() {
		if (mounted) return;
		const sam = el("samPanel");
		if (!sam) return;
		mounted = true;
		const node = doc().createElement("div");
		node.id = "galadrielStatus";
		node.className = "galadriel-status";
		node.setAttribute("role", "status");
		node.setAttribute("aria-live", "polite");
		node.textContent = "✨ Galadriel · Vilande";
		sam.insertAdjacentElement("afterend", node);
		const login = el("loginScreen");
		if (login && typeof MutationObserver !== "undefined") new MutationObserver(() => {
			if (!login.classList.contains("hidden")) galadriel.tick();
			else galadriel.tick();
		}).observe(login, {
			attributes: true,
			attributeFilter: ["class"]
		});
		doc().addEventListener("visibilitychange", () => {
			if (doc().visibilityState === "visible") {
				galadriel.tick();
				galadriel.reconcile();
			}
		});
		galadriel.start();
	}
	return {
		galadriel,
		mount,
		stop: galadriel.stop,
		connected: () => galadriel.state.connected
	};
}
//#endregion
//#region features/material/library.js?v=0.35.239&morph=3&goose=10&carousel=03&seam=01&telescope=03&bronze=01&hatch=02&thumb=01
var BILBO_PAGE_SIZE = 24;
var BILBO_BUCKETS = new Set([
	"campaign-materials",
	"campaign-actor-images",
	"campaign-location-assets",
	"campaign-maps",
	"combat-scene-maps",
	"combat-icons"
]);
var bilboState = {
	campaign: "",
	rows: [],
	page: 0,
	hasNext: false,
	category: "all",
	status: "active",
	sort: "newest",
	search: "",
	selected: null,
	busy: false,
	querySeq: 0,
	mediaSeq: 0,
	detailSeq: 0,
	layout: "grid",
	thumbUrls: /* @__PURE__ */ new Map(),
	detailUrl: "",
	note: "",
	searchTimer: null
};
var bilboStorage = () => window.gimliMaterialApi;
var legolas = createLegolas({
	getCampaign: () => String(centralCampaignId || ""),
	isLoggedIn: () => Boolean(activeUser()),
	isGM: () => Boolean(activeUser()?.admin || centralCampaignRole === "gm"),
	query: (path) => dbJson(path),
	read: async (bucket, path) => {
		const res = await mapStorageFetch("object/" + bucket + "/" + encodeStoragePath(path), { method: "GET" });
		if (!res.ok) throw Error("Filåtkomst nekad (" + res.status + ").");
		return res.blob();
	}
});
legolas.mount();
var frodoUi = mountFrodo({
	legolas,
	getCampaign: () => String(centralCampaignId || ""),
	isLoggedIn: () => Boolean(activeUser()),
	isGM: () => Boolean(activeUser()?.admin || centralCampaignRole === "gm"),
	request: (path, options) => dbJson(path, options),
	isRealtimeConnected: () => Boolean(window.galadrielMaterialApi?.connected())
});
window.aleaGatherGallery = frodoUi.gatherGallery;
frodoUi.mount();
var samUi = mountSam({
	legolas,
	getCampaign: () => String(centralCampaignId || ""),
	isLoggedIn: () => Boolean(activeUser()),
	isGM: () => Boolean(activeUser()?.admin || centralCampaignRole === "gm"),
	request: (path, options) => dbJson(path, options),
	escape: (value) => bilboEscape(value)
});
samUi.mount();
var galadrielUi = mountGaladriel({
	legolas,
	frodoUi,
	samUi,
	getCampaign: () => String(centralCampaignId || ""),
	getToken: () => String(supabaseSession?.access_token || ""),
	isAuthenticated: () => Boolean(activeUser() && supabaseSession?.access_token),
	isGM: () => Boolean(activeUser()?.admin || centralCampaignRole === "gm"),
	verifyVisible: async (id, campaign) => {
		const results = await dbJson("campaign_materials?campaign_id=eq." + encodeURIComponent(campaign) + "&id=eq." + encodeURIComponent(id) + "&archived_at=is.null&select=id&limit=1");
		return Array.isArray(results) && results.some((row) => row.id === id);
	},
	supabaseUrl: SUPABASE_URL,
	publishableKey: SUPABASE_KEY
});
galadrielUi.mount();
window.galadrielMaterialApi = Object.freeze({ connected: galadrielUi.connected });
var aragorn = createAragorn({
	getSelected: () => bilboSelected(),
	getCampaign: () => bilboCampaign(),
	getGeneration: () => bilboState.detailSeq,
	canManage: () => bilboAllowed(),
	request: (path, options) => dbJson(path, options),
	escape: (value) => bilboEscape(value),
	notify: (message, error) => bilboNotice(message, error),
	reload: async () => {
		bilboState.page = 0;
		await bilboLoadPage();
	}
});
var bilboAllowed = () => bilboStorage()?.canManage() === true;
var bilboCampaign = () => String(centralCampaignId || "");
function bilboEscape(s) {
	return escAttr(String(s ?? ""));
}
function bilboSelected() {
	return bilboState.rows.find((r) => r.id === bilboState.selected) || null;
}
function bilboReleaseThumbs() {
	bilboState.mediaSeq++;
	for (const url of bilboState.thumbUrls.values()) URL.revokeObjectURL(url);
	bilboState.thumbUrls.clear();
}
function bilboReleaseMedia() {
	aragorn.clear();
	bilboReleaseThumbs();
	bilboState.detailSeq++;
	if (bilboState.detailUrl) {
		URL.revokeObjectURL(bilboState.detailUrl);
		bilboState.detailUrl = "";
	}
}
function bilboRequestParams() {
	const parts = ["campaign_id=eq." + encodeURIComponent(bilboCampaign())];
	if (bilboState.category !== "all") parts.push("category=eq." + bilboState.category);
	if (bilboState.status === "active") parts.push("archived_at=is.null");
	if (bilboState.status === "archived") parts.push("archived_at=not.is.null");
	const words = bilboState.search.trim().slice(0, 80).replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();
	if (words) parts.push("or=" + encodeURIComponent("(title.ilike.*" + words + "*,description.ilike.*" + words + "*)"));
	const orders = {
		newest: "created_at.desc",
		oldest: "created_at.asc",
		title: "title.asc,created_at.desc"
	};
	parts.push("select=id,campaign_id,title,description,category,asset_kind,storage_bucket,storage_path,thumbnail_path,mime_type,original_filename,file_size_bytes,created_at,updated_at,archived_at");
	parts.push("order=" + orders[bilboState.sort]);
	parts.push("limit=" + (BILBO_PAGE_SIZE + 1), "offset=" + bilboState.page * BILBO_PAGE_SIZE);
	return "campaign_materials?" + parts.join("&");
}
function bilboSearchChanged(value) {
	if (bilboState.searchTimer) clearTimeout(bilboState.searchTimer);
	bilboState.searchTimer = setTimeout(() => {
		bilboState.search = String(value || "").slice(0, 80);
		bilboState.page = 0;
		bilboLoadPage();
	}, 250);
}
function bilboSetFilter(key, value) {
	if (key === "category" && !["all", ...Object.keys(bilboStorage()?.categories || {})].includes(value)) return;
	if (key === "status" && ![
		"active",
		"archived",
		"all"
	].includes(value)) return;
	if (key === "sort" && ![
		"newest",
		"oldest",
		"title"
	].includes(value)) return;
	if (![
		"category",
		"status",
		"sort"
	].includes(key)) return;
	bilboState[key] = value;
	bilboState.page = 0;
	bilboLoadPage();
}
function bilboPage(delta) {
	if (bilboState.busy) return;
	const next = bilboState.page + Number(delta);
	if (next < 0 || delta > 0 && !bilboState.hasNext) return;
	bilboState.page = next;
	bilboLoadPage();
}
function bilboNotice(message, error = false) {
	const el = document.getElementById("bilboNotice");
	if (el) {
		el.textContent = message;
		el.classList.toggle("is-error", error);
	}
}
async function bilboLoadPage() {
	if (!bilboAllowed() || !bilboCampaign()) {
		bilboNotice("Välj en kampanj med SL-behörighet.", true);
		return;
	}
	const seq = ++bilboState.querySeq, campaign = bilboCampaign();
	bilboState.busy = true;
	bilboNotice("Hämtar material…");
	try {
		const rows = await dbJson(bilboRequestParams());
		if (seq !== bilboState.querySeq || campaign !== bilboCampaign()) return;
		bilboState.campaign = campaign;
		bilboState.rows = (Array.isArray(rows) ? rows : []).slice(0, BILBO_PAGE_SIZE);
		bilboState.hasNext = Array.isArray(rows) && rows.length > BILBO_PAGE_SIZE;
		bilboState.selected = null;
		bilboReleaseMedia();
		bilboRenderPage();
		bilboNotice(bilboState.rows.length + " material på sidan" + (bilboState.hasNext ? " · fler finns" : "") + ".");
		bilboLoadThumbnails();
	} catch (error) {
		if (seq === bilboState.querySeq) {
			bilboState.rows = [];
			bilboReleaseMedia();
			bilboRenderPage();
			bilboNotice("Kunde inte läsa biblioteket: " + error.message, true);
		}
	} finally {
		if (seq === bilboState.querySeq) bilboState.busy = false;
	}
}
function bilboCardHtml(item) {
	const type = item.asset_kind === "image" ? "▧" : item.asset_kind === "document" ? "▤" : "≡";
	const label = bilboStorage()?.categories?.[item.category] || "Övrigt";
	return "<button class=\"bilbo-card" + (item.archived_at ? " is-archived" : "") + (bilboState.selected === item.id ? " is-selected" : "") + "\" type=\"button\" onclick=\"bilboSelect('" + bilboEscape(item.id) + "')\"><span class=\"bilbo-card-media\" data-bilbo-thumb=\"" + bilboEscape(item.id) + "\">" + type + "</span><span class=\"bilbo-card-label\"><strong>" + bilboEscape(item.title) + "</strong><small>" + bilboEscape(label) + " · " + (item.archived_at ? "Arkiverad" : "Privat") + "</small></span></button>";
}
function bilboRenderPage() {
	const grid = document.getElementById("bilboGrid"), page = document.getElementById("bilboPageCount");
	if (grid) {
		grid.classList.toggle("is-list", bilboState.layout === "list");
		grid.innerHTML = bilboState.rows.length ? bilboState.rows.map(bilboCardHtml).join("") : "<div class=\"bilbo-empty\">Inga material matchar filtreringen. Ladda upp en fil eller ändra sökningen.</div>";
	}
	if (page) page.textContent = "Sida " + (bilboState.page + 1);
	const back = document.getElementById("bilboPrevious"), next = document.getElementById("bilboNext");
	if (back) back.disabled = bilboState.page === 0;
	if (next) next.disabled = !bilboState.hasNext;
	const details = document.getElementById("bilboDetails");
	if (details) details.innerHTML = "<div class=\"bilbo-empty\">Välj en bild eller ett dokument för att förhandsvisa och redigera.</div>";
}
async function bilboFetchBlob(row, small = true) {
	if (!bilboAllowed() || row.campaign_id !== bilboCampaign() || !BILBO_BUCKETS.has(row.storage_bucket)) throw Error("Du saknar tillgång till denna bild.");
	if (row.storage_bucket === "campaign-materials") return bilboStorage().read(row, small);
	const path = small && row.thumbnail_path ? row.thumbnail_path : row.storage_path;
	const response = await mapStorageFetch("object/" + row.storage_bucket + "/" + encodeStoragePath(path), { method: "GET" });
	if (!response.ok) throw Error("Kunde inte läsa filen (" + response.status + ").");
	return response.blob();
}
async function bilboLoadThumbnails() {
	const generation = bilboState.mediaSeq, rows = bilboState.rows.filter((x) => x.asset_kind === "image");
	let nextIndex = 0;
	async function worker() {
		while (nextIndex < rows.length) {
			const row = rows[nextIndex++];
			try {
				const blob = await bilboFetchBlob(row, true);
				if (generation !== bilboState.mediaSeq) return;
				const el = document.querySelector("[data-bilbo-thumb=\"" + row.id + "\"]");
				if (!el) continue;
				const url = URL.createObjectURL(blob);
				bilboState.thumbUrls.set(row.id, url);
				const img = document.createElement("img");
				img.alt = "";
				img.loading = "lazy";
				img.src = url;
				el.replaceChildren(img);
			} catch (error) {
				if (generation === bilboState.mediaSeq) {
					const el = document.querySelector("[data-bilbo-thumb=\"" + row.id + "\"]");
					if (el) {
						el.title = "Bilden kunde inte laddas";
						el.classList.add("bilbo-thumbnail-error");
					}
				}
			}
		}
	}
	await Promise.all([
		worker(),
		worker(),
		worker()
	]);
}
function bilboDetailHtml(row) {
	const categories = bilboStorage()?.categories || {};
	return "<div class=\"bilbo-detail-heading\"><div><h3>" + bilboEscape(row.title) + "</h3><small>" + (row.archived_at ? "Arkiverad" : "Privat material") + " · " + bilboEscape(row.mime_type) + "</small></div><button type=\"button\" class=\"smallbtn\" onclick=\"bilboCloseDetail()\">Stäng</button></div><div id=\"bilboFullPreview\" class=\"bilbo-full-preview\" aria-live=\"polite\"><span>Laddar förhandsvisning…</span></div><form class=\"bilbo-metadata\" id=\"bilboMetadata\" onsubmit=\"bilboSaveMetadata(event)\"><label>Titel<input name=\"title\" maxlength=\"160\" required value=\"" + bilboEscape(row.title) + "\"></label><label>Kategori<select name=\"category\">" + Object.entries(categories).map(([id, label]) => "<option value=\"" + id + "\"" + (row.category === id ? " selected" : "") + ">" + bilboEscape(label) + "</option>").join("") + "</select></label><label>Beskrivning som kan visas för spelare<textarea name=\"description\" maxlength=\"2000\" rows=\"4\">" + bilboEscape(row.description || "") + "</textarea></label><button type=\"submit\" class=\"btn primary\" id=\"bilboSaveButton\">Spara uppgifter</button></form><div class=\"bilbo-note\"><label>Privata SL-anteckningar<textarea id=\"bilboGmNote\" maxlength=\"8000\" rows=\"3\" placeholder=\"Endast spelledaren kan läsa detta…\"></textarea></label><button type=\"button\" class=\"smallbtn\" id=\"bilboNoteSave\" onclick=\"bilboSaveNote()\">Spara SL-anteckning</button></div>" + aragorn.html() + "<div class=\"bilbo-detail-actions\"><button type=\"button\" class=\"smallbtn\" data-id=\"" + bilboEscape(row.id) + "\" onclick=\"legolasPreviewMaterial(this.dataset.id)\">⛶ Förhandsvisa i Legolas</button>" + (!row.archived_at ? "<button type=\"button\" class=\"smallbtn\" data-id=\"" + bilboEscape(row.id) + "\" onclick=\"frodoShowMaterial(this.dataset.id)\">📡 Visa nu för spelarna</button>" : "") + (!row.archived_at ? "<button type=\"button\" class=\"smallbtn\" data-id=\"" + bilboEscape(row.id) + "\" onclick=\"samShareMaterial(this.dataset.id)\">📁 Dela till spelarmapp</button>" : "") + "<button type=\"button\" class=\"smallbtn\" id=\"bilboArchiveButton\" onclick=\"bilboToggleArchive()\">" + (row.archived_at ? "Återställ ur arkiv" : "Arkivera material") + "</button></div><p class=\"bilbo-detail-info\">" + (row.file_size_bytes ? Math.ceil(row.file_size_bytes / 1024) + " kB · " : "") + "Uppladdad: " + bilboEscape((row.created_at || "").slice(0, 10)) + "<br>Fil: " + bilboEscape(row.original_filename || "—") + "</p><p class=\"bilbo-detail-info\">Arkivering döljer materialet ur det aktiva biblioteket utan att radera filen.</p>";
}
function bilboCloseDetail() {
	aragorn.clear();
	bilboState.detailSeq++;
	bilboState.selected = null;
	bilboState.note = "";
	if (bilboState.detailUrl) {
		URL.revokeObjectURL(bilboState.detailUrl);
		bilboState.detailUrl = "";
	}
	const el = document.getElementById("bilboDetails");
	if (el) el.innerHTML = "<div class=\"bilbo-empty\">Välj material för att förhandsvisa och redigera.</div>";
	document.querySelectorAll(".bilbo-card").forEach((el) => el.classList.remove("is-selected"));
}
async function bilboSelect(id) {
	if (!bilboAllowed()) return;
	const row = bilboState.rows.find((m) => m.id === id);
	if (!row) return;
	bilboCloseDetail();
	bilboState.selected = row.id;
	document.querySelectorAll(".bilbo-card").forEach((el) => {
		const selected = el.querySelector("[data-bilbo-thumb=\"" + id + "\"]");
		el.classList.toggle("is-selected", Boolean(selected));
	});
	const box = document.getElementById("bilboDetails");
	if (box) box.innerHTML = bilboDetailHtml(row);
	const generation = ++bilboState.detailSeq;
	await Promise.allSettled([
		bilboShowFullPreview(row, generation),
		bilboLoadNote(row, generation),
		aragorn.loadDetails(row, generation)
	]);
}
async function bilboShowFullPreview(row, generation) {
	const box = document.getElementById("bilboFullPreview");
	if (!box) return;
	try {
		const blob = await bilboFetchBlob(row, false);
		if (generation !== bilboState.detailSeq || bilboState.selected !== row.id) return;
		const url = URL.createObjectURL(blob);
		if (bilboState.detailUrl) URL.revokeObjectURL(bilboState.detailUrl);
		bilboState.detailUrl = url;
		box.replaceChildren();
		if (row.asset_kind === "image") {
			const link = document.createElement("a");
			link.href = url;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			link.title = "Öppna bilden i större format";
			const image = document.createElement("img");
			image.alt = row.title;
			image.src = url;
			link.append(image);
			box.append(link);
		} else {
			const link = document.createElement("a");
			link.href = url;
			link.target = "_blank";
			link.rel = "noopener noreferrer";
			link.textContent = "Öppna " + (row.asset_kind === "document" ? "PDF-dokumentet" : "textfilen");
			box.append(link);
		}
	} catch (error) {
		if (generation === bilboState.detailSeq && bilboState.selected === row.id) box.textContent = "Förhandsvisningen kunde inte laddas: " + error.message;
	}
}
async function bilboLoadNote(row, generation) {
	try {
		const results = await dbJson("campaign_material_gm_notes?campaign_id=eq." + encodeURIComponent(row.campaign_id) + "&material_id=eq." + encodeURIComponent(row.id) + "&select=notes&limit=1");
		if (generation !== bilboState.detailSeq || bilboState.selected !== row.id) return;
		bilboState.note = results?.[0]?.notes || "";
		const input = document.getElementById("bilboGmNote");
		if (input) input.value = bilboState.note;
	} catch (error) {
		if (bilboState.selected === row.id) bilboNotice("Kunde inte läsa SL-anteckningar: " + error.message, true);
	}
}
async function bilboSaveMetadata(event) {
	event?.preventDefault?.();
	if (!bilboAllowed() || bilboState.busy) return;
	const row = bilboSelected(), form = document.getElementById("bilboMetadata");
	if (!row || !form || row.campaign_id !== bilboCampaign()) return;
	const title = String(form.elements.namedItem("title")?.value || "").trim();
	const category = String(form.elements.namedItem("category")?.value || "");
	const description = String(form.elements.namedItem("description")?.value || "");
	if (title.length < 1 || title.length > 160 || description.length > 2e3 || !Object.hasOwn(bilboStorage()?.categories || {}, category)) {
		bilboNotice("Kontrollera titel, beskrivning och kategori.", true);
		return;
	}
	const button = document.getElementById("bilboSaveButton");
	if (button) button.disabled = true;
	bilboState.busy = true;
	try {
		const url = "campaign_materials?id=eq." + encodeURIComponent(row.id) + "&campaign_id=eq." + encodeURIComponent(row.campaign_id) + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=*";
		const update = await dbJson(url, {
			method: "PATCH",
			headers: { Prefer: "return=representation" },
			body: JSON.stringify({
				title,
				category,
				description,
				updated_at: (/* @__PURE__ */ new Date()).toISOString()
			})
		});
		if (!Array.isArray(update) || update.length !== 1) throw Error("Materialet har ändrats av någon annan. Läs om sidan.");
		const index = bilboState.rows.findIndex((x) => x.id === row.id);
		if (index >= 0) bilboState.rows[index] = {
			...bilboState.rows[index],
			...update[0]
		};
		const cards = document.getElementById("bilboGrid");
		if (cards) {
			bilboReleaseThumbs();
			cards.innerHTML = bilboState.rows.map(bilboCardHtml).join("");
			bilboLoadThumbnails();
		}
		const details = document.getElementById("bilboDetails");
		if (details) {
			const heading = details.querySelector(".bilbo-detail-heading h3");
			if (heading) heading.textContent = title;
		}
		bilboNotice("Uppgifter sparade för " + title + ".");
	} catch (error) {
		bilboNotice("Kunde inte spara: " + error.message, true);
	} finally {
		bilboState.busy = false;
		if (button) button.disabled = false;
	}
}
async function bilboSaveNote() {
	if (!bilboAllowed() || bilboState.busy) return;
	const row = bilboSelected(), input = document.getElementById("bilboGmNote"), button = document.getElementById("bilboNoteSave");
	if (!row || !input) return;
	const notes = String(input.value || "");
	if (notes.length > 8e3) {
		bilboNotice("SL-anteckningen får ha högst 8000 tecken.", true);
		return;
	}
	if (button) button.disabled = true;
	bilboState.busy = true;
	try {
		await dbJson("campaign_material_gm_notes?on_conflict=material_id", {
			method: "POST",
			headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
			body: JSON.stringify({
				material_id: row.id,
				campaign_id: row.campaign_id,
				notes,
				updated_at: (/* @__PURE__ */ new Date()).toISOString()
			})
		});
		bilboState.note = notes;
		bilboNotice("Privat SL-anteckning sparad.");
	} catch (error) {
		bilboNotice("Kunde inte spara SL-anteckningen: " + error.message, true);
	} finally {
		bilboState.busy = false;
		if (button) button.disabled = false;
	}
}
async function bilboToggleArchive() {
	if (!bilboAllowed() || bilboState.busy) return;
	const row = bilboSelected();
	if (!row || row.campaign_id !== bilboCampaign()) return;
	const restore = Boolean(row.archived_at);
	if (!window.confirm(restore ? "Återställa " + row.title + " till det aktiva biblioteket?" : "Arkivera " + row.title + "? Filen raderas inte.")) return;
	bilboState.busy = true;
	const button = document.getElementById("bilboArchiveButton");
	if (button) button.disabled = true;
	try {
		const url = "campaign_materials?id=eq." + encodeURIComponent(row.id) + "&campaign_id=eq." + encodeURIComponent(row.campaign_id) + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=id";
		const result = await dbJson(url, {
			method: "PATCH",
			headers: { Prefer: "return=representation" },
			body: JSON.stringify({
				archived_at: restore ? null : (/* @__PURE__ */ new Date()).toISOString(),
				updated_at: (/* @__PURE__ */ new Date()).toISOString()
			})
		});
		if (!Array.isArray(result) || result.length !== 1) throw Error("Materialet har ändrats. Läs om biblioteket.");
		bilboNotice(restore ? "Materialet är återställt." : "Materialet är arkiverat, filen finns kvar.");
		await bilboLoadPage();
	} catch (error) {
		bilboNotice("Det gick inte att ändra arkivstatus: " + error.message, true);
	} finally {
		bilboState.busy = false;
		if (button) button.disabled = false;
	}
}
function bilboSetLayout(layout) {
	if (!["grid", "list"].includes(layout)) return;
	bilboState.layout = layout;
	bilboCloseDetail();
	bilboReleaseThumbs();
	bilboRenderPage();
	bilboLoadThumbnails();
}
function bilboMountLibrary() {
	if (document.querySelector("[data-admin-section=\"library\"]")) return;
	const place = document.querySelector(".admin-nav-card[onclick*=\"places\"]");
	if (!place) return;
	const nav = document.createElement("button");
	nav.type = "button";
	nav.className = "admin-nav-card";
	nav.onclick = () => openAdminSection("library");
	nav.innerHTML = "<span class=\"admin-nav-icon\">▧</span><span class=\"admin-nav-copy\"><b>Bildbibliotek</b><small>Bilbo · bilder, dokument och SL-anteckningar</small></span>";
	place.insertAdjacentElement("beforebegin", nav);
	const section = document.createElement("section");
	section.className = "adminbox admin-detail hidden";
	section.dataset.adminSection = "library";
	section.innerHTML = "<div class=\"adminsectionhead bilbo-page-header\"><div><h2>Bilbo · Bildbibliotek</h2><p class=\"muted\">Sök, granska och organisera kampanjens privata bilder och dokument.</p></div><div class=\"aragorn-header-actions\"><button type=\"button\" class=\"smallbtn\" id=\"aragornSyncButton\" onclick=\"aragornSyncLegacy()\">↻ Hämta äldre bilder</button><button type=\"button\" class=\"smallbtn\" onclick=\"openAdminSection('materials')\">+ Ladda upp</button></div></div><div class=\"bilbo-controls\"><label><span>Sök titel eller beskrivning</span><input id=\"bilboSearch\" type=\"search\" maxlength=\"80\" placeholder=\"Sök material…\" oninput=\"bilboSearchChanged(this.value)\"></label><label><span>Kategori</span><select id=\"bilboCategory\" onchange=\"bilboSetFilter('category',this.value)\"><option value=\"all\">Alla kategorier</option>" + Object.entries(bilboStorage()?.categories || {}).map(([key, value]) => "<option value=\"" + key + "\">" + bilboEscape(value) + "</option>").join("") + "</select></label><label><span>Status</span><select id=\"bilboStatus\" onchange=\"bilboSetFilter('status',this.value)\"><option value=\"active\">Aktiva</option><option value=\"archived\">Arkiverade</option><option value=\"all\">Alla</option></select></label><label><span>Sortering</span><select id=\"bilboSort\" onchange=\"bilboSetFilter('sort',this.value)\"><option value=\"newest\">Nyast först</option><option value=\"oldest\">Äldst först</option><option value=\"title\">Titel A–Ö</option></select></label></div><div class=\"bilbo-toolbar\"><span id=\"bilboNotice\" role=\"status\" aria-live=\"polite\">Laddar bibliotek…</span><div class=\"bilbo-view-choice\"><button type=\"button\" title=\"Rutnät\" onclick=\"bilboSetLayout('grid')\">▦ Rutnät</button><button type=\"button\" title=\"Lista\" onclick=\"bilboSetLayout('list')\">☷ Lista</button></div></div><div class=\"bilbo-columns\"><div class=\"bilbo-gallery\"><div id=\"bilboGrid\" class=\"bilbo-grid\"></div><nav class=\"bilbo-pagination\" aria-label=\"Bläddra mellan materialsidor\"><button type=\"button\" id=\"bilboPrevious\" onclick=\"bilboPage(-1)\">← Föregående</button><span id=\"bilboPageCount\">Sida 1</span><button type=\"button\" id=\"bilboNext\" onclick=\"bilboPage(1)\">Nästa →</button></nav></div><aside id=\"bilboDetails\" class=\"bilbo-details\"><div class=\"bilbo-empty\">Välj en bild för förhandsvisning.</div></aside></div>";
	document.querySelector("#admin .admin-detail")?.insertAdjacentElement("beforebegin", section);
	const gimli = document.querySelector("[data-admin-section=\"materials\"] .adminsectionhead");
	if (gimli && !gimli.querySelector(".bilbo-back-link")) {
		const back = document.createElement("button");
		back.className = "smallbtn bilbo-back-link";
		back.type = "button";
		back.textContent = "← Bildbibliotek";
		back.onclick = () => openAdminSection("library");
		gimli.append(back);
	}
}
Object.assign(window, {
	bilboMountLibrary,
	bilboLoadPage,
	bilboSelect,
	bilboCloseDetail,
	bilboSaveMetadata,
	bilboSaveNote,
	bilboToggleArchive,
	bilboSetFilter,
	bilboSetLayout,
	bilboPage,
	bilboSearchChanged,
	aragornSyncLegacy: aragorn.sync,
	aragornSetTargetType: aragorn.setType,
	aragornSearchTargets: aragorn.searchTargets,
	aragornLink: aragorn.link,
	aragornUnlink: aragorn.unlink,
	legolasOpenPanel: legolas.openPanel,
	legolasClosePanel: legolas.closePanel,
	legolasReset: legolas.reset,
	legolasGetStagedIds: legolas.getStagedIds,
	legolasPreviewMaterial: (id) => {
		const row = bilboState.rows.find((r) => r.id === id && r.campaign_id === bilboCampaign());
		if (row) legolas.previewMaterial(row);
	},
	samShareMaterial: async (id) => {
		const row = bilboState.rows.find((r) => r.id === id && r.campaign_id === bilboCampaign() && !r.archived_at);
		if (!row || !bilboAllowed()) return;
		const result = await samUi.share(row);
		bilboNotice(result ? "Tillgängligt i spelarmappen: " + row.title + "." : "Materialet kunde inte delas. Kontrollera materialpanelen.", !result);
	},
	frodoShowMaterial: async (id) => {
		const row = bilboState.rows.find((r) => r.id === id && r.campaign_id === bilboCampaign() && !r.archived_at);
		if (!row || !bilboAllowed()) return;
		if (await frodoUi.showRow(row)) bilboNotice("Visas nu för spelarna: " + row.title + ".");
		else bilboNotice("Visningen kunde inte startas. Kontrollera status i Materialpanelen.", true);
	}
});
function mountCampaignMaterialAdmin() {
	window.gimliMountAdmin?.();
	bilboMountLibrary();
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountCampaignMaterialAdmin, { once: true });
else mountCampaignMaterialAdmin();
//#endregion
//#region features/map/kartakademin-mask.js
var MAX_SIDE = 1536;
function createMask(mapWidth, mapHeight, saved) {
	const scale = Math.min(1, MAX_SIDE / Math.max(mapWidth, mapHeight));
	const width = saved?.width ?? Math.max(1, Math.round(mapWidth * scale));
	const height = saved?.height ?? Math.max(1, Math.round(mapHeight * scale));
	const cells = new Uint8Array(width * height);
	for (const [start, length] of saved?.runs ?? []) cells.fill(1, start, start + length);
	return {
		width,
		height,
		cells,
		dx: mapWidth / width,
		dy: mapHeight / height
	};
}
function serializeMask({ width, height, cells }) {
	const runs = [];
	let index = 0;
	while (index < cells.length) {
		if (!cells[index]) {
			index++;
			continue;
		}
		const start = index++;
		while (cells[index]) index++;
		runs.push([start, index - start]);
	}
	return {
		width,
		height,
		runs
	};
}
function scanEnclosed({ width, height }, result, maximum, visit) {
	const visited = new Uint8Array(result.length);
	const queue = new Int32Array(result.length);
	for (let start = 0; start < result.length; start++) {
		if (result[start] || visited[start]) continue;
		let cursor = 0, end = 1, exterior = false;
		visited[start] = 1;
		queue[0] = start;
		while (cursor < end) {
			const index = queue[cursor++], y = Math.floor(index / width), x = index % width;
			exterior ||= x === 0 || y === 0 || x === width - 1 || y === height - 1;
			for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
				const neighbor = row * width + col;
				if (!result[neighbor] && !visited[neighbor]) {
					visited[neighbor] = 1;
					queue[end++] = neighbor;
				}
			}
		}
		if (!exterior && end <= maximum) visit(queue.subarray(0, end));
	}
}
function findSmallSolidIslands(mask, maximum) {
	const islands = [];
	scanEnclosed(mask, mask.cells, maximum, (cells) => {
		let x0 = mask.width, x1 = 0, y0 = mask.height, y1 = 0;
		for (const index of cells) {
			const x = index % mask.width, y = Math.floor(index / mask.width);
			x0 = Math.min(x0, x);
			x1 = Math.max(x1, x);
			y0 = Math.min(y0, y);
			y1 = Math.max(y1, y);
		}
		islands.push([
			(x0 + x1 + 1) * mask.dx / 2,
			(y0 + y1 + 1) * mask.dy / 2,
			cells.length
		]);
	});
	return islands;
}
function paintMask(mask, from, to, radius, value) {
	const { width, height, cells, dx, dy } = mask;
	const vx = to[0] - from[0], vy = to[1] - from[1], length = vx * vx + vy * vy;
	const x0 = Math.max(0, Math.floor((Math.min(from[0], to[0]) - radius) / dx));
	const y0 = Math.max(0, Math.floor((Math.min(from[1], to[1]) - radius) / dy));
	const x1 = Math.min(width - 1, Math.floor((Math.max(from[0], to[0]) + radius) / dx));
	const y1 = Math.min(height - 1, Math.floor((Math.max(from[1], to[1]) + radius) / dy));
	for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
		const px = (x + .5) * dx - from[0], py = (y + .5) * dy - from[1];
		const t = length ? Math.max(0, Math.min(1, (px * vx + py * vy) / length)) : 0;
		if ((px - vx * t) ** 2 + (py - vy * t) ** 2 <= radius ** 2) cells[y * width + x] = value;
	}
}
function polygonMask({ width, height, cells, dx, dy }, points, value) {
	const ys = points.map((p) => p[1]);
	const first = Math.max(0, Math.ceil(Math.min(...ys) / dy - .5));
	const last = Math.min(height, Math.ceil(Math.max(...ys) / dy - .5));
	for (let y = first; y < last; y++) {
		const line = (y + .5) * dy;
		const crossings = [];
		for (let i = 0; i < points.length; i++) {
			const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
			if (ay > line !== by > line) crossings.push(ax + (line - ay) * (bx - ax) / (by - ay));
		}
		crossings.sort((a, b) => a - b);
		for (let i = 0; i + 1 < crossings.length; i += 2) {
			const left = Math.max(0, Math.ceil(crossings[i] / dx - .5));
			const right = Math.min(width, Math.ceil(crossings[i + 1] / dx - .5));
			cells.fill(value, y * width + left, y * width + right);
		}
	}
}
function isFree(mask, point) {
	const x = Math.floor(point[0] / mask.dx), y = Math.floor(point[1] / mask.dy);
	return x >= 0 && y >= 0 && x < mask.width && y < mask.height && !!mask.cells[y * mask.width + x];
}
function maskEdges({ width, height, cells, dx, dy }) {
	const edges = [];
	function sweep(lines, length, sampled, point) {
		for (let line = 0; line <= lines; line++) {
			let start = 0, side = 0;
			for (let i = 0; i <= length; i++) {
				const next = i < length ? sampled(line, i) : 0;
				if (next === side) continue;
				if (side) edges.push([point(start, line), point(i, line)]);
				start = i;
				side = next;
			}
		}
	}
	sweep(height, width, (y, x) => (y < height ? cells[y * width + x] : 0) - (y ? cells[(y - 1) * width + x] : 0), (x, y) => [x * dx, y * dy]);
	sweep(width, height, (x, y) => (x < width ? cells[y * width + x] : 0) - (x ? cells[y * width + x - 1] : 0), (y, x) => [x * dx, y * dy]);
	return edges;
}
function maskHistory(cells, limit = 20) {
	const undo = [], redo = [];
	const move = (from, to) => {
		if (!from.length) return false;
		to.push(cells.slice());
		cells.set(from.pop());
		return true;
	};
	return {
		record(before) {
			if (!before.some((cell, index) => cell !== cells[index])) return;
			undo.push(before);
			if (undo.length > limit) undo.shift();
			redo.length = 0;
		},
		undo: () => move(undo, redo),
		redo: () => move(redo, undo),
		canUndo: () => undo.length > 0,
		canRedo: () => redo.length > 0
	};
}
var prepared = /* @__PURE__ */ new WeakMap();
function prepareFreeSight(mapWidth, mapHeight, saved) {
	if (!saved) return null;
	let mask = prepared.get(saved);
	if (!mask || mask.width * mask.dx !== mapWidth || mask.height * mask.dy !== mapHeight) {
		mask = createMask(mapWidth, mapHeight, saved);
		mask.edges = maskEdges(mask);
		prepared.set(saved, mask);
	}
	return mask;
}
function traceFree(mask, origin, rayX, rayY, limit) {
	const { width, height, cells, dx, dy } = mask;
	let x = Math.floor(origin[0] / dx), y = Math.floor(origin[1] / dy);
	const stepX = Math.sign(rayX), stepY = Math.sign(rayY);
	const deltaX = rayX ? Math.abs(dx / rayX) : Infinity;
	const deltaY = rayY ? Math.abs(dy / rayY) : Infinity;
	let nextX = rayX ? ((x + (stepX > 0 ? 1 : 0)) * dx - origin[0]) / rayX : Infinity;
	let nextY = rayY ? ((y + (stepY > 0 ? 1 : 0)) * dy - origin[1]) / rayY : Infinity;
	const free = (col, row) => col >= 0 && row >= 0 && col < width && row < height && cells[row * width + col];
	let distance = 0;
	while (free(x, y) && distance < limit) {
		distance = Math.min(nextX, nextY);
		if (distance >= limit) break;
		if (Math.abs(nextX - nextY) < 1e-9) {
			if (!free(x + stepX, y) || !free(x, y + stepY)) break;
			x += stepX;
			y += stepY;
			nextX += deltaX;
			nextY += deltaY;
		} else if (nextX < nextY) {
			x += stepX;
			nextX += deltaX;
		} else {
			y += stepY;
			nextY += deltaY;
		}
	}
	return Math.min(distance, limit);
}
//#endregion
//#region features/map/kartakademin-geometry.js
var EPSILON = 1e-7;
function segments(points, closed = true) {
	return points.slice(0, closed ? points.length : -1).map((point, i) => [point, points[(i + 1) % points.length]]);
}
function contains(points, [x, y]) {
	let inside = false;
	for (const [[ax, ay], [bx, by]] of segments(points)) if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
	return inside;
}
function blockers(geometry, property) {
	return geometry.filter((shape) => shape[property]).flatMap((shape) => segments(shape.points, shape.closed));
}
function isBlocked(geometry, point, property) {
	return geometry.some((shape) => shape.closed && shape[property] && contains(shape.points, point));
}
function intersection(origin, dx, dy, [[ax, ay], [bx, by]]) {
	const sx = bx - ax, sy = by - ay;
	const divisor = dx * sy - dy * sx;
	if (Math.abs(divisor) < EPSILON) return Infinity;
	const ox = ax - origin[0], oy = ay - origin[1];
	const distance = (ox * sy - oy * sx) / divisor;
	const along = (ox * dy - oy * dx) / divisor;
	return distance >= 0 && along >= -EPSILON && along <= 1 + EPSILON ? distance : Infinity;
}
function unobstructedDistance(origin, dx, dy, limit, edges, freeSight) {
	for (const edge of edges) limit = Math.min(limit, intersection(origin, dx, dy, edge));
	return freeSight ? traceFree(freeSight, origin, dx, dy, limit) : limit;
}
function visibilityPolygon(origin, radius, edges, direction = 0, aperture = 360, freeSight = null, visibleCornersOnly = false) {
	const start = (direction - aperture / 2) * Math.PI / 180;
	const span = aperture * Math.PI / 180;
	const normalize = (angle) => ((angle - start) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
	const angles = Array.from({ length: 129 }, (_, i) => span * i / 128);
	const near = (edge) => {
		const [[ax, ay], [bx, by]] = edge;
		return !(Math.min(ax, bx) > origin[0] + radius || Math.max(ax, bx) < origin[0] - radius || Math.min(ay, by) > origin[1] + radius || Math.max(ay, by) < origin[1] - radius);
	};
	const nearby = edges.filter(near);
	const seen = /* @__PURE__ */ new Set();
	for (const edge of [...nearby, ...(freeSight?.edges ?? []).filter(near)]) for (const [x, y] of edge) {
		const key = x + "," + y;
		if (seen.has(key)) continue;
		seen.add(key);
		const vx = x - origin[0], vy = y - origin[1];
		if (visibleCornersOnly) {
			const length = Math.hypot(vx, vy);
			const limit = Math.min(length, radius);
			if (length && unobstructedDistance(origin, vx / length, vy / length, limit, nearby, freeSight) < limit - 1e-5) continue;
		}
		const angle = Math.atan2(vy, vx);
		for (const offset of [
			-EPSILON,
			0,
			EPSILON
		]) {
			const relative = normalize(angle + offset);
			if (relative <= span) angles.push(relative);
		}
	}
	const points = [...new Set(angles)].sort((a, b) => a - b).map((angle) => {
		const dx = Math.cos(start + angle), dy = Math.sin(start + angle);
		const distance = unobstructedDistance(origin, dx, dy, radius, nearby, freeSight);
		return [origin[0] + distance * dx, origin[1] + distance * dy];
	});
	return aperture < 360 ? [origin, ...points] : points;
}
function parallelBeamQuads(origin, length, width, direction, edges, freeSight) {
	const angle = direction * Math.PI / 180;
	const dx = Math.cos(angle), dy = Math.sin(angle);
	const strips = Math.min(256, Math.max(8, Math.ceil(width / Math.min(freeSight.dx, freeSight.dy))));
	const step = width / strips;
	const quads = [];
	for (let i = 0; i < strips; i++) {
		const across = (i + .5) * step - width / 2;
		const start = [origin[0] - dy * across, origin[1] + dx * across];
		let distance = length;
		for (const edge of edges) distance = Math.min(distance, intersection(start, dx, dy, edge));
		distance = traceFree(freeSight, start, dx, dy, distance);
		if (distance <= 0) continue;
		const offsetX = dy * step / 2, offsetY = dx * step / 2;
		const [x, y] = start;
		const endX = x + dx * distance, endY = y + dy * distance;
		quads.push([
			x + offsetX,
			y - offsetY,
			x - offsetX,
			y + offsetY,
			endX - offsetX,
			endY + offsetY,
			endX + offsetX,
			endY - offsetY
		]);
	}
	return quads;
}
function resolveOrigin(light, positions) {
	return light.characterId ? positions.find((p) => p.character_id === light.characterId)?.position : light.position;
}
function roomVisibility(status) {
	if (status === "explored") return "sharp";
	if (status === "unexplored") return "blur";
	return "black";
}
function canMove(geometry, origin, destination) {
	if (isBlocked(geometry, destination, "movement")) return false;
	if (!origin) return true;
	const dx = destination[0] - origin[0], dy = destination[1] - origin[1];
	const distance = Math.hypot(dx, dy);
	return !distance || blockers(geometry, "movement").every((edge) => intersection(origin, dx / distance, dy / distance, edge) > distance);
}
function directionalReach(light) {
	if (light.type !== "solljus" && light.type !== "manljus") return light.range;
	if (!light.height || !light.inclination) return light.range;
	return Math.min(light.range, light.height / Math.tan(light.inclination * Math.PI / 180));
}
function mapDistanceMeters(start, end, pixelsPerMeter) {
	return Math.hypot(end[0] - start[0], end[1] - start[1]) / pixelsPerMeter;
}
//#endregion
//#region features/map/polygon-edit-geometry.js
function areaPoints(area) {
	const data = area?.shape_data;
	if (area?.shape_type === "rect" && data) {
		const [x, y, width, height] = [
			data.x,
			data.y,
			data.width,
			data.height
		].map(Number);
		if (![
			x,
			y,
			width,
			height
		].every(Number.isFinite)) return [];
		return [
			[x, y],
			[x + width, y],
			[x + width, y + height],
			[x, y + height]
		];
	}
	if (!Array.isArray(data?.points) || !data.points.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => v != null && Number.isFinite(Number(v))))) return [];
	const points = data.points.map(([x, y]) => [Number(x), Number(y)]);
	if (points.length > 3 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]) points.pop();
	return points;
}
function mapPointer(event, svg) {
	const inverse = svg.getScreenCTM()?.inverse();
	if (!inverse) return null;
	const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
	return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}
function mapScreenScale(svg) {
	const matrix = svg.getScreenCTM();
	return matrix ? {
		scaleX: Math.hypot(matrix.a, matrix.b),
		scaleY: Math.hypot(matrix.c, matrix.d)
	} : {
		scaleX: 1,
		scaleY: 1
	};
}
function precision(a, b) {
	return 8 * Number.EPSILON * Math.max(1, Math.abs(a[0]), Math.abs(a[1]), Math.abs(b[0]), Math.abs(b[1]));
}
function samePoint(a, b) {
	const epsilon = precision(a, b);
	return Math.abs(a[0] - b[0]) <= epsilon && Math.abs(a[1] - b[1]) <= epsilon;
}
function side(a, b, p) {
	const dx = b[0] - a[0], dy = b[1] - a[1];
	const cross = dx * (p[1] - a[1]) - dy * (p[0] - a[0]);
	const error = Math.max(precision(a, b), precision(a, p)) * (Math.abs(dx) + Math.abs(dy));
	return Math.abs(cross) <= error ? 0 : Math.sign(cross);
}
function onSegment(point, a, b) {
	const epsilon = precision(a, b);
	return point[0] >= Math.min(a[0], b[0]) - epsilon && point[0] <= Math.max(a[0], b[0]) + epsilon && point[1] >= Math.min(a[1], b[1]) - epsilon && point[1] <= Math.max(a[1], b[1]) + epsilon && side(a, b, point) === 0;
}
function sortedInteriorVertices(a, b, candidates) {
	const interior = candidates.filter((p) => !samePoint(p, a) && !samePoint(p, b) && onSegment(p, a, b));
	const axis = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
	interior.sort((p, q) => (p[axis] - q[axis]) * Math.sign(b[axis] - a[axis]));
	return interior.filter((p, index) => index === 0 || !samePoint(p, interior[index - 1]));
}
function signedArea(points) {
	let twiceArea = 0;
	for (let i = 1; i < points.length - 1; i++) {
		const a = points[i], b = points[i + 1], origin = points[0];
		twiceArea += (a[0] - origin[0]) * (b[1] - origin[1]) - (b[0] - origin[0]) * (a[1] - origin[1]);
	}
	return twiceArea / 2;
}
function crosses(a, b, c, d) {
	return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
function validPolygon(points) {
	if (!Array.isArray(points) || points.length < 3 || !points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return false;
	const edges = segments(points);
	if (!signedArea(points)) return false;
	for (let i = 0; i < edges.length; i++) {
		const [a, b] = edges[i], next = points[(i + 2) % points.length];
		if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7 || onSegment(next, a, b) || onSegment(a, b, next)) return false;
		for (let j = i + 2; j < edges.length; j++) {
			if (i === 0 && j === edges.length - 1) continue;
			const [c, d] = edges[j];
			if (crosses(a, b, c, d) || onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d)) return false;
		}
	}
	return true;
}
function bounds(points) {
	let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
	for (const [x, y] of points) {
		left = Math.min(left, x);
		right = Math.max(right, x);
		top = Math.min(top, y);
		bottom = Math.max(bottom, y);
	}
	return {
		left,
		right,
		top,
		bottom
	};
}
function boundaryInside(points, other, otherEdges) {
	const strictInside = (p) => !otherEdges.some(([a, b]) => onSegment(p, a, b)) && contains(other, p);
	if (points.some(strictInside)) return true;
	for (const [a, b] of segments(points)) {
		const interiorStops = sortedInteriorVertices(a, b, other);
		let previous = a;
		for (const next of [...interiorStops, b]) {
			if (strictInside([(previous[0] + next[0]) / 2, (previous[1] + next[1]) / 2])) return true;
			previous = next;
		}
	}
	return false;
}
function polygonsOverlap(a, b) {
	if (a.length < 3 || b.length < 3) return false;
	const first = bounds(a), second = bounds(b);
	if (first.right <= second.left || second.right <= first.left || first.bottom <= second.top || second.bottom <= first.top) return false;
	const aEdges = segments(a), bEdges = segments(b);
	const winding = Math.sign(signedArea(a) * signedArea(b));
	for (const [p, q] of aEdges) for (const [r, s] of bEdges) {
		if (crosses(p, q, r, s)) return true;
		if (side(p, q, r) !== 0 || side(p, q, s) !== 0) continue;
		const axis = Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]) ? 0 : 1;
		if (Math.min(Math.max(p[axis], q[axis]), Math.max(r[axis], s[axis])) - Math.max(Math.min(p[axis], q[axis]), Math.min(r[axis], s[axis])) > precision(p, q) && (q[axis] - p[axis]) * (s[axis] - r[axis]) * winding > 0) return true;
	}
	return boundaryInside(a, b, bEdges) || boundaryInside(b, a, aEdges);
}
function project(point, a, b, scaleX, scaleY) {
	const dx = (b[0] - a[0]) * scaleX, dy = (b[1] - a[1]) * scaleY;
	const lengthSquared = dx * dx + dy * dy;
	const t = lengthSquared ? Math.max(0, Math.min(1, ((point[0] - a[0]) * scaleX * dx + (point[1] - a[1]) * scaleY * dy) / lengthSquared)) : 0;
	const target = t === 0 ? a : t === 1 ? b : [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
	return {
		t,
		point: target.slice(),
		distance: Math.hypot((point[0] - target[0]) * scaleX, (point[1] - target[1]) * scaleY)
	};
}
function nearestEdge(point, points, { scaleX = 1, scaleY = 1, closed = true, excludePoint } = {}) {
	let nearest = null;
	const count = closed ? points.length : points.length - 1;
	for (let index = 0; index < count; index++) {
		const a = points[index], b = points[(index + 1) % points.length];
		if (excludePoint && onSegment(excludePoint, a, b)) continue;
		const candidate = project(point, a, b, scaleX, scaleY);
		if (!nearest || candidate.distance < nearest.distance) nearest = {
			index,
			...candidate
		};
	}
	return nearest;
}
function snapPoint(point, shapes, { scaleX = 1, scaleY = 1, tolerance = 14, excludePoint, excludeIds } = {}) {
	let best = null;
	for (const shape of shapes) for (let index = 0; index < shape.points.length; index++) {
		const target = shape.points[index];
		if (excludePoint && (!excludeIds || excludeIds.has(shape.id)) && samePoint(target, excludePoint)) continue;
		const distance = Math.hypot((point[0] - target[0]) * scaleX, (point[1] - target[1]) * scaleY);
		if (distance <= tolerance && (!best || distance < best.distance)) best = {
			kind: "vertex",
			id: shape.id,
			index,
			point: target.slice(),
			distance
		};
	}
	if (best) return best;
	for (const shape of shapes) {
		const edge = nearestEdge(point, shape.points, {
			scaleX,
			scaleY,
			closed: shape.closed !== false,
			excludePoint: !excludeIds || excludeIds.has(shape.id) ? excludePoint : void 0
		});
		if (edge && edge.distance <= tolerance && (!best || edge.distance < best.distance)) best = {
			kind: "edge",
			id: shape.id,
			...edge
		};
	}
	return best;
}
function hitPolygons(point, shapes, { scaleX = 1, scaleY = 1, tolerance = 0 } = {}) {
	return shapes.filter((shape) => {
		if (shape.closed === false || shape.points.length < 3) return false;
		if (contains(shape.points, point)) return true;
		if (!tolerance) return shape.points.some((a, i) => onSegment(point, a, shape.points[(i + 1) % shape.points.length]));
		return nearestEdge(point, shape.points, {
			scaleX,
			scaleY
		})?.distance <= tolerance;
	}).map((shape) => shape.id).reverse();
}
function insertSharedVertex(shapes, point) {
	const changes = [];
	for (const { id, points } of shapes) {
		if (points.some((p) => samePoint(p, point))) continue;
		const index = points.findIndex((p, i) => onSegment(point, p, points[(i + 1) % points.length]));
		if (index >= 0) changes.push({
			id,
			points: [
				...points.slice(0, index + 1),
				point.slice(),
				...points.slice(index + 1)
			]
		});
	}
	return changes;
}
function prepareVertexMove(shapes, origin) {
	const affected = shapes.filter(({ points }) => points.some((a, i) => onSegment(origin, a, points[(i + 1) % points.length])));
	const updated = new Map(insertSharedVertex(affected, origin).map((change) => [change.id, change.points]));
	const allVertices = shapes.flatMap((shape) => shape.points);
	return affected.map((shape) => {
		const points = updated.get(shape.id) || shape.points;
		const result = [];
		for (const [a, b] of segments(points)) {
			result.push(a);
			if (!samePoint(a, origin) && !samePoint(b, origin)) continue;
			result.push(...sortedInteriorVertices(a, b, allVertices));
		}
		return {
			id: shape.id,
			points: result,
			index: result.findIndex((p) => samePoint(p, origin))
		};
	});
}
function movePreparedVertices(prepared, destination) {
	return prepared.map(({ id, points, index }) => {
		const next = points.slice();
		next[index] = destination.slice();
		return {
			id,
			points: next
		};
	});
}
function vertexNeighbours(points, index) {
	return [points[(index + points.length - 1) % points.length], points[(index + 1) % points.length]];
}
var exactPoint = (a, b) => a[0] === b[0] && a[1] === b[1];
function planVertexRemoval(shapes, id, index) {
	const refused = (reason) => ({
		changes: [],
		reason,
		straightensSharedBoundary: false
	});
	const origin = shapes.find((shape) => shape.id === id)?.points[index];
	if (!origin || !Number.isInteger(index)) return refused("invalid");
	const touched = prepareVertexMove(shapes, origin);
	if (touched.length > 2) return refused("junction");
	const sides = touched.map((node) => {
		const original = shapes.find((shape) => shape.id === node.id).points;
		const stored = original.findIndex((p) => samePoint(p, origin));
		const [before, after] = vertexNeighbours(node.points, node.index);
		return {
			id: node.id,
			original,
			stored,
			before,
			after,
			straight: onSegment(stored < 0 ? origin : original[stored], before, after)
		};
	});
	if (sides.some((side) => side.stored >= 0 && side.original.length <= 3)) return refused("minimum");
	const straight = sides.every((wall) => wall.straight);
	const shared = sides.length === 2;
	if (shared) {
		const [a, b] = sides;
		if (straight) {
			if (side(a.before, a.after, b.before) !== 0 || side(a.before, a.after, b.after) !== 0) return refused("junction");
		} else if (!(exactPoint(a.before, b.after) && exactPoint(a.after, b.before) || exactPoint(a.before, b.before) && exactPoint(a.after, b.after)) || sides.some((wall) => wall.stored < 0 || !exactPoint(wall.original[wall.stored], origin))) return refused("junction");
	}
	const changes = [];
	for (const wall of sides) {
		if (wall.stored < 0) continue;
		const { original, stored } = wall;
		const replacement = [];
		if (!straight) {
			const [previous, next] = vertexNeighbours(original, stored);
			if (!exactPoint(previous, wall.before)) replacement.push(wall.before);
			if (!exactPoint(next, wall.after)) replacement.push(wall.after);
		}
		const points = [
			...original.slice(0, stored),
			...replacement,
			...original.slice(stored + 1)
		];
		if (!validPolygon(points) || Math.sign(signedArea(points)) !== Math.sign(signedArea(original))) return refused("invalid");
		changes.push({
			id: wall.id,
			points
		});
	}
	const updated = new Map(changes.map((change) => [change.id, change.points]));
	if (changes.some((change) => shapes.some((other) => other.id !== change.id && polygonsOverlap(change.points, updated.get(other.id) ?? other.points)))) return refused("invalid");
	return {
		changes,
		reason: null,
		straightensSharedBoundary: shared && !straight
	};
}
//#endregion
//#region features/map/polygon-topology.js
var eq = (a, b) => a[0] === b[0] && a[1] === b[1];
var key = (point) => point.join(",");
var edgeKey = (a, b) => [key(a), key(b)].sort().join("|");
function lowerBoundX(points, x) {
	let low = 0;
	let high = points.length;
	while (low < high) {
		const mid = Math.floor((low + high) / 2);
		if (points[mid][0] < x) low = mid + 1;
		else high = mid;
	}
	return low;
}
function splitPolygons(polygons) {
	const unique = /* @__PURE__ */ new Map();
	for (const polygon of polygons) for (const point of polygon) unique.set(key(point), point);
	const vertices = [...unique.values()].sort((a, b) => a[0] - b[0]);
	return polygons.map((polygon) => {
		const result = [];
		for (let i = 0; i < polygon.length; i++) {
			const a = polygon[i], b = polygon[(i + 1) % polygon.length];
			if (eq(a, b)) continue;
			const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
			const minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]);
			const candidates = [];
			for (let j = lowerBoundX(vertices, minX); j < vertices.length && vertices[j][0] <= maxX; j++) {
				const point = vertices[j];
				if (point[1] >= minY && point[1] <= maxY) candidates.push(point);
			}
			result.push(a.slice());
			for (const point of sortedInteriorVertices(a, b, candidates)) result.push(point.slice());
		}
		return result;
	});
}
function buildFaceGraph(polygons) {
	const vertices = /* @__PURE__ */ new Map();
	const halfEdges = [];
	function vertex(point) {
		const id = key(point);
		if (!vertices.has(id)) vertices.set(id, {
			point,
			neighbors: /* @__PURE__ */ new Map()
		});
		return vertices.get(id);
	}
	function edge(from, to) {
		if (!from.neighbors.has(to)) {
			const a = {
				from,
				to
			}, b = {
				from: to,
				to: from,
				twin: a
			};
			a.twin = b;
			from.neighbors.set(to, a);
			to.neighbors.set(from, b);
			halfEdges.push(a, b);
		}
		return from.neighbors.get(to);
	}
	for (const polygon of polygons) {
		const positive = signedArea(polygon) > 0;
		for (let i = 0; i < polygon.length; i++) {
			const a = vertex(polygon[i]), b = vertex(polygon[(i + 1) % polygon.length]);
			if (a !== b) (positive ? edge(a, b) : edge(b, a)).occupied = true;
		}
	}
	for (const node of vertices.values()) {
		const angle = (edge) => Math.atan2(edge.to.point[1] - node.point[1], edge.to.point[0] - node.point[0]);
		const outgoing = [...node.neighbors.values()].sort((a, b) => angle(a) - angle(b));
		for (let i = 0; i < outgoing.length; i++) outgoing[i].twin.next = outgoing[(i + outgoing.length - 1) % outgoing.length];
	}
	return halfEdges;
}
function findHoles(polygons) {
	const shapes = splitPolygons(polygons.filter((polygon) => polygon.length >= 3));
	const halfEdges = buildFaceGraph(shapes);
	const holes = [];
	for (const start of halfEdges) {
		if (start.visited) continue;
		const points = [];
		let occupied = false;
		let edge = start;
		do {
			edge.visited = true;
			points.push(edge.from.point);
			occupied ||= Boolean(edge.occupied);
			edge = edge.next;
		} while (edge !== start);
		if (occupied) continue;
		const faceArea = signedArea(points);
		if (faceArea <= 0 || !validPolygon(points)) continue;
		if (shapes.some((shape) => polygonsOverlap(points, shape))) continue;
		holes.push({
			points,
			area: faceArea
		});
	}
	return holes.sort((a, b) => a.area - b.area);
}
function jointBoundary(polygon, hole) {
	const [room, gap] = splitPolygons([polygon, hole]).map((ring) => signedArea(ring) < 0 ? ring.reverse() : ring);
	const boundary = /* @__PURE__ */ new Map();
	let sharedLength = 0;
	let opposite = true;
	for (const ring of [room, gap]) for (let i = 0; i < ring.length; i++) {
		const from = ring[i], to = ring[(i + 1) % ring.length];
		const id = edgeKey(from, to), previous = boundary.get(id);
		if (!previous) {
			boundary.set(id, {
				from,
				to
			});
			continue;
		}
		sharedLength += Math.hypot(to[0] - from[0], to[1] - from[1]);
		if (!eq(previous.from, to) || !eq(previous.to, from)) opposite = false;
		boundary.delete(id);
	}
	return {
		edges: boundary.values(),
		opposite,
		sharedLength
	};
}
function joinedRing(polygon, hole, joint) {
	if (!joint.sharedLength || !joint.opposite) return null;
	const outgoing = /* @__PURE__ */ new Map();
	for (const edge of joint.edges) {
		const id = key(edge.from);
		if (outgoing.has(id)) return null;
		outgoing.set(id, edge);
	}
	const start = polygon.find((point) => outgoing.has(key(point))) ?? outgoing.values().next().value?.from;
	if (!start) return null;
	const result = [];
	let current = start;
	do {
		const id = key(current), next = outgoing.get(id);
		if (!next) return null;
		outgoing.delete(id);
		result.push(current.slice());
		current = next.to;
	} while (!eq(current, start));
	if (outgoing.size || !validPolygon(result)) return null;
	const expected = Math.abs(signedArea(polygon)) + Math.abs(signedArea(hole));
	const tolerance = 32 * Number.EPSILON * result.length * expected;
	if (Math.abs(signedArea(result) - expected) > tolerance) return null;
	return signedArea(polygon) < 0 ? [result[0], ...result.slice(1).reverse()] : result;
}
function gapRepairCandidates(shapes, hole) {
	if (!validPolygon(hole) || shapes.some((shape) => polygonsOverlap(shape.points, hole))) return [];
	const choices = [];
	for (const room of shapes) {
		const joint = jointBoundary(room.points, hole);
		if (!joint.sharedLength || !validPolygon(room.points)) continue;
		const points = joinedRing(room.points, hole, joint);
		if (!points || shapes.some((other) => other.id !== room.id && polygonsOverlap(points, other.points))) continue;
		choices.push({
			id: room.id,
			points,
			sharedLength: joint.sharedLength
		});
	}
	return choices.sort((a, b) => b.sharedLength - a.sharedLength);
}
//#endregion
//#region features/map/polygon-edge-gap.js
var MIN_ALIGNMENT = Math.cos(Math.PI / 6);
function selectedEdge(shapes, selection) {
	const shape = shapes.find((room) => room.id === selection?.id);
	const index = selection?.index;
	if (!shape || !Number.isInteger(index) || index < 0 || index >= shape.points.length || !validPolygon(shape.points)) return null;
	const a = shape.points[index], b = shape.points[(index + 1) % shape.points.length];
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const dx = (b[0] - a[0]) / length, dy = (b[1] - a[1]) / length;
	const winding = Math.sign(signedArea(shape.points));
	return {
		shape,
		a,
		b,
		index,
		length,
		dx,
		dy,
		along: (p) => (p[0] - a[0]) * dx + (p[1] - a[1]) * dy,
		outward: (p) => winding * ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx)
	};
}
function atStation(edge, station, start, end, epsilon) {
	if (Math.abs(station - start) <= epsilon) return edge.a;
	if (Math.abs(station - end) <= epsilon) return edge.b;
	const t = (station - start) / (end - start);
	return [edge.a[0] + t * (edge.b[0] - edge.a[0]), edge.a[1] + t * (edge.b[1] - edge.a[1])];
}
function ring(points) {
	const same = (a, b) => a[0] === b[0] && a[1] === b[1];
	const output = points.filter((p, i) => !i || !same(points[i - 1], p));
	if (output.length > 1 && same(output[0], output.at(-1))) output.pop();
	return output;
}
function edgeGapRepair(shapes, source, target) {
	if (source?.id === target?.id) return null;
	const from = selectedEdge(shapes, source), to = selectedEdge(shapes, target);
	if (!from || !to || Math.abs(from.dx * to.dx + from.dy * to.dy) < MIN_ALIGNMENT) return null;
	const start = from.along(to.a), end = from.along(to.b);
	const lo = Math.max(0, Math.min(start, end)), hi = Math.min(from.length, Math.max(start, end));
	if (hi <= lo) return null;
	const epsilon = 16 * Number.EPSILON * Math.max(1, from.length, to.length, ...[
		...from.a,
		...from.b,
		...to.a,
		...to.b
	].map(Math.abs));
	const a = atStation(from, lo, 0, from.length, epsilon), b = atStation(from, hi, 0, from.length, epsilon);
	const c = atStation(to, lo, start, end, epsilon), d = atStation(to, hi, start, end, epsilon);
	const depths = [from.outward(c), from.outward(d)];
	if (Math.min(...depths, to.outward(a), to.outward(b)) < -epsilon) return null;
	if (Math.max(...depths) * 2 > hi - lo + epsilon) return null;
	const patch = ring([
		a,
		c,
		d,
		b
	]);
	if (!validPolygon(patch) || shapes.some((shape) => polygonsOverlap(patch, shape.points))) return null;
	const original = from.shape.points;
	const points = ring([
		...original.slice(0, from.index + 1),
		...patch,
		...original.slice(from.index + 1)
	]);
	if (!validPolygon(points) || shapes.some((shape) => shape.id !== source.id && polygonsOverlap(points, shape.points))) return null;
	return {
		id: from.shape.id,
		points,
		patch,
		targetId: to.shape.id
	};
}
//#endregion
//#region features/map/polygon-studio-overlay.js
var ns$1 = "http://www.w3.org/2000/svg";
function node$2(tag, attrs = {}) {
	const element = document.createElementNS(ns$1, tag);
	for (const [attr, value] of Object.entries(attrs)) element.setAttribute(attr, value);
	return element;
}
var coords = (points) => points.map((p) => p.join(",")).join(" ");
var equalPoint = (a, b) => a[0] === b[0] && a[1] === b[1];
function createPolygonOverlay({ svg, map, getAreas, getWalls = () => [], isActive, isVisible = () => true, onSelect = () => {}, onChange = () => {}, onNotice = () => {}, onCreate, onGeometry, confirmBoundaryRemoval }) {
	const events = new AbortController();
	const options = { signal: events.signal };
	const layer = node$2("g", { id: "mapAreaRoomLayer" });
	const rooms = node$2("g"), handles = node$2("g"), gapLayer = node$2("g", { "pointer-events": "none" });
	const preview = node$2("g", { "pointer-events": "none" });
	const roomNodes = /* @__PURE__ */ new Map();
	layer.append(rooms, gapLayer, handles, preview);
	svg.prepend(layer);
	let mode = "select", selectedId = null, vertexIndex = null, candidateIds = [];
	let draft = [], gap = null, drag = null, pointerStart = null, hover = null;
	let repairOptions = [], repair = null, choosingEdges = false, sourceEdge = null, targetEdge = null;
	let previousAreas, shapes = [], gaps, busy = false, disposed = false;
	let suppressClick = false;
	let affectedIds = [];
	const selected = () => shapes.find((shape) => shape.id === selectedId);
	const state = () => ({
		mode,
		selectedId,
		vertexIndex,
		candidateIds: [...candidateIds],
		affectedIds: [...affectedIds],
		gapSelected: !!gap,
		gapTargetId: repair?.id ?? null,
		gapTargetIds: repairOptions.map((option) => option.id),
		choosingEdges,
		sourceId: sourceEdge?.id,
		targetId: targetEdge?.id,
		draftCount: draft.length,
		canFinish: !busy && (mode === "draw" ? draft.length >= 3 : !!repair),
		pending: busy || !!drag || !!sourceEdge || !!gap || !!draft.length,
		dragging: !!drag
	});
	function changed() {
		if (!disposed) onChange(state());
	}
	function refreshShapes() {
		const areas = getAreas();
		if (previousAreas === areas) return;
		const oldVertex = selected()?.points[vertexIndex];
		previousAreas = areas;
		shapes = areas.map((area) => ({
			id: area.id,
			points: areaPoints(area)
		}));
		gaps = void 0;
		clearGap();
		if (oldVertex && (!selected()?.points[vertexIndex] || !equalPoint(oldVertex, selected().points[vertexIndex]))) {
			vertexIndex = null;
			affectedIds = [];
		}
		if (selectedId && !selected()) {
			selectedId = null;
			vertexIndex = null;
			candidateIds = [];
			affectedIds = [];
		}
	}
	function marker(group, point, size, scale, attrs) {
		const circle = node$2("ellipse", {
			cx: point[0],
			cy: point[1],
			rx: size / scale.scaleX,
			ry: size / scale.scaleY,
			"vector-effect": "non-scaling-stroke",
			...attrs
		});
		group.append(circle);
		return circle;
	}
	function paintRooms() {
		const active = isActive(), highlighted = repair?.id ?? sourceEdge?.id ?? selectedId;
		const remaining = new Set(roomNodes.keys());
		for (const shape of shapes) {
			remaining.delete(shape.id);
			let polygon = roomNodes.get(shape.id);
			if (!polygon) {
				polygon = node$2("polygon", { "data-area-id": shape.id });
				roomNodes.set(shape.id, polygon);
				rooms.append(polygon);
			}
			const points = coords(shape.points);
			if (polygon.getAttribute("points") !== points) polygon.setAttribute("points", points);
			polygon.setAttribute("class", ["map-editor-zone", !active ? "reference" : shape.id === highlighted ? "selected" : affectedIds.includes(shape.id) ? "studio-neighbour" : ""].join(" "));
		}
		for (const id of remaining) {
			roomNodes.get(id).remove();
			roomNodes.delete(id);
		}
		if (active && roomNodes.has(highlighted)) rooms.append(roomNodes.get(highlighted));
	}
	function paintHandles(points = selected()?.points, selectedIndex = vertexIndex) {
		if (!isActive() || !points || !["edit", "select"].includes(mode)) {
			handles.replaceChildren();
			return;
		}
		const scale = mapScreenScale(svg);
		while (handles.childElementCount > points.length) handles.lastElementChild.remove();
		points.forEach((point, index) => {
			const active = index === selectedIndex, size = active ? 6 : mode === "edit" ? 5 : 3;
			let glyph = handles.children[index];
			if (!glyph) glyph = marker(handles, point, size, scale, {
				"data-vertex-index": index,
				style: "pointer-events:none"
			});
			const attrs = {
				cx: point[0],
				cy: point[1],
				rx: size / scale.scaleX,
				ry: size / scale.scaleY,
				class: "map-editor-vertex" + (active ? " active" : "")
			};
			for (const [key, value] of Object.entries(attrs)) if (glyph.getAttribute(key) !== String(value)) glyph.setAttribute(key, value);
		});
	}
	function paintGaps() {
		gapLayer.replaceChildren();
		if (!isActive() || mode !== "fill") return;
		if (repair) gapLayer.append(node$2("polygon", {
			"data-gap-repair-id": repair.id,
			points: coords(repair.points),
			fill: "#ffd36a36",
			stroke: "#ffd36a",
			"stroke-width": 3,
			"vector-effect": "non-scaling-stroke"
		}));
		if (choosingEdges) for (const [edge, name] of [[sourceEdge, "source"], [targetEdge, "target"]]) {
			if (!edge) continue;
			const points = shapes.find((s) => s.id === edge.id).points;
			gapLayer.append(node$2("polyline", {
				["data-seam-" + name]: edge.id,
				points: coords([points[edge.index], points[(edge.index + 1) % points.length]]),
				stroke: name === "source" ? "#ffd36a" : "#def9ff",
				"stroke-width": 5,
				"vector-effect": "non-scaling-stroke"
			}));
		}
		else gaps ??= findHoles(shapes.map((shape) => shape.points));
		const visibleGaps = choosingEdges ? gap ? [gap] : [] : gaps;
		for (const [index, hole] of visibleGaps.entries()) {
			const active = hole === gap;
			const candidate = node$2("polygon", {
				points: coords(hole.points),
				"data-gap-candidate": index,
				"vector-effect": "non-scaling-stroke",
				fill: active ? "#28e7f0ab" : "#2bcde044",
				stroke: active ? "#72fbff" : "#38bac3",
				"stroke-width": active ? 5 : 3,
				opacity: gap && !active ? .18 : 1
			});
			if (active) candidate.dataset.gapPreview = "";
			gapLayer.append(candidate);
		}
	}
	function paintPreview() {
		preview.replaceChildren();
		if (!isActive()) return;
		const scale = mapScreenScale(svg);
		if (mode === "draw" && draft.length) {
			const line = hover ? [...draft, hover.point] : draft;
			preview.append(node$2(line.length > 2 ? "polygon" : "polyline", {
				class: "map-editor-draft",
				points: coords(line)
			}));
			draft.forEach((point, index) => marker(preview, point, index ? 3.5 : 6, scale, {
				class: "map-editor-point",
				"data-draft-vertex": index
			}));
		}
		if (hover?.snap) {
			if (hover.snap.kind === "edge") {
				const { id, index } = hover.snap;
				const points = id === "draft" ? draft : (shapes.find((s) => s.id === id) ?? getWalls().find((w) => w.id === id))?.points;
				if (points?.[index]) preview.append(node$2("polyline", {
					points: coords([points[index], points[(index + 1) % points.length]]),
					fill: "none",
					stroke: "#45f3dc",
					"stroke-width": 3,
					"vector-effect": "non-scaling-stroke"
				}));
			}
			marker(preview, hover.point, 9, scale, {
				fill: "none",
				stroke: "#45f3dc",
				"stroke-width": 3,
				"data-snap-kind": hover.snap.kind
			});
			marker(preview, hover.point, 2.2, scale, { fill: "#45f3dc" });
		}
	}
	function render() {
		if (disposed) return;
		refreshShapes();
		layer.style.display = isVisible() ? "" : "none";
		layer.style.pointerEvents = isActive() ? "auto" : "none";
		layer.dataset.polygonTool = mode;
		paintRooms();
		paintGaps();
		paintHandles();
		if (drag?.changes.length) paintDrag();
		paintPreview();
	}
	function paintDrag() {
		for (const { id, points } of drag.changes) {
			roomNodes.get(id)?.setAttribute("points", coords(points));
			if (id === selectedId) paintHandles(points, drag.prepared.find((item) => item.id === id)?.index);
		}
	}
	function releaseDrag() {
		if (!drag) return;
		const pointerId = drag.pointerId;
		drag = null;
		if (svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
	}
	function clearGap() {
		gap = null;
		repairOptions = [];
		repair = null;
		choosingEdges = false;
		sourceEdge = targetEdge = null;
	}
	function setGapTarget(id) {
		if (busy || !isActive() || !gap || mode !== "fill" || choosingEdges) return;
		const option = repairOptions.find((candidate) => candidate.id === id);
		if (!option) return;
		repair = option;
		paintRooms();
		paintGaps();
		changed();
	}
	function startEdgeRepair() {
		if (busy || !isActive() || mode !== "fill") return;
		const start = !choosingEdges;
		clearGap();
		choosingEdges = start;
		onNotice("");
		render();
		changed();
	}
	function clearPreview() {
		releaseDrag();
		draft = [];
		clearGap();
		hover = null;
		pointerStart = null;
		affectedIds = [];
		vertexIndex = null;
	}
	function setMode(next) {
		if (busy || ![
			"select",
			"edit",
			"draw",
			"fill"
		].includes(next)) return;
		clearPreview();
		candidateIds = [];
		mode = next;
		onNotice("");
		render();
		changed();
	}
	function select(id, candidates = []) {
		if (busy || drag) return;
		refreshShapes();
		selectedId = shapes.some((shape) => shape.id === id) ? id : null;
		candidateIds = candidates;
		vertexIndex = null;
		affectedIds = [];
		hover = null;
		onSelect(selectedId, candidateIds);
		render();
		changed();
	}
	function cancel() {
		if (busy) return;
		if (drag) suppressClick = true;
		clearPreview();
		onNotice("");
		render();
		changed();
	}
	function invalid(changes, adding = false) {
		const proposed = new Map(changes.map((change) => [change.id, change.points]));
		const all = adding ? [...shapes, ...changes] : shapes;
		return changes.some(({ id, points }) => !validPolygon(points) || all.some((other) => other.id !== id && polygonsOverlap(points, proposed.get(other.id) ?? other.points)));
	}
	async function persist(changes, operation) {
		if (!changes.length || busy) return false;
		if (invalid(changes)) {
			onNotice("Punktändringen skulle ge en ogiltig polygon eller en överlappning.");
			return false;
		}
		busy = true;
		changed();
		try {
			return await onGeometry(changes, operation);
		} catch (error) {
			onNotice(error.message);
			return false;
		} finally {
			busy = false;
			render();
			changed();
		}
	}
	async function finish() {
		refreshShapes();
		if (!isActive() || busy || !state().canFinish) {
			render();
			changed();
			return false;
		}
		if (mode === "fill") {
			const { id, points } = repair;
			if (!await persist([{
				id,
				points
			}], "repair") || disposed) return false;
			clearPreview();
			select(id);
			return true;
		}
		const points = draft;
		if (invalid([{
			id: Symbol(),
			points
		}], true)) {
			onNotice("Kontrollera hörnen. Polygonen korsar sig själv, saknar yta eller överlappar ett rum.");
			return false;
		}
		busy = true;
		changed();
		try {
			const id = await onCreate(points.map((p) => p.slice()));
			if (!id || disposed) return false;
			busy = false;
			clearPreview();
			mode = "edit";
			select(id);
			return true;
		} catch (error) {
			onNotice(error.message);
			return false;
		} finally {
			busy = false;
			render();
			changed();
		}
	}
	function popPoint() {
		if (busy || !isActive() || mode !== "draw" || !draft.length) return false;
		draft.pop();
		hover = null;
		paintPreview();
		changed();
		return true;
	}
	function snapAt(point, excludePoint) {
		const targets = [...shapes, ...getWalls()];
		if (mode === "draw" && draft.length) targets.push({
			id: "draft",
			closed: false,
			points: draft
		});
		const snap = snapPoint(point, targets, {
			...mapScreenScale(svg),
			tolerance: 13,
			excludePoint,
			excludeIds: drag?.movingIds
		});
		return {
			point: snap?.point ?? point,
			snap
		};
	}
	function localPoint(event, clamp = false) {
		const point = mapPointer(event, svg);
		if (!point) return null;
		if (clamp) return [Math.max(0, Math.min(map.width, point[0])), Math.max(0, Math.min(map.height, point[1]))];
		return point[0] >= 0 && point[1] >= 0 && point[0] <= map.width && point[1] <= map.height ? point : null;
	}
	function nearestHandle(point, points, scale, radius) {
		let index = null, distance = radius;
		points.forEach(([x, y], i) => {
			const d = Math.hypot((point[0] - x) * scale.scaleX, (point[1] - y) * scale.scaleY);
			if (d <= distance) {
				distance = d;
				index = i;
			}
		});
		return index;
	}
	function selectAt(point) {
		const ids = hitPolygons(point, shapes, {
			...mapScreenScale(svg),
			tolerance: 3
		});
		select(ids[ids.length === candidateIds.length && ids.every((id, i) => id === candidateIds[i]) && ids.length ? (ids.indexOf(selectedId) + 1) % ids.length : 0] ?? null, ids);
	}
	function pickSeamEdge(point, touch) {
		const eligible = shapes.filter((shape) => shape.id !== sourceEdge?.id && shape.points.length >= 3);
		const scale = mapScreenScale(svg), inside = new Set(hitPolygons(point, eligible, scale));
		const edge = eligible.map((shape) => ({
			id: shape.id,
			...nearestEdge(point, shape.points, scale)
		})).filter((edge) => edge.distance <= (touch ? 20 : 12)).sort((a, b) => Number(inside.has(b.id)) - Number(inside.has(a.id)) || a.distance - Number(a.id === selectedId) - b.distance + Number(b.id === selectedId))[0];
		repair = null;
		gap = null;
		targetEdge = null;
		if (!edge) onNotice(sourceEdge ? "Klicka närmare grannrummets motstående kant." : "Klicka närmare kanten på rummet som ska utökas.");
		else if (!sourceEdge) {
			sourceEdge = edge;
			onNotice("");
		} else {
			targetEdge = edge;
			repair = edgeGapRepair(shapes, sourceEdge, targetEdge);
			if (repair) gap = { points: repair.patch };
			onNotice(repair ? "" : "De två kanterna kan inte bilda en smal, fri glipa. Välj en annan motstående kant.");
		}
		paintRooms();
		paintGaps();
		changed();
	}
	async function insert(point, radius) {
		const shape = selected();
		if (!shape) return false;
		const edge = nearestEdge(point, shape.points, mapScreenScale(svg));
		if (!edge || edge.distance > radius) return false;
		const changes = insertSharedVertex(shapes, edge.point);
		if (changes.length && await persist(changes)) {
			select(shape.id);
			vertexIndex = selected()?.points.findIndex((p) => equalPoint(p, edge.point)) ?? null;
			if (vertexIndex === -1) vertexIndex = null;
			affectedIds = changes.map((change) => change.id);
			render();
			changed();
		}
		return true;
	}
	async function removeVertex() {
		if (busy || mode !== "edit" || vertexIndex === null || !isActive()) return false;
		refreshShapes();
		if (vertexIndex === null) {
			render();
			changed();
			return false;
		}
		const plan = planVertexRemoval(shapes, selectedId, vertexIndex);
		if (!plan.changes.length) {
			onNotice({
				minimum: "Varje berört rum behöver minst tre punkter.",
				junction: "Punkten är en knut där gränser möts. Den behövs för att rummen ska ansluta.",
				invalid: "Punkten behövs för att behålla en giltig rumsgräns utan överlappning."
			}[plan.reason]);
			return false;
		}
		if (plan.straightensSharedBoundary) {
			const snapshot = previousAreas, roomId = selectedId, index = vertexIndex;
			if (!await confirmBoundaryRemoval(plan.changes.map((change) => change.id), index) || disposed) return false;
			if (snapshot !== getAreas() || roomId !== selectedId || index !== vertexIndex || !isActive()) {
				vertexIndex = null;
				affectedIds = [];
				render();
				onNotice("Kartan eller markeringen har ändrats. Välj punkten på nytt.");
				changed();
				return false;
			}
		}
		if (!await persist(plan.changes, "remove-vertex")) return false;
		vertexIndex = null;
		affectedIds = [];
		render();
		changed();
		return true;
	}
	svg.addEventListener("pointerdown", (event) => {
		if (!isActive() || busy || event.button !== 0) return;
		if (!event.isPrimary) {
			if (event.pointerType === "touch" && pointerStart) {
				releaseDrag();
				pointerStart = null;
				hover = null;
				suppressClick = true;
				render();
				changed();
			}
			return;
		}
		suppressClick = false;
		const point = localPoint(event);
		if (!point) return;
		pointerStart = {
			id: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			touch: event.pointerType === "touch"
		};
		if (mode !== "edit" || !selected()) return;
		const index = nearestHandle(point, selected().points, mapScreenScale(svg), pointerStart.touch ? 18 : 12);
		if (index === null) return;
		vertexIndex = index;
		const origin = selected().points[index], prepared = prepareVertexMove(shapes, origin);
		affectedIds = prepared.map((item) => item.id);
		drag = {
			pointerId: event.pointerId,
			origin,
			prepared,
			movingIds: new Set(affectedIds),
			changes: [],
			moved: false
		};
		hover = null;
		suppressClick = true;
		svg.setPointerCapture(event.pointerId);
		event.preventDefault();
		onNotice("");
		render();
		changed();
	}, options);
	function moveDrag(event) {
		if (!drag.moved && Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) < (pointerStart.touch ? 8 : 4)) return;
		const point = localPoint(event, true);
		if (!point) return;
		drag.moved = true;
		hover = snapAt(point, drag.origin);
		drag.changes = movePreparedVertices(drag.prepared, hover.point);
		paintDrag();
		paintPreview();
	}
	svg.addEventListener("pointermove", (event) => {
		if (disposed || busy || !isActive() || !event.isPrimary) return;
		if (drag?.pointerId === event.pointerId) {
			moveDrag(event);
			return;
		}
		if (event.buttons || mode !== "draw") return;
		const point = localPoint(event);
		hover = point ? snapAt(point) : null;
		paintPreview();
	}, options);
	svg.addEventListener("pointerleave", () => {
		if (!drag) {
			hover = null;
			paintPreview();
		}
	}, options);
	svg.addEventListener("pointerup", async (event) => {
		if (!pointerStart || event.pointerId !== pointerStart.id) return;
		if (drag?.pointerId === event.pointerId) {
			if (isActive()) moveDrag(event);
			const { changes, moved, origin } = drag;
			const destination = hover?.point;
			releaseDrag();
			pointerStart = null;
			hover = null;
			if (isActive() && moved && destination && !equalPoint(origin, destination)) {
				const movedIds = new Set(changes.map((change) => change.id));
				const joined = insertSharedVertex(shapes.filter((shape) => !movedIds.has(shape.id)), destination);
				if (await persist([...changes, ...joined])) {
					vertexIndex = selected()?.points.findIndex((point) => equalPoint(point, destination)) ?? null;
					if (vertexIndex === -1) vertexIndex = null;
					affectedIds = [...movedIds, ...joined.map((item) => item.id)];
				}
			}
			render();
			changed();
		} else {
			suppressClick = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > (pointerStart.touch ? 8 : 4);
			pointerStart = null;
		}
	}, options);
	for (const type of ["pointercancel", "lostpointercapture"]) svg.addEventListener(type, (event) => {
		if (drag?.pointerId !== event.pointerId && pointerStart?.id !== event.pointerId) return;
		if (drag) releaseDrag();
		pointerStart = null;
		suppressClick = true;
		hover = null;
		render();
		changed();
	}, options);
	svg.addEventListener("click", async (event) => {
		if (!isActive() || busy || event.button !== 0 || event.detail > 1 && mode === "draw") return;
		if (suppressClick) {
			suppressClick = false;
			return;
		}
		const point = localPoint(event);
		if (!point) return;
		onNotice("");
		if (mode === "select") {
			selectAt(point);
			return;
		}
		if (mode === "edit") {
			if (selected() && nearestHandle(point, selected().points, mapScreenScale(svg), 12) !== null) return;
			if (!await insert(point, event.pointerType === "touch" ? 16 : 9)) selectAt(point);
			return;
		}
		if (mode === "fill") {
			if (choosingEdges) {
				pickSeamEdge(point, event.pointerType === "touch");
				return;
			}
			gaps ??= findHoles(shapes.map((shape) => shape.points));
			const scale = mapScreenScale(svg);
			const direct = hitPolygons(point, gaps.map((hole, id) => ({
				id,
				points: hole.points
			})));
			const tolerance = event.pointerType === "touch" ? 18 : 10;
			const nearby = gaps.map((hole, id) => ({
				id,
				distance: nearestEdge(point, hole.points, scale).distance
			})).filter((hit) => hit.distance <= tolerance).sort((a, b) => a.distance - b.distance);
			gap = gaps[direct[0] ?? nearby[0]?.id] ?? null;
			repairOptions = gap ? gapRepairCandidates(shapes, gap.points) : [];
			repair = repairOptions.find((option) => option.id === selectedId) ?? repairOptions[0] ?? null;
			if (repair) onNotice("Guld visar rummets nya gräns. Turkos visar glipan som läggs till.");
			else if (gap) onNotice("Glipan kan inte förenas med något angränsande rum till en giltig polygon.");
			else onNotice("Välj en turkos glipa, eller välj två kanter om glipan är öppen.");
			paintRooms();
			paintGaps();
			changed();
			return;
		}
		hover = snapAt(point);
		if (draft.length >= 3 && equalPoint(hover.point, draft[0])) {
			await finish();
			return;
		}
		if (draft.some((vertex) => equalPoint(vertex, hover.point))) {
			onNotice("Det här hörnet finns redan i konturen.");
			return;
		}
		draft.push(hover.point.slice());
		paintPreview();
		changed();
	}, options);
	svg.addEventListener("dblclick", (event) => {
		if (isActive() && mode === "draw" && !busy) {
			event.preventDefault();
			finish();
		}
	}, options);
	const resize = new ResizeObserver(() => {
		if (!disposed) {
			paintHandles();
			paintPreview();
		}
	});
	resize.observe(svg);
	return {
		render,
		setMode,
		setGapTarget,
		startEdgeRepair,
		select,
		cancel,
		finish,
		removeVertex,
		popPoint,
		get state() {
			return state();
		},
		destroy() {
			disposed = true;
			releaseDrag();
			events.abort();
			resize.disconnect();
			layer.remove();
		}
	};
}
//#endregion
//#region features/map/polygon-session.js
function snapshot$1(row) {
	if (row == null) return null;
	return {
		location_id: row.location_id ?? null,
		shape_type: row.shape_type,
		shape_data: structuredClone(row.shape_data),
		sort_order: row.sort_order ?? 0
	};
}
function locationsForPolygonMap(map, sites, locations) {
	if (!map?.campaign_id) return [];
	const campaignLocations = locations.filter((location) => location.campaign_id === map.campaign_id);
	if (!map.site_id) return campaignLocations;
	const children = /* @__PURE__ */ new Map();
	for (const site of sites) {
		if (site.campaign_id !== map.campaign_id) continue;
		if (!children.has(site.parent_site_id)) children.set(site.parent_site_id, []);
		children.get(site.parent_site_id).push(site.id);
	}
	const included = /* @__PURE__ */ new Set();
	const pending = [map.site_id];
	while (pending.length) {
		const id = pending.pop();
		if (included.has(id)) continue;
		included.add(id);
		for (const child of children.get(id) ?? []) pending.push(child);
	}
	return campaignLocations.filter((location) => included.has(location.site_id));
}
function ambiguous(error) {
	return error instanceof TypeError || error instanceof SyntaxError || error.code === "POLYGON_RESPONSE" || /network|failed to fetch|load failed|timeout|databasfel 5\d\d/i.test(error.message);
}
function createPolygonHistory({ mapId, dbJson, areas }) {
	const past = [], future = [];
	let versions = Object.fromEntries(areas.map((area) => [area.id, area.updated_at]));
	let busy = false, lastChanges = [], blocked = false;
	async function send(changes) {
		async function request(replay = false) {
			const entries = replay ? [{
				...changes[0],
				replay: true
			}, ...changes.slice(1)] : changes;
			const result = await dbJson("rpc/apply_map_polygon_operation", {
				method: "POST",
				body: JSON.stringify({
					p_map_id: mapId,
					p_versions: versions,
					p_changes: entries
				})
			});
			if (!result || Array.isArray(result) || typeof result !== "object" || !Object.values(result).every((value) => typeof value === "string") || changes.some((change) => Boolean(change.after) !== Object.hasOwn(result, change.id))) throw Object.assign(/* @__PURE__ */ new Error("Kartans sparbekräftelse saknas."), { code: "POLYGON_RESPONSE" });
			return result;
		}
		try {
			return await request();
		} catch (first) {
			if (!ambiguous(first)) throw first;
			try {
				return await request(true);
			} catch (retry) {
				if (!ambiguous(retry)) throw retry;
				blocked = true;
				throw Object.assign(/* @__PURE__ */ new Error("Sparningen kunde inte bekräftas. Öppna kartan igen."), {
					code: "POLYGON_UNCERTAIN",
					cause: retry
				});
			}
		}
	}
	async function run(operation, direction) {
		if (busy || !operation?.length) return false;
		if (blocked) throw Object.assign(/* @__PURE__ */ new Error("Öppna kartan igen för att läsa aktuella polygoner."), { code: "POLYGON_CONFLICT" });
		const changes = direction === "undo" ? operation.map(({ id, before, after }) => ({
			id,
			before: after,
			after: before
		})) : operation;
		busy = true;
		try {
			versions = await send(changes);
			lastChanges = changes.map(({ id, before, after }) => ({
				id,
				before,
				after: after && {
					...after,
					id,
					updated_at: versions[id]
				}
			}));
			if (direction === "undo") future.push(past.pop());
			else if (direction === "redo") past.push(future.pop());
			else {
				past.push(operation);
				future.length = 0;
			}
			return true;
		} catch (error) {
			if (error.message.includes("Kartans polygoner har ändrats")) {
				blocked = true;
				error.code = "POLYGON_CONFLICT";
			}
			throw error;
		} finally {
			busy = false;
		}
	}
	return {
		get busy() {
			return busy;
		},
		get canUndo() {
			return !busy && !blocked && past.length > 0;
		},
		get canRedo() {
			return !busy && !blocked && future.length > 0;
		},
		get lastChanges() {
			return structuredClone(lastChanges);
		},
		commit(changes) {
			return run(changes.map(({ id, before, after }) => ({
				id,
				before: snapshot$1(before),
				after: snapshot$1(after)
			})).filter(({ before, after }) => JSON.stringify(before) !== JSON.stringify(after)), "commit");
		},
		undo() {
			return run(past.at(-1), "undo");
		},
		redo() {
			return run(future.at(-1), "redo");
		}
	};
}
//#endregion
//#region features/map/polygon-studio.js
var tools = {
	select: "Välj",
	draw: "Rita",
	edit: "Redigera",
	fill: "Fyll"
};
var hints = {
	select: "Välj en polygon på kartan eller i listan.",
	draw: "Klicka ut hörn. Slutför med första hörnet, dubbelklick eller knappen.",
	edit: "Dra ett hörn eller klicka på en kant för att infoga en punkt.",
	fill: "Välj en turkos glipa. För en öppen glipa, välj två kanter."
};
var discoveries = {
	unknown: "Okänd",
	unexplored: "Outforskad",
	explored: "Utforskad"
};
var locationName = (place) => place.name || "Plats " + (place.location_key || "");
function mountPolygonStudio({ map, svg, toolbar, roomList, roomNotice, sites, locations, sitePath, reload, changed, setStatus, confirm, cancelConfirm, dbJson, getAreas, getWalls, inRoomMode, isVisible, canPoint, pointerTool, claimRoomPointer, centerOn }) {
	const events = new AbortController();
	const listen = (element, type, fn) => element.addEventListener(type, fn, { signal: events.signal });
	const places = locationsForPolygonMap(map, sites, locations);
	const allPlaces = new Map(locations.map((place) => [place.id, place]));
	const structure = map.site_id ? sitePath(map.site_id) : "Hela kampanjen";
	const makeHistory = () => createPolygonHistory({
		mapId: map.id,
		dbJson,
		areas: getAreas()
	});
	let history = makeHistory(), working = false, confirming = false, disposed = false, message = "";
	let renderedRows, previousSelectedId;
	toolbar.innerHTML = `
    <div class="room-tool-group" role="group" aria-label="Aktivt polygonverktyg">
      ${Object.entries(tools).map(([id, label]) => `<button type="button" class="btn" data-room-mode="${id}">${label}</button>`).join("")}
    </div>
    <button type="button" class="smallbtn" data-gap-edges hidden>Välj två kanter</button>
    <label class="map-area-location-label" data-gap-target-label hidden>Rum som ska utökas<select data-gap-target></select></label>
    <div class="room-actions">
      <button type="button" class="smallbtn" id="mapAreaUndoBtn" title="Ctrl/Cmd+Z">Ångra</button>
      <button type="button" class="smallbtn" id="mapAreaRedoBtn" title="Ctrl/Cmd+Shift+Z">Gör om</button>
      <button type="button" class="smallbtn" id="mapAreaRemoveVertexBtn" title="Delete" hidden>Ta bort punkt</button>
      <button type="button" class="smallbtn" id="mapAreaCancelBtn">Avbryt</button>
      <button type="button" class="btn primary" id="mapAreaSaveBtn">Slutför polygon</button>
    </div>`;
	roomList.innerHTML = `
    <section class="room-properties" aria-label="Vald polygon" hidden>
      <h4 data-room-title></h4><p data-room-structure></p>
      <label data-room-hits hidden>Polygoner vid klicket<select></select></label>
      <label>Koppla till plats<select id="mapAreaLocation"></select></label>
      <label data-room-discovery>Upptäcktsstatus<select></select></label>
      <div class="room-actions"><button class="smallbtn" type="button" data-room-center>Centrera</button>
        <button class="smallbtn" type="button" data-room-delete>Ta bort polygon</button></div>
    </section>
    <h4 class="room-list-heading"></h4><div class="room-rows"></div>`;
	const get = (selector) => toolbar.querySelector(selector) || roomList.querySelector(selector);
	const props = get(".room-properties"), rows = get(".room-rows"), location = get("#mapAreaLocation");
	const gapTarget = get("[data-gap-target]"), edgeButton = get("[data-gap-edges]");
	const modeButtons = [...toolbar.querySelectorAll("[data-room-mode]")];
	const discovery = get("[data-room-discovery] select"), hitSelect = get("[data-room-hits] select");
	let titles = /* @__PURE__ */ new Map();
	const title = (id) => titles.get(id) || "Polygon " + id.slice(0, 8);
	const placeText = (area) => area.location_id ? allPlaces.has(area.location_id) ? locationName(allPlaces.get(area.location_id)) : area.name || "Kopplad plats" : "Saknar plats";
	const roomLabel = (id) => {
		const area = getAreas().find((row) => row.id === id);
		return area?.location_id ? title(id) + " (" + placeText(area) + ")" : title(id);
	};
	location.replaceChildren(new Option("Ingen plats kopplad", ""), ...places.map((place) => new Option((place.site_id !== map.site_id ? sitePath(place.site_id) + " › " : "") + locationName(place), place.id)));
	discovery.replaceChildren(...Object.entries(discoveries).map(([value, label]) => new Option(label, value)));
	const selected = () => getAreas().find((area) => area.id === overlay.state.selectedId);
	const locked = () => working || confirming;
	const overlay = createPolygonOverlay({
		svg,
		map,
		getAreas,
		getWalls,
		isVisible,
		isActive: () => inRoomMode() && isVisible() && canPoint() && !locked(),
		onChange: panel,
		onNotice(text) {
			message = text;
			panel();
		},
		async onCreate(points) {
			const id = crypto.randomUUID();
			const after = {
				id,
				location_id: null,
				shape_type: "polygon",
				shape_data: { points },
				sort_order: getAreas().reduce((max, row) => Math.max(max, row.sort_order ?? -1), -1) + 1
			};
			return await save(() => history.commit([{
				id,
				before: null,
				after
			}]), "Polygonen har sparats.") ? id : false;
		},
		async confirmBoundaryRemoval(ids, index) {
			confirming = true;
			panel();
			try {
				const rooms = ids.map(roomLabel).join(" och ");
				return await confirm("Räta ut gemensam gräns?", "Punkt " + (index + 1) + " tas bort. Gränsen mellan " + rooms + " blir en rak linje mellan de två intilliggande hörnen.", "Räta ut och ta bort", true);
			} finally {
				confirming = false;
				if (!disposed) {
					overlay.render();
					panel();
				}
			}
		},
		onGeometry(changes, operation) {
			let success = "Hörnen har sparats.";
			if (operation === "repair") success = "Glipan har lagats i " + title(changes[0].id) + ".";
			if (operation === "remove-vertex") success = "Punkten har tagits bort från " + changes.map((change) => title(change.id)).join(" och ") + ".";
			return save(() => history.commit(changes.map(({ id, points }) => {
				const before = getAreas().find((area) => area.id === id);
				const data = before.shape_type === "polygon" ? before.shape_data : {};
				return {
					id,
					before,
					after: {
						...before,
						shape_type: "polygon",
						shape_data: {
							...data,
							points
						}
					}
				};
			})), success);
		}
	});
	function rebuildRows() {
		if (renderedRows === getAreas()) return;
		renderedRows = getAreas();
		const counts = /* @__PURE__ */ new Map();
		for (const { sort_order } of renderedRows) counts.set(sort_order, (counts.get(sort_order) || 0) + 1);
		titles = new Map(renderedRows.map(({ id, sort_order }) => [id, "Polygon " + (sort_order != null && counts.get(sort_order) === 1 ? sort_order + 1 : id.slice(0, 8))]));
		rows.replaceChildren(...renderedRows.map((area) => {
			const button = document.createElement("button");
			button.className = "map-area-list-row";
			button.type = "button";
			button.dataset.roomId = area.id;
			const label = document.createElement("strong");
			label.textContent = title(area.id);
			const place = document.createElement("span");
			place.textContent = (area.location_id ? "✓ " : "") + placeText(area);
			button.setAttribute("aria-label", label.textContent + " · " + (area.location_id ? "Kopplad till " : "") + placeText(area));
			button.append(label, place);
			return button;
		}));
		get(".room-list-heading").textContent = "Polygoner (" + renderedRows.length + ")";
		previousSelectedId = void 0;
	}
	function panel() {
		if (disposed) return;
		const state = overlay.state, area = selected(), visible = isVisible();
		toolbar.hidden = roomNotice.hidden = !inRoomMode();
		roomList.hidden = toolbar.hidden || !visible;
		if (toolbar.hidden) return;
		const navigation = pointerTool();
		const editing = visible && !navigation;
		const disabled = locked() || state.dragging;
		const preview = Boolean(state.draftCount || state.gapSelected || state.sourceId);
		const highlighted = state.gapTargetId ?? state.sourceId ?? state.selectedId;
		rebuildRows();
		modeButtons.forEach((btn) => {
			btn.setAttribute("aria-pressed", String(editing && btn.dataset.roomMode === state.mode));
			btn.disabled = disabled;
		});
		get("#mapAreaSaveBtn").hidden = !["draw", "fill"].includes(state.mode);
		const repairLabel = state.gapTargetId ? "Laga glipan i " + title(state.gapTargetId) : "Laga glipan";
		get("#mapAreaSaveBtn").textContent = state.mode === "fill" ? repairLabel : "Slutför polygon";
		get("#mapAreaSaveBtn").disabled = disabled || !editing || !state.canFinish;
		edgeButton.hidden = state.mode !== "fill";
		edgeButton.disabled = disabled;
		edgeButton.setAttribute("aria-pressed", String(editing && state.choosingEdges));
		get("[data-gap-target-label]").hidden = !state.gapTargetIds.length;
		const gapIds = state.gapTargetIds.join(",");
		if (gapTarget.dataset.ids !== gapIds) {
			gapTarget.replaceChildren(...state.gapTargetIds.map((id) => {
				const area = getAreas().find((row) => row.id === id);
				return new Option(title(id) + " · " + placeText(area), id);
			}));
			gapTarget.dataset.ids = gapIds;
		}
		gapTarget.disabled = disabled || !editing;
		gapTarget.value = state.gapTargetId || "";
		get("#mapAreaCancelBtn").hidden = !preview && !state.dragging && !state.choosingEdges;
		get("#mapAreaCancelBtn").disabled = locked();
		get("#mapAreaUndoBtn").disabled = disabled || (preview ? !editing || !state.draftCount : !history.canUndo);
		get("#mapAreaRedoBtn").disabled = disabled || state.pending || !history.canRedo;
		if (previousSelectedId !== highlighted) {
			for (const row of rows.children) row.setAttribute("aria-pressed", String(row.dataset.roomId === highlighted));
			const row = rows.querySelector("[aria-pressed=true]");
			if (row) {
				const item = row.getBoundingClientRect(), box = rows.getBoundingClientRect();
				if (item.top < box.top) rows.scrollTop += item.top - box.top;
				else if (item.bottom > box.bottom) rows.scrollTop += item.bottom - box.bottom;
			}
			previousSelectedId = highlighted;
		}
		rows.inert = disabled || preview;
		props.hidden = !area || preview;
		if (area) {
			get("[data-room-title]").textContent = title(area.id) + " · " + placeText(area);
			get("[data-room-structure]").textContent = structure + " › " + map.name + " · " + areaPoints(area).length + " hörn";
			const hits = state.candidateIds;
			get("[data-room-hits]").hidden = hits.length < 2;
			if (hits.length > 1 && hitSelect.dataset.hits !== hits.join(",")) {
				hitSelect.replaceChildren(...hits.map((id) => new Option(title(id), id)));
				hitSelect.dataset.hits = hits.join(",");
			}
			hitSelect.value = area.id;
			location.querySelector("[data-legacy]")?.remove();
			if (area.location_id && !places.some((p) => p.id === area.location_id)) {
				const old = new Option(placeText(area) + " · tidigare koppling", area.location_id);
				old.disabled = true;
				old.dataset.legacy = "";
				location.add(old);
			}
			location.value = area.location_id || "";
			get("[data-room-discovery]").hidden = !area.location_id;
			discovery.value = area.status || "unknown";
			props.inert = disabled;
		}
		const hasVertex = state.mode === "edit" && state.vertexIndex != null && !!area;
		const minimum = hasVertex && areaPoints(area).length <= 3;
		const removePoint = get("#mapAreaRemoveVertexBtn");
		removePoint.hidden = !hasVertex || !editing;
		removePoint.disabled = disabled || minimum;
		const neighbours = state.affectedIds.filter((id) => id !== state.selectedId);
		let hint = hints[state.mode];
		if (state.mode === "edit" && !area) hint = "Tryck på rummet du vill redigera.";
		if (state.choosingEdges) if (!state.sourceId) hint = "Klicka på kanten i rummet som ska utökas.";
		else if (!state.targetId) hint = title(state.sourceId) + " ska utökas. Klicka på grannrummets motstående kant.";
		else hint = title(state.sourceId) + " utökas fram till kanten på " + title(state.targetId) + ". Turkos visar glipan.";
		const identity = area && ["select", "edit"].includes(state.mode) ? title(area.id) + " · " + placeText(area) : "";
		if (state.mode === "select" && identity) hint = "Tryck på Redigera för att flytta hörn.";
		const pointLabel = hasVertex ? "Punkt " + (state.vertexIndex + 1) + " vald." : "";
		if (hasVertex) hint = minimum ? "Rummet behöver minst tre punkter." : "";
		const details = neighbours.length ? "Gemensam gräns med " + neighbours.map(roomLabel).join(", ") + "." : "";
		if (working) roomNotice.textContent = "Sparar…";
		else if (!visible) roomNotice.textContent = "Rumsgränserna är dolda. Välj ett rumsverktyg för att visa dem.";
		else if (navigation === "pan") roomNotice.textContent = "Panorera · dra för att flytta kartan. Välj ett rumsverktyg för att fortsätta.";
		else if (navigation === "ruler") roomNotice.textContent = "Linjal · dra för att mäta. Välj ett rumsverktyg för att fortsätta.";
		else roomNotice.textContent = [
			identity && !/[.!?…]$/.test(identity) ? identity + "." : identity,
			pointLabel,
			message || hint,
			details
		].filter(Boolean).join(" ");
	}
	function localResult() {
		const next = new Map(getAreas().map((area) => [area.id, area]));
		for (const { id, after } of history.lastChanges) {
			if (!after) {
				next.delete(id);
				continue;
			}
			const previous = next.get(id);
			next.set(id, {
				...previous,
				...after,
				id,
				name: after.location_id ? placeText({
					...after,
					name: previous?.name
				}) : "Ej kopplad",
				status: previous?.location_id === after.location_id ? previous.status : "unknown"
			});
		}
		return [...next.values()].sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
	}
	async function save(write, success) {
		if (working || disposed) return false;
		working = true;
		panel();
		try {
			if (!await write()) return false;
			let next = localResult();
			message = success;
			try {
				next = await reload();
			} catch {
				message += " Platsstatus kunde inte läsas om.";
			}
			if (!disposed) changed(next);
			return true;
		} catch (error) {
			message = error.message;
			if (["POLYGON_CONFLICT", "POLYGON_UNCERTAIN"].includes(error.code)) try {
				const fresh = await reload();
				if (!disposed) {
					changed(fresh);
					history = makeHistory();
					message = "De senaste polygonerna har hämtats. Granska kartan innan du fortsätter.";
				}
			} catch {}
			return false;
		} finally {
			working = false;
			if (!disposed) {
				overlay.render();
				panel();
			}
		}
	}
	async function removeArea() {
		const area = selected();
		if (!area || locked() || overlay.state.pending) return;
		confirming = true;
		try {
			if (!await confirm("Ta bort rumspolygon", "Ta bort " + title(area.id) + "? Platsen och dess upptäcktsstatus finns kvar.", "Ta bort polygon", true) || disposed) return;
			await save(() => history.commit([{
				id: area.id,
				before: area,
				after: null
			}]), "Polygonen har tagits bort.");
		} finally {
			confirming = false;
			if (!disposed) {
				overlay.render();
				panel();
			}
		}
	}
	async function replay(redo) {
		if (locked()) return;
		if (!redo && overlay.popPoint()) return;
		if (overlay.state.pending) return;
		if (await save(() => redo ? history.redo() : history.undo(), redo ? "Ändringen har gjorts om." : "Ändringen har ångrats.") && !disposed) {
			const restored = history.lastChanges.find((c) => c.id === overlay.state.selectedId && c.after) ?? history.lastChanges.find((c) => c.after);
			overlay.select(restored?.id || null);
		}
	}
	listen(toolbar, "click", (event) => {
		const btn = event.target.closest("button");
		if (!btn || btn.disabled || locked()) return;
		if (btn.dataset.roomMode) {
			claimRoomPointer();
			if (btn.dataset.roomMode !== overlay.state.mode) overlay.setMode(btn.dataset.roomMode);
		} else if (btn.id === "mapAreaSaveBtn") overlay.finish();
		else if (btn.id === "mapAreaCancelBtn") overlay.cancel();
		else if (btn.id === "mapAreaUndoBtn") replay(false);
		else if (btn.id === "mapAreaRedoBtn") replay(true);
	});
	listen(rows, "click", (event) => {
		const id = event.target.closest("[data-room-id]")?.dataset.roomId;
		if (!id || locked() || overlay.state.pending) return;
		claimRoomPointer();
		message = "";
		if (["draw", "fill"].includes(overlay.state.mode)) overlay.setMode("select");
		overlay.select(id);
	});
	listen(gapTarget, "change", () => overlay.setGapTarget(gapTarget.value));
	listen(edgeButton, "click", () => {
		const resume = !canPoint() && overlay.state.choosingEdges;
		claimRoomPointer();
		if (!resume) overlay.startEdgeRepair();
	});
	listen(hitSelect, "change", () => overlay.select(hitSelect.value, overlay.state.candidateIds));
	listen(location, "change", () => {
		const before = selected(), id = location.value || null;
		if (locked() || !before || id === before.location_id || id && !places.some((place) => place.id === id)) return panel();
		save(() => history.commit([{
			id: before.id,
			before,
			after: {
				...before,
				location_id: id
			}
		}]), "Platskopplingen har sparats.");
	});
	listen(discovery, "change", () => {
		const area = selected();
		if (!locked() && area?.location_id) setStatus(area.location_id, discovery.value);
	});
	listen(get("[data-room-delete]"), "click", removeArea);
	listen(get("#mapAreaRemoveVertexBtn"), "click", () => overlay.removeVertex());
	listen(get("[data-room-center]"), "click", () => {
		const points = areaPoints(selected());
		if (!points.length) return;
		const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
		centerOn([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
	});
	listen(window, "keydown", (event) => {
		if (confirming && event.key === "Escape") {
			cancelConfirm();
			event.preventDefault();
			return;
		}
		if (event.defaultPrevented || !inRoomMode() || !isVisible() || !canPoint() || locked() || event.target.closest?.("input,select,textarea,[contenteditable=true],dialog,[role=dialog]")) return;
		if (event.key === "Escape") overlay.cancel();
		else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") replay(event.shiftKey);
		else if (event.key === "Delete" && !event.repeat && !overlay.state.pending) if (overlay.state.vertexIndex != null) overlay.removeVertex();
		else removeArea();
		else return;
		event.preventDefault();
	});
	return {
		render() {
			overlay.render();
			panel();
		},
		get busy() {
			return locked() || overlay.state.dragging;
		},
		get pending() {
			return overlay.state.pending;
		},
		destroy() {
			disposed = true;
			events.abort();
			overlay.destroy();
			toolbar.replaceChildren();
			roomList.replaceChildren();
			roomNotice.textContent = "";
		}
	};
}
async function resetFreeSight(mask, history, config, confirm) {
	if (!await confirm()) return false;
	const before = mask.cells.slice();
	mask.cells.fill(0);
	history.record(before);
	config.freeSight = serializeMask(mask);
	return true;
}
function removalConfirmation(mode, tool) {
	if (mode === "lights" && tool === "light") return {
		title: "Ta bort ljuskälla",
		message: "Vill du ta bort den valda ljuskällan? Fri sikt, rum och andra kartlager påverkas inte.",
		actionLabel: "Ta bort ljuskälla"
	};
	if (mode === "sight" && tool === "geometry") return {
		title: "Ta bort hindergeometri",
		message: "Vill du ta bort den valda hindergeometrin? Fri sikt, ljuskällor, rum och andra kartlager påverkas inte.",
		actionLabel: "Ta bort hindergeometri"
	};
	if (mode === "lights" && tool === "position") return {
		title: "Ta bort kartposition",
		message: "Vill du ta bort den valda rollpersonens kartposition? Rollpersonen och övriga kartdata påverkas inte.",
		actionLabel: "Ta bort kartposition"
	};
	return null;
}
var modeTools = {
	rooms: [{
		value: "room",
		label: "Redigera rumspolygoner"
	}, {
		value: "pan",
		label: "Panorera"
	}],
	sight: [
		{
			value: "mask",
			label: "Redigera fri sikt"
		},
		{
			value: "geometry",
			label: "Hindergeometri"
		},
		{
			value: "pan",
			label: "Panorera"
		}
	],
	lights: [
		{
			value: "light",
			label: "Ljuskällor"
		},
		{
			value: "position",
			label: "Flytta rollperson"
		},
		{
			value: "surface",
			label: "Belyst väggyta"
		},
		{
			value: "pan",
			label: "Panorera"
		}
	],
	effects: [],
	objects: []
};
function toolsForMode(mode) {
	return (modeTools[mode] || []).map((tool) => ({ ...tool }));
}
//#endregion
//#region features/map/kartakademin-surfaces.js
function paintedEdge([a, b], point) {
	const x = b[0] - a[0], y = b[1] - a[1];
	const length = Math.hypot(x, y);
	if (length < 1) return null;
	const nx = -y / length, ny = x / length;
	const depth = (point[0] - a[0]) * nx + (point[1] - a[1]) * ny;
	if (Math.abs(depth) < 1) return null;
	return [a, b].map(([px, py]) => [px + nx * depth, py + ny * depth]);
}
function replaceWallFoot(previous, points) {
	const strip = wallStrip(previous);
	if (!strip || points.length !== 2) return null;
	const [a, b] = points;
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	if (length < 1) return null;
	return paintedEdge(points, [a[0] - (b[1] - a[1]) * strip.depth / length, a[1] + (b[0] - a[0]) * strip.depth / length]);
}
function wallStrip(shape) {
	if (shape.closed || shape.points?.length !== 2 || shape.face?.length !== 2) return null;
	const [a, b] = shape.points;
	if (![
		a,
		b,
		...shape.face
	].every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return null;
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	if (length < 1) return null;
	const tx = (b[0] - a[0]) / length, ty = (b[1] - a[1]) / length;
	const depth = (shape.face[0][0] - a[0]) * -ty + (shape.face[0][1] - a[1]) * tx;
	if (Math.abs(depth) < 1) return null;
	return {
		a,
		length,
		tx,
		ty,
		depth,
		nx: ty * Math.sign(depth),
		ny: -tx * Math.sign(depth)
	};
}
function wallIllumination(wall, along, source, edges, mask) {
	const { a, tx, ty, nx, ny } = wall;
	const { origin, range, direction, aperture, beam, width, softness } = source;
	const x = a[0] + tx * along, y = a[1] + ty * along;
	const vx = x - origin[0], vy = y - origin[1];
	const facing = -vx * nx - vy * ny;
	const distance = Math.hypot(vx, vy);
	if (facing <= 0 || distance < .001) return 0;
	const forward = vx * direction[0] + vy * direction[1];
	const cross = Math.abs(vy * direction[0] - vx * direction[1]);
	let falloff = 1 - distance / range;
	if (beam === "parallel" || beam === "overhead") {
		const edge = beam === "parallel" ? Math.max(forward / range, 2 * cross / width) : Math.hypot(forward / range, 2 * cross / width);
		if (beam === "parallel" && forward < 0) return 0;
		falloff = Math.min(1, (1 - edge) / Math.max(.015, softness));
	} else if (aperture < 360 && forward / distance < Math.cos(aperture * Math.PI / 360)) return 0;
	if (falloff <= 0) return 0;
	const inset = Math.min(facing * .5, Math.hypot(mask.dx, mask.dy) * 1.5);
	const px = x + nx * inset, py = y + ny * inset;
	let start = origin;
	if (beam === "parallel") {
		const alongRay = (px - origin[0]) * direction[0] + (py - origin[1]) * direction[1];
		if (alongRay <= 0 || direction[0] * nx + direction[1] * ny >= 0) return 0;
		start = [px - alongRay * direction[0], py - alongRay * direction[1]];
	}
	const dx = px - start[0], dy = py - start[1], d = Math.hypot(dx, dy);
	if (d > .001 && unobstructedDistance(start, dx / d, dy / d, d, edges, mask) < d - .001) return 0;
	const incidence = beam === "parallel" ? -(direction[0] * nx + direction[1] * ny) : facing / distance;
	return falloff * Math.sqrt(Math.max(0, incidence));
}
function bakeWall(wall, source, edges, mask, scale) {
	const dx = source.origin[0] - wall.a[0], dy = source.origin[1] - wall.a[1];
	const reach = source.beam ? Math.hypot(source.range, source.width / 2) : source.range;
	const closest = Math.max(0, Math.min(wall.length, dx * wall.tx + dy * wall.ty));
	if (Math.hypot(dx - closest * wall.tx, dy - closest * wall.ty) > reach) return null;
	const cols = Math.max(2, Math.min(1024, Math.ceil(wall.length * scale / 2)));
	const rows = 24;
	const values = new Float32Array(cols);
	for (let i = 0; i < cols; i++) values[i] = wallIllumination(wall, (i + .5) * wall.length / cols, source, edges, mask);
	if (!values.some((v) => v > 0)) return null;
	const canvas = document.createElement("canvas");
	canvas.width = cols;
	canvas.height = rows;
	const ctx = canvas.getContext("2d");
	const pixels = ctx.createImageData(cols, rows);
	pixels.data.fill(255);
	for (let x = 0; x < cols; x++) {
		const strength = (values[Math.max(0, x - 1)] + 2 * values[x] + values[Math.min(cols - 1, x + 1)]) / 4;
		const end = Math.min(1, (x + .5) / 2, (cols - x - .5) / 2);
		for (let y = 0; y < rows; y++) {
			const height = (y + .5) / rows;
			pixels.data[4 * (y * cols + x) + 3] = 255 * strength * end * (1 - height * .4) * Math.min(1, (1 - height) * 9);
		}
	}
	ctx.putImageData(pixels, 0, 0);
	return canvas;
}
//#endregion
//#region \0vite/preload-helper.js
var scriptRel = "modulepreload";
var assetsURL = function(dep, importerUrl) {
	return new URL(dep, importerUrl).href;
};
var seen = {};
var __vitePreload = function preload(baseModule, deps, importerUrl) {
	let promise = Promise.resolve();
	if (deps && deps.length > 0) {
		const links = document.getElementsByTagName("link");
		const cspNonceMeta = document.querySelector("meta[property=csp-nonce]");
		const cspNonce = cspNonceMeta?.nonce || cspNonceMeta?.getAttribute("nonce");
		function allSettled(promises) {
			return Promise.all(promises.map((p) => Promise.resolve(p).then((value) => ({
				status: "fulfilled",
				value
			}), (reason) => ({
				status: "rejected",
				reason
			}))));
		}
		promise = allSettled(deps.map((dep) => {
			dep = assetsURL(dep, importerUrl);
			if (dep in seen) return;
			seen[dep] = true;
			const isCss = dep.endsWith(".css");
			const cssSelector = isCss ? "[rel=\"stylesheet\"]" : "";
			if (!!importerUrl) for (let i = links.length - 1; i >= 0; i--) {
				const link = links[i];
				if (link.href === dep && (!isCss || link.rel === "stylesheet")) return;
			}
			else if (document.querySelector(`link[href="${dep}"]${cssSelector}`)) return;
			const link = document.createElement("link");
			link.rel = isCss ? "stylesheet" : scriptRel;
			if (!isCss) link.as = "script";
			link.crossOrigin = "";
			link.href = dep;
			if (cspNonce) link.setAttribute("nonce", cspNonce);
			document.head.appendChild(link);
			if (isCss) return new Promise((res, rej) => {
				link.addEventListener("load", res);
				link.addEventListener("error", () => rej(/* @__PURE__ */ new Error(`Unable to preload CSS for ${dep}`)));
			});
		}));
	}
	function handlePreloadError(err) {
		const e = new Event("vite:preloadError", { cancelable: true });
		e.payload = err;
		window.dispatchEvent(e);
		if (!e.defaultPrevented) throw err;
	}
	return promise.then((res) => {
		for (const item of res || []) {
			if (item.status !== "rejected") continue;
			handlePreloadError(item.reason);
		}
		return baseModule().catch(handlePreloadError);
	});
};
//#endregion
//#region features/map/kartakademin.js
var types = {
	fackla: {
		name: "Fackla",
		color: "#ffb060",
		motion: .18
	},
	lykta: {
		name: "Lykta",
		color: "#ffd59b",
		motion: .06
	},
	eldstad: {
		name: "Eldstad",
		color: "#ff9349",
		motion: .22
	},
	solljus: {
		name: "Infallande solljus",
		color: "#fff1bd",
		aperture: 65
	},
	manljus: {
		name: "Månljus",
		color: "#adcaff",
		aperture: 85
	},
	magiskt: {
		name: "Magiskt sken",
		color: "#c1a1ff",
		motion: .13
	}
};
var svgNS = "http://www.w3.org/2000/svg";
var defaults = () => ({
	version: 1,
	darkness: .7,
	pixelsPerMeter: 40,
	environment: "indoor",
	lights: [],
	geometry: [],
	freeSight: null,
	characterTokenStyles: {}
});
var filter = (id) => "map_id=eq." + encodeURIComponent(id);
var ignoredMissingTable = (error) => /PGRST202|PGRST205|42P01|schema cache|could not find the table/i.test(error.message);
var editor, current, rendererModule;
async function load$1(map, manager = canManageCampaignMaps()) {
	let rows;
	try {
		if (!manager) return {
			config: await dbJson("rpc/read_campaign_map_academy_player", {
				method: "POST",
				body: JSON.stringify({ p_map_id: map.id })
			}),
			positions: []
		};
		rows = await dbJson("campaign_map_academy?" + filter(map.id) + "&select=configuration,revision");
	} catch (error) {
		if (ignoredMissingTable(error)) return {
			config: null,
			positions: []
		};
		throw error;
	}
	const config = rows[0]?.configuration ?? null;
	return {
		config,
		positions: config ? await dbJson("campaign_map_character_positions?" + filter(map.id) + "&select=character_id,position") : [],
		revision: rows[0]?.revision ?? 0
	};
}
function mount$2(host, map, readCamera) {
	const view = {
		host,
		map,
		renderer: null
	};
	host.dataset.kartakademinMount = map.id;
	view.ready = (rendererModule ??= __vitePreload(() => import("./kartakademin-renderer-BCO6QwOe.js"), __vite__mapDeps([0,1,2,3,4]), import.meta.url)).then((module) => module.mountLighting(host, map, readCamera)).then((renderer) => {
		if (view.closed) {
			renderer.destroy();
			return null;
		}
		view.renderer = renderer;
		return renderer;
	});
	return view;
}
function dispose(view) {
	if (!view) return;
	view.closed = true;
	view.renderer?.destroy();
}
function clearCampaign() {
	if (current) {
		dispose(current.view);
		current = null;
	}
}
async function syncCampaign(map, areas, refresh = false) {
	const host = document.getElementById("mapViewport");
	if (!map?.image_url || document.getElementById("mapPage")?.classList.contains("hidden")) {
		clearCampaign();
		return;
	}
	const manager = adventureCanManage();
	if (current?.map.id !== map.id || current.map.image_url !== map.image_url || current.manager !== manager) {
		clearCampaign();
		current = {
			map,
			host,
			manager
		};
	}
	const state = current;
	state.areas = areas;
	const request = state.request = (state.request || 0) + 1;
	try {
		if (!state.data || refresh) {
			const data = await (refresh ? load$1(map, manager) : state.loading ??= load$1(map, manager));
			if (current !== state || state.request !== request) return;
			state.data = data;
			state.loading = null;
		}
		window.aleaAdventureFigures?.setGeometry(map, state.data.config);
		if (!state.data.config) {
			dispose(state.view);
			state.view = null;
			return;
		}
		state.view ??= mount$2(host, map, adventureCameraFrame);
		const renderer = await state.view.ready;
		if (current === state && state.request === request) renderer?.update(state.data.config, state.areas, state.data.positions);
	} catch (error) {
		if (current !== state || state.request !== request) return;
		state.loading = null;
		dispose(state.view);
		state.view = null;
		if (!state.data) window.aleaAdventureFigures?.geometryError(map);
		console.warn("Kartakademin kunde inte visas", error);
	}
}
function node$1(tag, attributes) {
	const element = document.createElementNS(svgNS, tag);
	for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
	return element;
}
function option(value, text) {
	return new Option(text, value);
}
function closeEditor() {
	if (!editor) return;
	editor.studio?.destroy();
	editor.disposeFlood?.();
	dispose(editor.view);
	editor.root.closest(".map-area-editor")?.querySelector("[data-mask-overlay]")?.remove();
	editor.root.closest(".map-area-editor")?.querySelectorAll("#mapAreaSvg :is([data-academy-layer],[data-character-token-layer],[data-ruler-layer])").forEach((layer) => layer.remove());
	const canvas = editor.root.closest(".map-area-editor")?.querySelector("#mapAreaCanvas");
	for (const property of [
		"width",
		"left",
		"top"
	]) canvas?.style.removeProperty(property);
	canvas?.classList.remove("kartakademin-light-only");
	if (editor.workspace?.parentElement) {
		const parent = editor.workspace.parentElement;
		for (const node of [
			editor.roomToolbar,
			editor.roomNotice,
			editor.mapBoard,
			editor.roomList
		]) parent.insertBefore(node, editor.workspace);
	}
	editor.root.remove();
	editor.settings.remove();
	editor.workspace?.remove();
	editor = null;
}
async function openEditor(map, areas, imageUrl, roomData) {
	const opener = document.getElementById("mapAreaEditor");
	closeEditor();
	if (!canManageCampaignMaps() || !opener) return;
	const root = document.createElement("section");
	root.className = "kartakademin-editor";
	const roomHelp = window.aleaSectionHelp;
	roomHelp?.register("kartverkstad-rum", {
		title: "Rumsverktyg",
		paragraphs: ["Rita minst tre hörn. Nya punkter fäster mot befintliga hörn och kanter. Tomrum mellan rum är tillåtna, men polygoner får inte överlappa.", "Välj ett rum på kartan eller i listan. Under Redigera kan du dra hörn och klicka på en kant för att lägga till en punkt. Med Fyll lagar du en glipa mellan befintliga rum. Välj mottagande rum och granska den nya gränsen före sparning."]
	});
	root.innerHTML = `<div data-body>
      <details class="kartakademin-settings" data-settings-panel>
        <summary>Kartinställningar</summary>
        <div class="kartakademin-settings-grid">
          <fieldset><legend>Miljö</legend><label><input type="radio" name="map-environment" data-config="environment" value="outdoor"> Utomhus</label><label><input type="radio" name="map-environment" data-config="environment" value="indoor"> Inomhus</label><label><input type="radio" name="map-environment" data-config="environment" value="underground"> Underjord</label></fieldset>
          <label>Grundmörker (%)<input data-config="darkness" type="number" min="60" max="80" step="1"></label>
          <label>Kartans bredd (m)<input data-config="pixelsPerMeter" type="number" min="0.01" step="any" required></label>
          <output data-map-scale aria-label="Kartskala"></output>
          <label>Norr (° medurs)<input data-config="north" type="number" min="0" max="359" step="1" required></label>
          <button type="button" class="btn" data-reset-north>Återställ norr</button>
        </div>
      </details>
      <div class="kartakademin-mode-controls" data-mode-controls>
        <div class="kartakademin-view-controls">
          <button type="button" class="btn" data-zoom-out aria-label="Zooma ut">−</button>
          <label>Zoom <output data-zoom-percent>100 %</output><input data-zoom type="range" min="0.02" max="5" step="any" value="1"></label>
          <button type="button" class="btn" data-zoom-in aria-label="Zooma in">+</button>
          <button type="button" class="btn" data-pan-tool aria-pressed="false" title="Panorera med vänster musknapp"><span aria-hidden="true">✋︎</span> Panorera</button>
          <button type="button" class="btn" data-ruler-tool aria-pressed="false"><span aria-hidden="true">📏</span> Linjal</button>
          <output data-measurement aria-label="Uppmätt avstånd" hidden></output>
          <button type="button" class="btn" data-calibrate-ten hidden>Sträckan motsvarar 10 m</button>
          <button type="button" class="btn" data-reset-view title="Centrera kartan och återställ zoom">Centrera</button>
        </div>
        <details class="kartakademin-layers-panel" open>
          <summary>Synliga kartlager</summary>
          <div class="kartakademin-layers" aria-label="Synliga kartlager"><label><input type="checkbox" data-layer="rooms" checked> Rumsgränser</label><label><input type="checkbox" data-player> Rummens upptäcktsstatus</label><label><input type="checkbox" data-layer="effects" checked> Effektområden</label><label><input type="checkbox" data-layer="sight" checked> Fri sikt</label><label><input type="checkbox" data-layer="solid"> Solid</label><label><input type="checkbox" data-layer="lights" checked> Ljuskällor</label><label><input type="checkbox" data-layer="characters" checked> Rollpersoner</label><label><input type="checkbox" data-layer="objects" checked> Objekt</label></div>
        </details>
        <label class="kartakademin-preview-switch"><input type="checkbox" data-light-only> Visa endast ljusresultat</label>
      </div>
      <nav class="kartakademin-mode-nav" data-mode-nav aria-label="Kartverkstadens redigeringslägen" role="tablist">
        <button type="button" role="tab" data-mode-button="rooms" aria-selected="true">Rum</button>
        <button type="button" role="tab" data-mode-button="sight" aria-selected="false">Sikt</button>
        <button type="button" role="tab" data-mode-button="lights" aria-selected="false">Ljus</button>
        <button type="button" role="tab" data-mode-button="effects" aria-selected="false">Effekt</button>
        <button type="button" role="tab" data-mode-button="objects" aria-selected="false">Objekt</button>
        <button type="button" role="tab" disabled aria-disabled="true" title="Kommande funktion: Varelse">Varelse</button>
      </nav>
      <div class="kartakademin-controls" data-tool-picker></div><select data-tool hidden aria-hidden="true" tabindex="-1"></select>
      <label class="kartakademin-mode-select" hidden>Redigeringsläge<select data-mode aria-hidden="true" tabindex="-1"><option value="rooms">Rum</option><option value="effects">Områdeseffekter</option><option value="sight">Sikt och hinder</option><option value="lights">Ljuskällor</option><option value="objects">Objekt</option></select></label>
      <div class="kartakademin-controls" data-tool-controls>
        <label data-item-select>Välj<select data-items></select></label>
        <label data-token-style-control>Visning<select data-token-style><option value="portrait">Porträtt</option><option value="battlepose">Battlepose</option></select></label>
        <details data-token-preview hidden><summary>Förstora figur</summary><svg viewBox="-80 -180 160 240" role="img" aria-label="Förstorad battlepose"></svg></details>
        <button type="button" class="btn" data-token-demo>Placera Astrid och Evalin</button>
        <div data-light-list class="kartakademin-light-list" role="listbox" aria-label="Ljuskällor" hidden></div>
        <button type="button" class="btn" data-new>Ny ljuskälla</button>
        <button type="button" class="btn" data-duplicate>Duplicera ljuskälla</button>
        <button type="button" class="btn kartakademin-destructive" data-remove>Ta bort</button>
      </div>
      <div data-light class="kartakademin-controls">
        <h3>Vald ljuskälla</h3>
        <label>Typ<select name="type"></select></label>
        <label>Namn<input name="name" maxlength="80"></label>
        <label>Färg<input name="color" type="color"></label>
        <label>Styrka<input name="intensity" type="number" min="0" max="3" step=".05"></label>
        <label>Räckvidd (m)<input name="range" type="number" min=".1" max="100" step=".1"></label>
        <label>Höjd (m)<input name="height" type="number" min="0" max="100" step=".1"></label>
        <label>Fladder/puls<input name="motion" type="number" min="0" max="1" step=".01"></label>
        <label data-directional>Form<select name="beam"><option value="">Befintligt riktat ljus</option><option value="parallel">Parallellt ljus</option><option value="cone">Ljuskon</option><option value="overhead">Ljus uppifrån</option></select></label>
        <label data-beam-width>Bredd (m)<input name="beamWidth" type="number" min=".1" max="100" step=".1"></label>
        <label data-beam-size>Kantmjukhet (%)<input name="edgeSoftness" type="number" min="0" max="100" step="1"></label>
        <label>Riktning (°)<input name="direction" type="number" min="0" max="359" step="1"></label>
        <label>Ljusvinkel (°)<input name="aperture" type="number" min="1" max="360" step="1"></label>
        <label>Infallsvinkel (°)<input name="inclination" type="number" min="0" max="90" step="1"></label>
        <label>Bärs av<select name="characterId"></select></label>
        <label><input name="on" type="checkbox"> Tänd</label>
        <label><input name="playerVisible" type="checkbox"> Dela ljuset i utforskade rum</label>
      </div>
      <div data-surface class="kartakademin-controls" hidden>
        <p data-surface-step aria-live="polite"></p>
        <button class="btn" type="button" data-surface-undo>Ångra punkt</button>
        <button class="btn" type="button" data-surface-redraw>Rita om väggsträckan</button>
        <button class="btn" type="button" data-surface-remove>Ta bort väggytan</button>
      </div>
      <div data-geometry class="kartakademin-controls" hidden>
        <h3>Hindergeometri</h3>
        <label><input name="closed" type="checkbox" checked> Sluten polygon</label>
        <label><input name="light" type="checkbox" checked> Blockerar ljus</label>
        <label><input name="sight" type="checkbox" checked> Blockerar sikt</label>
        <label><input name="movement" type="checkbox" checked> Blockerar rörelse</label>
        <button type="button" class="btn" data-undo>Ångra punkt</button>
        <button type="button" class="btn" data-finish>Slutför form</button>
      </div>
      <div data-mask-tools class="kartakademin-controls" hidden>
        <div class="kartakademin-mask-picker" role="group" aria-label="Fri sikt">
          <button type="button" class="btn" data-mask-tool="flood"><span aria-hidden="true">◈</span> Flood fill</button>
          <button type="button" class="btn" data-mask-tool="paint"><span aria-hidden="true">✎</span> Pensel</button>
          <button type="button" class="btn" data-mask-tool="erase"><span aria-hidden="true">▱</span> Sudd</button>
          <button type="button" class="btn" data-mask-tool="add"><span aria-hidden="true">⬠</span> +Polygon</button><button type="button" class="btn" data-mask-tool="subtract"><span aria-hidden="true">⬠</span> −Polygon</button>
        </div>
        <select data-mask-mode hidden aria-hidden="true"><option value="flood">Flood fill</option><option value="paint">Pensel</option><option value="erase">Sudd</option><option value="add">+Polygon</option><option value="subtract">−Polygon</option></select>
        <div data-flood-panel class="kartakademin-controls">
          <div class="kartakademin-flood-basic">
            <label>Färgtolerans (%)<input data-flood="colorTolerance" type="number" min="0" max="100" value="12" required></label>
            <label>Kanttolerans (%)<input data-flood="edgeTolerance" type="number" min="0" max="100" value="100" required></label>
            <label><input data-flood="detectWalls" type="checkbox">Väggdetektering</label>
          </div>
          <details class="kartakademin-advanced-flood">
            <summary>Avancerade inställningar</summary>
            <label>Väggkänslighet (%)<input data-flood="wallSensitivity" type="number" min="0" max="100" value="50" required disabled></label>
            <label>Kantutjämning (pass)<input data-flood="smoothing" type="number" min="0" max="4" value="0" required></label>
            <label>Max hålstorlek (maskpixlar)<input data-flood="maxHoleSize" type="number" min="0" max="2359296" value="0" required></label>
          </details>
          <div class="kartakademin-flood-actions">
            <button type="button" class="btn" data-flood-cancel disabled>Avbryt fyllning</button>
          </div>
          <output data-flood-status aria-live="polite">Klicka i området du vill fylla.</output>
        </div>
        <label>Maximal fläckstorlek (maskpixlar)<input data-island-size type="number" min="1" max="1000" value="8"></label>
        <button type="button" class="btn" data-find-islands>Granska små Solid-fläckar</button>
        <output data-island-status aria-live="polite"></output>
        <label data-brush-size>Penselradie (kartpixlar)<input data-radius type="number" min="1" max="1000" value="12" required></label>
        <button type="button" class="btn" data-mask-finish>Slutför polygon</button>
        <div class="kartakademin-mask-history">
          <button type="button" class="btn" data-mask-undo>Ångra</button>
          <button type="button" class="btn" data-mask-redo>Gör om</button>
        </div>
        <button type="button" class="btn kartakademin-destructive" data-mask-reset>Nollställ fri sikt</button>
      </div>
      <div class="kartakademin-controls kartakademin-save-row" data-save-row>
        <output data-save-status data-status="clean" aria-live="polite">Inga ändringar</output>
        <button type="button" class="btn primary" data-save>Spara</button>
        <output data-save-message aria-live="polite"></output>
      </div>
    </div>`;
	const toolbar = opener.querySelector(".map-area-toolbar");
	const modal = opener;
	toolbar.before(root);
	const get = (selector) => opener.querySelector(selector);
	const body = get("[data-body]"), board = document.getElementById("mapAreaCanvas"), svg = document.getElementById("mapAreaSvg");
	const menu = get("[data-items]"), tool = get("[data-tool]"), mode = get("[data-mode]");
	const modeNav = get("[data-mode-nav]");
	const modeButtons = [...modeNav.querySelectorAll("[data-mode-button]")];
	const roomNotice = document.getElementById("mapAreaNotice"), roomList = document.getElementById("mapAreaList");
	const workspace = document.createElement("div");
	workspace.className = "map-area-workspace";
	const mapStage = document.createElement("div");
	mapStage.className = "map-area-map-stage";
	const toolPanel = document.createElement("aside");
	toolPanel.className = "map-area-tool-panel";
	const leftPanel = document.createElement("aside");
	leftPanel.className = "kartakademin-navigation";
	const settings = get("[data-settings-panel]");
	modal.insertBefore(workspace, root);
	const center = document.createElement("div");
	center.className = "kartakademin-center";
	const controls = document.createElement("div");
	controls.className = "kartakademin-footer";
	controls.append(get(".kartakademin-view-controls"), get(".kartakademin-mask-history"), get("[data-save-row]"));
	workspace.append(leftPanel, center, toolPanel);
	leftPanel.append(settings, get("[data-mode-controls]"));
	center.append(modeNav, mapStage, controls);
	mapStage.append(board);
	const frame = document.createElement("div");
	frame.className = "kartakademin-frame";
	frame.setAttribute("aria-hidden", "true");
	for (let i = 0; i < 4; i++) frame.append(document.createElement("span"));
	mapStage.append(frame);
	const toolHeader = document.createElement("div");
	toolHeader.className = "kartakademin-panel-heading";
	toolHeader.innerHTML = `<h3></h3>${roomHelp?.button("kartverkstad-rum") ?? ""}`;
	toolPanel.append(toolHeader, toolbar, roomNotice, roomList, root);
	const output = get("[data-save-message]");
	const saveStatus = get("[data-save-status]");
	const announce = (message) => {
		output.textContent = message;
	};
	const setSaveStatus = (text, status) => {
		saveStatus.textContent = text;
		saveStatus.dataset.status = status;
	};
	const markDirty = () => {
		state.dirty = true;
		setSaveStatus("Osparade ändringar", "dirty");
	};
	const lightForm = get("[data-light]"), geoForm = get("[data-geometry]");
	const roster = (Array.isArray(chars) ? chars : []).filter((character) => character._dbId && !character.isNpc);
	get("select[name=type]").replaceChildren(...Object.entries(types).map(([key, type]) => option(key, type.name)));
	get("select[name=characterId]").replaceChildren(option("", "Fast ljuskälla"), ...roster.map((c) => option(c._dbId, c.name || c.identity?.namn || c._dbId)));
	svg.setAttribute("viewBox", `0 0 ${map.width} ${map.height}`);
	document.getElementById("mapAreaImage").src = imageUrl;
	const state = editor = {
		root,
		workspace,
		settings,
		roomToolbar: toolbar,
		roomNotice,
		roomList,
		mapBoard: board,
		view: null,
		config: defaults(),
		positions: [],
		changedPositions: /* @__PURE__ */ new Set(),
		points: [],
		selected: "",
		saving: false,
		dirty: false,
		mode: "rooms",
		tool: "room",
		layers: {
			rooms: true,
			effects: true,
			sight: true,
			solid: false,
			lights: true,
			characters: true,
			objects: true
		}
	};
	let redrawingSurface = false;
	const academyLayer = document.createElementNS(svgNS, "g");
	academyLayer.dataset.academyLayer = "";
	svg.append(academyLayer);
	const tokenLayer = node$1("g", { "data-character-token-layer": "" });
	const rulerLayer = node$1("g", {
		"data-ruler-layer": "",
		"aria-hidden": "true"
	});
	academyLayer.after(tokenLayer, rulerLayer);
	const measurementOutput = get("[data-measurement]");
	let viewTool = "", measurement;
	const tokenPreview = get("[data-token-preview]");
	const ruler = get("[data-ruler-tool]");
	const tokenStyles = get("[data-token-style]");
	const characterName = (character) => character.name || character.identity?.namn || character._dbId;
	const astrid = roster.find((character) => /^astrid(?:\s|$)/i.test(characterName(character)));
	const evalin = roster.find((character) => /^evalin(?:\s|$)/i.test(characterName(character)));
	const tokenStyle = (id) => state.config.characterTokenStyles?.[id] === "battlepose" ? "battlepose" : "portrait";
	const tokenDemo = get("[data-token-demo]");
	const maskOverlay = document.createElement("canvas");
	maskOverlay.dataset.maskOverlay = "";
	maskOverlay.hidden = true;
	board.append(maskOverlay);
	const viewport = board.parentElement;
	const zoom = get("[data-zoom]");
	const maskMode = get("[data-mask-mode]");
	let mask, history, rgba, stroke, pan;
	let islands = [];
	const maskPoints = [];
	const floodPanel = get("[data-flood-panel]");
	const floodInputs = [...floodPanel.querySelectorAll("[data-flood]")];
	const cancelFlood = get("[data-flood-cancel]");
	const floodStatus = get("[data-flood-status]");
	const viewEvents = new AbortController();
	let spaceDown = false;
	let suppressPanClick = false;
	let worker, floodPoint, floodTimer, floodRequest = 0;
	function resetFlood() {
		clearTimeout(floodTimer);
		floodRequest++;
		floodPoint = null;
		cancelFlood.disabled = true;
		floodStatus.textContent = "Klicka i området du vill fylla.";
		updateMaskOverlay();
	}
	state.disposeFlood = () => {
		clearTimeout(floodTimer);
		worker?.terminate();
		viewEvents.abort();
		resize.disconnect();
	};
	function queueFlood() {
		clearTimeout(floodTimer);
		get("[data-flood=\"wallSensitivity\"]").disabled = !get("[data-flood=\"detectWalls\"]").checked;
		if (!floodPoint) return;
		const request = ++floodRequest;
		cancelFlood.disabled = false;
		updateMaskOverlay();
		if (floodInputs.some((input) => !input.validity.valid)) {
			resetFlood();
			floodStatus.textContent = "Kontrollera värdena för fyllningen.";
			return;
		}
		floodStatus.textContent = "Fyller område…";
		floodTimer = setTimeout(() => {
			try {
				let image;
				if (!worker) {
					image = sampleMap();
					worker = new Worker(new URL(
						/* @vite-ignore */
						"" + new URL("kartakademin-flood-worker-DVm2He1O.js", import.meta.url).href,
						"" + import.meta.url
					), { type: "module" });
					worker.onmessage = ({ data }) => {
						if (data.request !== floodRequest || !floodPoint) return;
						resetFlood();
						if (!data.cells) {
							floodStatus.textContent = data.error || "Området kunde inte fyllas.";
							return;
						}
						const before = mask.cells.slice();
						mask.cells.set(data.cells);
						commitMask(before);
						floodStatus.textContent = "Området fyllt. Klicka för att fylla nästa område.";
					};
					worker.onerror = () => {
						worker.terminate();
						worker = null;
						resetFlood();
						floodStatus.textContent = "Området kunde inte fyllas.";
					};
				}
				const options = Object.fromEntries(floodInputs.map((input) => [input.dataset.flood, input.type === "checkbox" ? input.checked : input.disabled ? 50 : input.valueAsNumber]));
				worker.postMessage({
					request,
					mask,
					point: floodPoint,
					options,
					image
				});
			} catch (error) {
				resetFlood();
				floodStatus.textContent = error.message;
			}
		}, 100);
	}
	floodPanel.oninput = queueFlood;
	cancelFlood.onclick = resetFlood;
	function updateMaskOverlay() {
		const visible = (state.layers.sight || state.layers.solid) && !!mask && !get("[data-light-only]").checked;
		maskOverlay.hidden = !visible;
		get(".kartakademin-mask-history").hidden = state.mode !== "sight" || state.tool !== "mask";
		get("[data-mask-undo]").disabled = !!floodPoint || !history?.canUndo() && !maskPoints.length;
		get("[data-mask-redo]").disabled = !!floodPoint || !history?.canRedo() || !!maskPoints.length;
		get("[data-mask-finish]").disabled = maskPoints.length < 3;
		if (!visible || !mask) return;
		const context = maskOverlay.getContext("2d");
		const pixels = context.createImageData(mask.width, mask.height);
		for (let i = 0; i < mask.cells.length; i++) {
			const solid = !mask.cells[i];
			if (!state.layers[solid ? "solid" : "sight"]) continue;
			const offset = i * 4;
			pixels.data[offset] = solid ? 255 : 45;
			pixels.data[offset + 1] = solid ? 55 : 255;
			pixels.data[offset + 2] = solid ? 55 : 190;
			pixels.data[offset + 3] = 90;
		}
		context.putImageData(pixels, 0, 0);
	}
	function clearIslands() {
		islands = [];
		get("[data-island-status]").textContent = "";
	}
	function commitMask(before) {
		clearIslands();
		history.record(before);
		state.config.freeSight = serializeMask(mask);
		markDirty();
		draw();
	}
	function brushPoint(event, clamp = false) {
		const point = mapPointer(event, svg);
		if (!point) return null;
		const [x, y] = point;
		if (!clamp && (x < 0 || y < 0 || x >= map.width || y >= map.height)) return null;
		return [Math.min(map.width - .001, Math.max(0, x)), Math.min(map.height - .001, Math.max(0, y))];
	}
	function sampleMap() {
		if (rgba) return rgba;
		const image = document.getElementById("mapAreaImage");
		if (!image.complete || !image.naturalWidth) throw Error("Kartbilden laddas fortfarande.");
		const canvas = document.createElement("canvas");
		canvas.width = mask.width;
		canvas.height = mask.height;
		const context = canvas.getContext("2d");
		context.drawImage(image, 0, 0, mask.width, mask.height);
		rgba = context.getImageData(0, 0, mask.width, mask.height).data;
		return rgba;
	}
	function refreshToolPicker(preferred = state.tool) {
		const options = toolsForMode(state.mode);
		const picker = get("[data-tool-picker]");
		const choices = options.filter((item) => item.value !== "pan");
		picker.replaceChildren(...(choices.length > 1 ? choices : []).map((item) => {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "btn";
			button.textContent = item.label;
			button.dataset.toolChoice = item.value;
			button.setAttribute("aria-pressed", String(item.value === preferred));
			button.onclick = () => {
				tool.value = item.value;
				tool.dispatchEvent(new Event("change", { bubbles: true }));
			};
			return button;
		}));
		tool.replaceChildren(...options.map(({ value, label }) => option(value, label)));
		state.tool = options.some((item) => item.value === preferred) ? preferred : options[0]?.value ?? "pan";
		tool.value = state.tool;
		syncPointerTools(false);
	}
	function refreshList() {
		const modeKey = state.mode;
		toolHeader.querySelector("h3").textContent = modeKey === "rooms" ? "Polygonverkstad" : modeButtons.find((button) => button.dataset.modeButton === modeKey)?.textContent;
		const help = toolHeader.querySelector("button");
		if (help) help.hidden = modeKey !== "rooms";
		const maskModeKey = maskMode.value;
		const drawingMask = modeKey === "sight" && state.tool === "mask";
		const polygonMaskMode = drawingMask && ["add", "subtract"].includes(maskModeKey);
		const brushMaskMode = drawingMask && ["paint", "erase"].includes(maskModeKey);
		get("[data-tool-picker]").hidden = !get("[data-tool-picker]").childElementCount;
		get("[data-tool-controls]").hidden = !["sight", "lights"].includes(modeKey) || state.tool === "pan" || drawingMask;
		get("[data-mode-note]")?.remove();
		if (modeKey === "effects" || modeKey === "objects") {
			const note = document.createElement("p");
			note.dataset.modeNote = "";
			note.className = "muted";
			note.textContent = modeKey === "effects" ? "Förberett läge. PR #916 innehåller ingen kartbunden effektmodell." : "Förberett läge. Objektfunktioner ingår inte i den här versionen.";
			body.append(note);
		}
		let elements;
		if (tool.value === "light") elements = state.config.lights.map((light) => option(light.id, light.name));
		else if (tool.value === "surface") elements = state.config.geometry.filter((shape) => shape.light && !shape.closed && shape.points.length === 2).map((shape, i) => option(shape.id, (shape.face ? "Väggyta " : "Ljusblockerande sträcka ") + (i + 1)));
		else if (tool.value === "geometry") elements = state.config.geometry.map((shape, i) => option(shape.id, "Form " + (i + 1)));
		else elements = roster.map((c) => option(c._dbId, c.name || c.identity?.namn || c._dbId));
		menu.replaceChildren(option("", tool.value === "position" ? "Välj rollperson" : "Ny"), ...elements);
		menu.value = state.selected;
		const editingPosition = tool.value === "position";
		get("[data-token-style-control]").hidden = !editingPosition;
		tokenStyles.disabled = !state.loaded || !state.selected;
		tokenStyles.value = tokenStyle(state.selected);
		tokenDemo.hidden = !editingPosition || !astrid || !evalin;
		tokenDemo.disabled = !state.loaded;
		const lightList = get("[data-light-list]");
		lightList.hidden = state.mode !== "lights" || tool.value !== "light";
		lightList.replaceChildren(...state.config.lights.length ? state.config.lights.map((light) => {
			const row = document.createElement("button");
			row.type = "button";
			row.className = "kartakademin-light-row" + (light.id === state.selected ? " selected" : "");
			row.setAttribute("role", "option");
			row.setAttribute("aria-selected", String(light.id === state.selected));
			row.dataset.lightId = light.id;
			const title = document.createElement("strong");
			title.textContent = light.name || "Namnlös ljuskälla";
			const detail = document.createElement("span");
			detail.textContent = `${types[light.type]?.name || light.type || "Okänd typ"} · ${light.on ? "Tänd" : "Släckt"}`;
			row.append(title, detail);
			row.addEventListener("click", () => select(light.id));
			return row;
		}) : [Object.assign(document.createElement("p"), {
			className: "muted",
			textContent: "Inga ljuskällor ännu."
		})]);
		menu.closest("label").hidden = drawingMask || tool.value === "light" || state.tool === "pan" || [
			"rooms",
			"effects",
			"objects"
		].includes(state.mode);
		get("[data-mask-tools]").hidden = !drawingMask;
		get("[data-flood-panel]").hidden = !drawingMask || maskModeKey !== "flood";
		for (const button of root.querySelectorAll("[data-mask-tool]")) button.setAttribute("aria-pressed", String(button.dataset.maskTool === maskModeKey));
		for (const option of maskMode.options) option.hidden = !["add", "subtract"].includes(option.value);
		get("[data-brush-size]").hidden = !brushMaskMode;
		get("[data-mask-finish]").hidden = !polygonMaskMode;
		get("[data-mask-finish]").textContent = maskModeKey === "subtract" ? "Slutför borttagningspolygon" : "Slutför polygon";
		get("[data-mask-undo]").textContent = polygonMaskMode && maskPoints.length ? "Ångra polygonpunkt" : "Ångra maskändring";
		const light = state.config.lights.find((item) => item.id === state.selected);
		lightForm.hidden = !light || state.mode !== "lights" || tool.value !== "light";
		const wall = state.config.geometry.find((item) => item.id === state.selected);
		const surfaceActive = tool.value === "surface";
		get("[data-surface]").hidden = !surfaceActive;
		if (surfaceActive) {
			const hasFoot = wall && !redrawingSurface || state.points.length === 2;
			get("[data-surface-step]").textContent = hasFoot ? "Klicka på den målade väggsidans bortre kant. Framsidan vetter mot golvet på andra sidan fotlinjen." : state.points.length ? "Markera fotlinjens andra ände." : "Markera väggens fot mot golvet med två punkter eller välj en befintlig sträcka.";
			get("[data-surface-undo]").hidden = !state.points.length;
			get("[data-surface-redraw]").hidden = !wall || redrawingSurface;
			get("[data-surface-remove]").hidden = !wall?.face;
		}
		geoForm.hidden = state.mode !== "sight" || tool.value !== "geometry";
		const lightToolActive = state.mode === "lights" && state.tool === "light";
		get("[data-duplicate]").hidden = !lightToolActive;
		get("[data-duplicate]").disabled = !light;
		get("[data-new]").hidden = !lightToolActive;
		get("[data-new]").disabled = !lightToolActive;
		const remove = get("[data-remove]");
		const selectedGeometry = state.config.geometry.some((item) => item.id === state.selected);
		const selectedPosition = state.positions.some((item) => item.character_id === state.selected);
		const canRemoveLight = state.mode === "lights" && tool.value === "light" && Boolean(light);
		const canRemoveGeometry = state.mode === "sight" && tool.value === "geometry" && selectedGeometry;
		const canRemovePosition = state.mode === "lights" && tool.value === "position" && selectedPosition;
		remove.hidden = !(canRemoveLight || canRemoveGeometry || canRemovePosition);
		remove.disabled = remove.hidden;
		remove.textContent = canRemoveLight ? "Ta bort vald ljuskälla" : canRemoveGeometry ? "Ta bort vald hindergeometri" : "Ta bort kartposition";
		remove.classList.toggle("kartakademin-destructive", !remove.hidden);
		for (const input of lightForm.querySelectorAll("[name]")) {
			input.disabled = !light;
			if (input.type === "checkbox") input.checked = Boolean(light?.[input.name]);
			else input.value = light?.[input.name] ?? "";
		}
		const directional = ["solljus", "manljus"].includes(light?.type);
		get("[data-directional]").hidden = !directional;
		get("[data-beam-width]").hidden = !directional || !["parallel", "overhead"].includes(light?.beam);
		get("[data-beam-size]").hidden = !directional || !light?.beam;
		get("input[name=beamWidth]").value = light?.beamWidth ?? light?.range ?? 6;
		get("input[name=edgeSoftness]").value = light?.edgeSoftness ?? (light?.type === "manljus" ? 45 : 25);
		get("select[name=beam]").value = light?.beam ?? "";
		const shape = state.config.geometry.find((item) => item.id === state.selected);
		for (const field of geoForm.querySelectorAll("input")) field.checked = shape?.[field.name] ?? true;
	}
	state.updateAreas = (next) => {
		areas = next;
		state.studio?.render();
		if (get("[data-player]").checked) draw();
	};
	function drawCharacterTokens() {
		tokenLayer.replaceChildren();
		const previewArt = tool.value === "position" && tokenStyle(state.selected) === "battlepose" ? window.aleaCombatPaperDollMap?.renderMapToken(state.selected, 100) : "";
		tokenPreview.hidden = !previewArt;
		tokenPreview.querySelector("svg").innerHTML = previewArt || "";
		if (!state.layers.characters || get("[data-light-only]").checked) return;
		const screenScale = svg.getScreenCTM()?.a;
		if (!(screenScale > 0)) return;
		const interactive = tool.value === "position";
		for (const { character_id: id, position: [x, y] } of state.positions) {
			const character = roster.find((item) => item._dbId === id);
			if (!character) continue;
			const name = characterName(character);
			const selected = interactive && state.selected === id;
			const marker = node$1("g", {
				transform: `translate(${x} ${y})`,
				"data-character-token": id
			});
			const width = .6 * state.config.pixelsPerMeter;
			const art = tokenStyle(id) === "battlepose" ? window.aleaCombatPaperDollMap?.renderMapToken(id, width) : "";
			if (art) {
				marker.innerHTML = art;
				marker.append(node$1("ellipse", {
					rx: width / 2,
					ry: width / 4,
					fill: "transparent",
					stroke: selected ? "#ffe5a1" : "none",
					"vector-effect": "non-scaling-stroke"
				}));
			} else {
				const r = 15 / screenScale;
				const portrait = typeof getPortraitSrc === "function" ? getPortraitSrc(character) : character.portrait;
				const clipId = `kart-portrait-${id}`;
				const clip = node$1("clipPath", { id: clipId });
				clip.append(node$1("circle", { r }));
				marker.append(clip, node$1("circle", {
					r,
					fill: "#27483d"
				}));
				if (portrait) marker.append(node$1("image", {
					href: portrait,
					x: -r,
					y: -r,
					width: 2 * r,
					height: 2 * r,
					preserveAspectRatio: "xMidYMid slice",
					"clip-path": `url(#${clipId})`
				}));
				else {
					const initial = node$1("text", {
						"font-size": r,
						fill: "#fff2d4",
						"text-anchor": "middle",
						dy: ".35em"
					});
					initial.textContent = name.charAt(0);
					marker.append(initial);
				}
				marker.append(node$1("circle", {
					r,
					fill: "none",
					stroke: selected ? "#ffe5a1" : "#bb9153",
					"stroke-width": selected ? 3 : 2,
					"vector-effect": "non-scaling-stroke"
				}));
			}
			const title = node$1("title", {});
			title.textContent = tokenStyle(id) === "battlepose" && !art ? name + " · Battlepose eller High Angle-bas saknas" : name;
			marker.append(title);
			if (interactive) {
				marker.setAttribute("tabindex", "0");
				marker.setAttribute("role", "button");
				marker.setAttribute("aria-label", name);
				marker.addEventListener("keydown", (event) => {
					if (!["Enter", " "].includes(event.key)) return;
					event.preventDefault();
					select(id);
				});
			}
			tokenLayer.append(marker);
		}
		tokenLayer.classList.toggle("kartakademin-tokens-interactive", interactive);
	}
	function draw(moving = null) {
		const lightOnly = get("[data-light-only]").checked;
		const discovery = get("[data-player]").checked;
		board.classList.toggle("kartakademin-light-only", lightOnly);
		state.view?.renderer?.update(state.config, areas, state.positions, lightOnly || !discovery, moving);
		get("[data-map-scale]").textContent = `${state.config.pixelsPerMeter.toLocaleString("sv-SE", { maximumFractionDigits: 2 })} px/m`;
		updateMaskOverlay();
		const roomGroup = svg.querySelector("#mapAreaRoomLayer");
		if (roomGroup) roomGroup.style.display = state.layers.rooms ? "" : "none";
		academyLayer.replaceChildren();
		drawCharacterTokens();
		drawMeasurement();
		if (lightOnly) return;
		if ((state.layers.sight || state.layers.solid) && tool.value === "mask" && maskPoints.length) {
			academyLayer.append(node$1("polyline", {
				points: maskPoints.map((p) => p.join(",")).join(" "),
				fill: "none",
				stroke: "#53ffc4",
				"stroke-width": 2
			}));
			for (const [x, y] of maskPoints) academyLayer.append(node$1("circle", {
				cx: x,
				cy: y,
				r: map.width / 220,
				fill: "#53ffc4"
			}));
		}
		if (state.layers.solid && state.mode === "sight") for (const [x, y] of islands) academyLayer.append(node$1("circle", {
			cx: x,
			cy: y,
			r: map.width / 165,
			fill: "none",
			stroke: "#ffde69",
			"stroke-width": 2
		}));
		if (state.layers.lights) for (const shape of state.config.geometry) {
			if (!shape.face || !shape.light) continue;
			const corners = [...shape.points, ...shape.face.slice().reverse()];
			academyLayer.append(node$1("polygon", {
				points: corners.map((p) => p.join(",")).join(" "),
				fill: "#e3ae5229",
				stroke: shape.id === state.selected ? "#fff2ac" : "#d6a65a",
				"stroke-width": 1
			}));
		}
		if (state.tool === "surface") {
			const points = state.points.length ? state.points : state.config.geometry.find((g) => g.id === state.selected)?.points || [];
			for (const [cx, cy] of points) academyLayer.append(node$1("circle", {
				cx,
				cy,
				r: map.width / 240,
				fill: "#ffe897"
			}));
			if (points.length === 2) academyLayer.append(node$1("line", {
				x1: points[0][0],
				y1: points[0][1],
				x2: points[1][0],
				y2: points[1][1],
				stroke: "#ffe897",
				"stroke-width": 2
			}));
		}
		if (state.layers.solid) for (const shape of state.config.geometry) academyLayer.append(node$1(shape.closed ? "polygon" : "polyline", {
			points: shape.points.map((p) => p.join(",")).join(" "),
			fill: shape.closed ? "#dc86452a" : "none",
			stroke: shape.id === state.selected ? "#fff2ac" : "#ed9557",
			"stroke-width": 2
		}));
		if (state.layers.solid) for (const point of state.points) academyLayer.append(node$1("circle", {
			cx: point[0],
			cy: point[1],
			r: map.width / 200,
			fill: "#ffe897"
		}));
		if (state.layers.solid && state.points.length) academyLayer.append(node$1("polyline", {
			points: state.points.map((p) => p.join(",")).join(" "),
			fill: "none",
			stroke: "#ffe897",
			"stroke-width": 2
		}));
		const characterMarkers = state.positions.map((position) => {
			const attached = state.config.lights.filter((light) => light.characterId === position.character_id);
			const selectedAttached = attached.find((light) => light.id === state.selected);
			return {
				id: position.character_id,
				lightIds: attached.map((light) => light.id),
				position: position.position,
				color: selectedAttached?.color || attached[0]?.color || "#66d8ff",
				character: true
			};
		});
		const markers = state.layers.lights ? [...state.config.lights.filter((light) => !light.characterId).map((light) => ({
			id: light.id,
			lightIds: [light.id],
			position: light.position,
			color: light.color
		})), ...tool.value === "position" ? [] : characterMarkers.filter((marker) => marker.lightIds.length)] : [];
		for (const marker of markers) {
			const markerNode = node$1("circle", {
				cx: marker.position[0],
				cy: marker.position[1],
				r: map.width / 130,
				fill: marker.color,
				stroke: marker.lightIds.includes(state.selected) ? "#fff" : "#36312b",
				"stroke-width": 2,
				tabindex: 0,
				role: "button",
				"aria-label": marker.character ? `Rollperson med ${marker.lightIds.length} ljus` : "Välj ljuskälla"
			});
			if (state.mode !== "lights" || tool.value !== "light") {
				markerNode.removeAttribute("tabindex");
				markerNode.removeAttribute("role");
			} else markerNode.style.pointerEvents = "all";
			markerNode.dataset.lightIds = marker.lightIds.join(",");
			markerNode.dataset.characterMarker = String(Boolean(marker.character));
			markerNode.addEventListener("keydown", (event) => {
				if (state.mode !== "lights" || tool.value !== "light") return;
				if (!["Enter", " "].includes(event.key)) return;
				const id = marker.lightIds.find((lightId) => state.config.lights.some((light) => light.id === lightId));
				if (!id) return;
				event.preventDefault();
				select(id);
			});
			academyLayer.append(markerNode);
		}
		const observer = state.positions.find((p) => p.character_id === state.selected);
		const freeSight = prepareFreeSight(map.width, map.height, state.config.freeSight);
		if (tool.value === "position" && observer && freeSight && isFree(freeSight, observer.position) && !isBlocked(state.config.geometry, observer.position, "sight")) {
			const sight = visibilityPolygon(observer.position, Math.hypot(map.width, map.height), blockers(state.config.geometry, "sight"), 0, 360, freeSight);
			academyLayer.prepend(node$1("polygon", {
				points: sight.map((p) => p.join(",")).join(" "),
				fill: "#66d8ff22",
				stroke: "#66d8ff",
				"stroke-width": 1
			}));
		}
	}
	function select(id) {
		redrawingSurface = false;
		state.selected = id;
		state.points = [];
		refreshList();
		draw();
	}
	function moveCharacter(id, point) {
		const origin = state.positions.find((position) => position.character_id === id)?.position;
		if (!canMove(state.config.geometry, origin, point)) return false;
		if (origin?.[0] === point[0] && origin?.[1] === point[1]) return true;
		state.positions = [...state.positions.filter((position) => position.character_id !== id), {
			character_id: id,
			position: point
		}];
		state.changedPositions.add(id);
		markDirty();
		return true;
	}
	function moveLight(light, point) {
		if (light.characterId) return moveCharacter(light.characterId, point);
		light.position = point;
		markDirty();
		return true;
	}
	function setTokenStyle(id, style) {
		state.config.characterTokenStyles = {
			...state.config.characterTokenStyles,
			[id]: style
		};
		markDirty();
		loadTokenArt();
	}
	function loadTokenArt() {
		if (!Object.values(state.config.characterTokenStyles ?? {}).includes("battlepose")) return;
		const paperDoll = window.aleaCombatPaperDollMap;
		if (!paperDoll) return;
		paperDoll.loadMapTokens().then(() => Promise.all(Object.entries(state.config.characterTokenStyles ?? {}).filter(([, style]) => style === "battlepose").map(([id]) => paperDoll.prepareMapToken(id)))).then(() => {
			if (editor === state) drawCharacterTokens();
		});
	}
	tokenStyles.onchange = (event) => {
		event.stopPropagation();
		if (!state.loaded || !state.selected) return;
		setTokenStyle(state.selected, tokenStyles.value);
		drawCharacterTokens();
	};
	tokenDemo.onclick = () => {
		if (!state.loaded || !astrid || !evalin) return;
		const hasPosition = (character) => state.positions.some((position) => position.character_id === character._dbId);
		const hasFreeSight = mask.cells.some(Boolean);
		const eligible = (point) => !isBlocked(state.config.geometry, point, "movement") && (!hasFreeSight || isFree(mask, point));
		const available = Array.from({ length: 576 }, (_, i) => [(i % 24 + .5) * map.width / 24, (Math.floor(i / 24) + .5) * map.height / 24]).filter(eligible);
		const inRoom = (point) => areas.some((area) => {
			const shape = area.shape_data;
			return shape && (area.shape_type === "rect" ? point[0] > shape.x && point[0] < shape.x + shape.width && point[1] > shape.y && point[1] < shape.y + shape.height : Array.isArray(shape.points) && contains(shape.points, point));
		});
		const astridPoint = available.find(inRoom);
		const evalinPoint = available.filter(([x, y]) => x > map.width * .5 && y > map.height * .5).sort((a, b) => Math.hypot(a[0] - map.width * .85, a[1] - map.height * .85) - Math.hypot(b[0] - map.width * .85, b[1] - map.height * .85))[0];
		if (!hasPosition(astrid) && !astridPoint || !hasPosition(evalin) && !evalinPoint) return announce("Ingen lämplig plats hittades i ett rum och nedre högra delen. Placera rollpersonerna manuellt.");
		if (!hasPosition(astrid)) moveCharacter(astrid._dbId, astridPoint);
		if (!hasPosition(evalin)) moveCharacter(evalin._dbId, evalinPoint);
		setTokenStyle(astrid._dbId, "portrait");
		setTokenStyle(evalin._dbId, "battlepose");
		select(evalin._dbId);
	};
	const initialize = async () => {
		if (state.initializing) return;
		state.initializing = true;
		try {
			if (!state.loaded) {
				const data = await load$1(map);
				if (editor !== state) return;
				state.config = {
					...defaults(),
					...data.config || { lightingModel: "painted" }
				};
				state.revision = data.revision ?? 0;
				state.positions = data.positions;
				mask = createMask(map.width, map.height, state.config.freeSight);
				history = maskHistory(mask.cells);
				maskOverlay.width = mask.width;
				maskOverlay.height = mask.height;
				state.config.freeSight ??= serializeMask(mask);
				state.loaded = true;
				loadTokenArt();
			}
			for (const input of settings.querySelectorAll("[data-config]")) {
				const value = state.config[input.dataset.config];
				if (input.type === "radio") input.checked = input.value === value;
				else if (input.dataset.config === "pixelsPerMeter") input.value = Number((map.width / value).toPrecision(10));
				else input.value = input.dataset.config === "darkness" ? value * 100 : value ?? 0;
			}
			refreshList();
			state.studio?.render();
			if (!body.hidden) {
				state.view = mount$2(board, {
					...map,
					image_url: imageUrl
				});
				await state.view.ready;
				if (editor === state) draw();
			}
		} catch (error) {
			announce("Förhandsvisningen kunde inte öppnas: " + error.message);
		} finally {
			state.initializing = false;
		}
	};
	const onChange = (event) => {
		const input = event.target;
		if (input === menu) return select(menu.value);
		if (input === mode) {
			state.mode = mode.value;
			toolPanel.inert = state.mode !== "rooms" && get("[data-light-only]").checked;
			claimEditPointer();
			state.selected = "";
			for (const button of modeButtons) button.setAttribute("aria-selected", String(button.dataset.modeButton === state.mode));
			refreshToolPicker(state.mode === "rooms" ? "room" : state.mode === "sight" ? "mask" : state.mode === "lights" ? "light" : "pan");
			state.points = [];
			maskPoints.length = 0;
			resetFlood();
			refreshList();
			draw();
			state.studio?.render();
			return;
		}
		if (input.dataset.layer) return state.setLayer(input.dataset.layer, input.checked);
		if (input === maskMode || input === zoom || input.dataset.flood) return;
		if (input === tool) {
			claimEditPointer();
			refreshToolPicker(tool.value);
			if (tool.value !== "mask") resetFlood();
			maskPoints.length = 0;
			refreshList();
			draw();
			state.studio?.render();
			return select("");
		}
		const key = input.dataset.config;
		if (key) {
			if (!input.reportValidity()) return;
			if (key === "pixelsPerMeter") state.config[key] = map.width / input.valueAsNumber;
			else state.config[key] = key === "environment" ? input.value : input.valueAsNumber / (key === "darkness" ? 100 : 1);
			markDirty();
		} else if (lightForm.contains(input)) {
			const light = state.config.lights.find((item) => item.id === state.selected);
			if (!light || !input.reportValidity()) return;
			light[input.name] = input.type === "checkbox" ? input.checked : input.type === "number" ? input.valueAsNumber : input.value;
			if (input.name === "type") {
				const preset = types[light.type];
				if (Object.values(types).some((type) => light.name.startsWith(type.name + " ") && /^\d+$/.test(light.name.slice(type.name.length + 1)))) light.name = nextName(preset, light.id);
				Object.assign(light, {
					color: preset.color,
					aperture: preset.aperture ?? 360,
					motion: preset.motion ?? 0
				});
				if (["solljus", "manljus"].includes(light.type)) {
					light.beam = "cone";
					light.intensity = light.type === "manljus" ? .65 : 1;
					light.edgeSoftness = light.type === "manljus" ? 45 : 25;
				} else light.beam = "";
			}
			markDirty();
			if (input.name === "name" || input.name === "type" || input.name === "on" || input.name === "beam") refreshList();
		} else if (geoForm.contains(input)) {
			const shape = state.config.geometry.find((item) => item.id === state.selected);
			if (shape && input.name !== "closed") {
				shape[input.name] = input.checked;
				markDirty();
			}
		}
		draw();
	};
	root.onchange = leftPanel.onchange = onChange;
	get("[data-light-only]").onchange = () => {
		toolPanel.inert = get("[data-light-only]").checked && state.mode !== "rooms";
		draw();
		state.studio?.render();
	};
	get("[data-reset-north]").onclick = () => {
		const north = get("[data-config=\"north\"]");
		north.value = "0";
		north.dispatchEvent(new Event("change", { bubbles: true }));
	};
	for (const button of root.querySelectorAll("[data-mask-tool]")) button.onclick = () => {
		claimEditPointer();
		maskMode.value = button.dataset.maskTool;
		maskMode.dispatchEvent(new Event("change"));
	};
	get("[data-new]").onclick = () => {
		select("");
	};
	get("[data-undo]").onclick = () => {
		state.points.pop();
		draw();
	};
	get("[data-finish]").onclick = () => {
		const flags = Object.fromEntries([...geoForm.querySelectorAll("input")].map((input) => [input.name, input.checked]));
		if (state.points.length < (flags.closed ? 3 : 2)) return announce("Rita fler punkter.");
		const id = state.selected || crypto.randomUUID();
		const shape = {
			id,
			points: state.points,
			...flags
		};
		const previous = state.config.geometry.find((item) => item.id === id);
		if (previous?.face && !shape.closed) {
			const face = replaceWallFoot(previous, shape.points);
			if (face) shape.face = face;
		}
		state.config.geometry = [...state.config.geometry.filter((item) => item.id !== id), shape];
		markDirty();
		select(id);
	};
	get("[data-surface-redraw]").onclick = () => {
		redrawingSurface = true;
		state.points = [];
		refreshList();
		draw();
	};
	get("[data-surface-undo]").onclick = () => {
		state.points.pop();
		refreshList();
		draw();
	};
	get("[data-surface-remove]").onclick = () => {
		const shape = state.config.geometry.find((item) => item.id === state.selected);
		if (shape?.face) {
			delete shape.face;
			markDirty();
			select(shape.id);
		}
	};
	function placeSurface(point) {
		const existing = state.config.geometry.find((item) => item.id === state.selected);
		const foot = existing && !redrawingSurface ? existing.points : state.points;
		if (foot.length < 2) {
			if (foot.length && Math.hypot(point[0] - foot[0][0], point[1] - foot[0][1]) < 1) return;
			state.points.push(point);
			refreshList();
			draw();
			return;
		}
		const face = paintedEdge(foot, point);
		if (!face || face.some(([x, y]) => x < 0 || y < 0 || x > map.width || y > map.height)) return announce("Välj en bortre kant på kartan, minst en kartpixel från fotlinjen.");
		const shape = existing ?? {
			id: crypto.randomUUID(),
			light: true,
			sight: true,
			movement: true,
			closed: false
		};
		shape.points = foot;
		shape.face = face;
		if (!existing) state.config.geometry.push(shape);
		state.config.lightingModel = "painted";
		markDirty();
		select(shape.id);
		announce("Väggytan är markerad.");
	}
	get("[data-remove]").onclick = async () => {
		const light = state.mode === "lights" && tool.value === "light" && state.config.lights.some((item) => item.id === state.selected);
		const geometry = state.mode === "sight" && tool.value === "geometry" && state.config.geometry.some((item) => item.id === state.selected);
		const position = state.mode === "lights" && tool.value === "position" && state.positions.some((item) => item.character_id === state.selected);
		const confirmation = removalConfirmation(state.mode, tool.value);
		if (!light && !geometry && !position || !confirmation) return;
		if (!await window.askConfirm(confirmation.title, confirmation.message, confirmation.actionLabel, true)) return;
		if (light) state.config.lights = state.config.lights.filter((item) => item.id !== state.selected);
		else if (geometry) state.config.geometry = state.config.geometry.filter((item) => item.id !== state.selected);
		else {
			state.positions = state.positions.filter((item) => item.character_id !== state.selected);
			state.changedPositions.add(state.selected);
		}
		markDirty();
		select("");
	};
	function nextName(preset, except) {
		let number = 1;
		while (state.config.lights.some((light) => light.id !== except && light.name === preset.name + " " + number)) number++;
		return preset.name + " " + number;
	}
	function addLight(position, source) {
		const type = source?.type || "fackla", preset = types[type];
		const id = crypto.randomUUID();
		state.config.lights.push({
			type,
			intensity: 1,
			range: 6,
			height: 1.5,
			direction: 0,
			aperture: preset.aperture ?? 360,
			inclination: 45,
			motion: preset.motion ?? 0,
			color: preset.color,
			on: true,
			characterId: "",
			...source,
			id,
			name: nextName(preset),
			position
		});
		markDirty();
		select(id);
	}
	get("[data-duplicate]").onclick = () => {
		const light = state.config.lights.find((item) => item.id === state.selected);
		if (light) addLight(light.position.slice(), light);
	};
	modeButtons.forEach((button) => button.addEventListener("click", () => {
		mode.value = button.dataset.modeButton;
		mode.dispatchEvent(new Event("change", { bubbles: true }));
	}));
	state.setLayer = (layer, visible) => {
		const input = get(`[data-layer="${layer}"]`);
		if (!input) return;
		state.layers[layer] = input.checked = visible;
		draw();
		state.studio?.render();
	};
	let offsetX = 0, offsetY = 0;
	const fitScale = () => Math.min(viewport.clientWidth / map.width, viewport.clientHeight / map.height);
	function positionBoard() {
		get("[data-zoom-percent]").value = Math.round(zoom.valueAsNumber * 100) + " %";
		const scale = fitScale() * zoom.valueAsNumber;
		const width = map.width * scale;
		const height = map.height * scale;
		offsetX = Math.max(-width / 2, Math.min(width / 2, offsetX));
		offsetY = Math.max(-height / 2, Math.min(height / 2, offsetY));
		board.style.width = `${width}px`;
		board.style.left = `${(viewport.clientWidth - width) / 2 + offsetX}px`;
		board.style.top = `${(viewport.clientHeight - height) / 2 + offsetY}px`;
		if (!pan) drawCharacterTokens();
	}
	function setZoom(value, x, y, previous = zoom.valueAsNumber) {
		const rect = viewport.getBoundingClientRect();
		const centerX = rect.left + rect.width / 2;
		const centerY = rect.top + rect.height / 2;
		zoom.value = String(Math.max(Number(zoom.min), Math.min(Number(zoom.max), value)));
		const ratio = zoom.valueAsNumber / previous;
		offsetX = (offsetX + centerX - (x ?? centerX)) * ratio - centerX + (x ?? centerX);
		offsetY = (offsetY + centerY - (y ?? centerY)) * ratio - centerY + (y ?? centerY);
		positionBoard();
		state.studio?.render();
	}
	let sliderZoom = 1;
	function resetView() {
		zoom.value = String(sliderZoom = 1);
		offsetX = offsetY = 0;
		positionBoard();
		state.studio?.render();
	}
	zoom.oninput = () => {
		setZoom(zoom.valueAsNumber, void 0, void 0, sliderZoom);
		sliderZoom = zoom.valueAsNumber;
	};
	const zoomBy = (factor, x, y) => {
		setZoom(zoom.valueAsNumber * factor, x, y);
		sliderZoom = zoom.valueAsNumber;
	};
	get("[data-zoom-in]").onclick = () => zoomBy(1.25);
	get("[data-zoom-out]").onclick = () => zoomBy(1 / 1.25);
	get("[data-reset-view]").onclick = resetView;
	const updateWorkspaceTop = () => {
		const pageTop = workspace.getBoundingClientRect().top + window.scrollY;
		workspace.style.setProperty("--kartakademin-top", `${pageTop}px`);
	};
	const header = document.querySelector(".alea-app-header");
	const resize = new ResizeObserver((entries) => {
		if (entries.some((entry) => entry.target !== viewport)) updateWorkspaceTop();
		positionBoard();
	});
	resize.observe(viewport);
	resize.observe(get(".kartakademin-header"));
	if (header) resize.observe(header);
	updateWorkspaceTop();
	positionBoard();
	const viewOptions = { signal: viewEvents.signal };
	window.addEventListener("resize", updateWorkspaceTop, viewOptions);
	const hand = get("[data-pan-tool]");
	const toolButtons = "#mapAreaRemoveVertexBtn, [data-room-mode], [data-gap-edges], [data-room-id], [data-pan-tool], [data-ruler-tool], [data-mode-button], [data-tool-choice], [data-mask-tool]";
	let toolTap = null;
	workspace.addEventListener("touchstart", (event) => {
		const button = event.target.closest?.(toolButtons);
		const touch = event.touches[0];
		toolTap = event.touches.length === 1 && button && !button.disabled && !button.closest("[inert]") ? {
			button,
			id: touch.identifier,
			x: touch.clientX,
			y: touch.clientY
		} : null;
	}, {
		...viewOptions,
		passive: true
	});
	const withinTap = (touch) => toolTap && touch.identifier === toolTap.id && Math.hypot(touch.clientX - toolTap.x, touch.clientY - toolTap.y) <= 8;
	workspace.addEventListener("touchmove", (event) => {
		if (event.touches.length !== 1 || !withinTap(event.touches[0])) toolTap = null;
	}, {
		...viewOptions,
		passive: true
	});
	workspace.addEventListener("touchcancel", () => {
		toolTap = null;
	}, viewOptions);
	workspace.addEventListener("pointercancel", (event) => {
		if (event.pointerType === "touch") toolTap = null;
	}, viewOptions);
	window.addEventListener("scroll", () => {
		toolTap = null;
	}, {
		...viewOptions,
		capture: true,
		passive: true
	});
	workspace.addEventListener("touchend", (event) => {
		const touch = event.changedTouches[0];
		const button = toolTap?.button;
		const tapped = button && !event.touches.length && withinTap(touch);
		toolTap = null;
		if (!tapped || !event.cancelable || event.defaultPrevented || button.disabled || button.closest("[inert]") || !button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) return;
		event.preventDefault();
		button.focus({ preventScroll: true });
		button.click();
	}, {
		...viewOptions,
		passive: false
	});
	function pointerTool() {
		if (spaceDown || pan) return "pan";
		return viewTool || (state.tool === "pan" ? "pan" : "");
	}
	function syncPointerTools(renderRooms = true) {
		const active = pointerTool();
		hand.setAttribute("aria-pressed", String(active === "pan"));
		ruler.setAttribute("aria-pressed", String(active === "ruler"));
		viewport.classList.toggle("kartakademin-can-pan", active === "pan");
		viewport.classList.toggle("kartakademin-ruler-active", active === "ruler");
		viewport.classList.toggle("kartakademin-panning", Boolean(pan));
		for (const button of get("[data-tool-picker]").children) button.setAttribute("aria-pressed", String(!active && button.dataset.toolChoice === state.tool));
		if (renderRooms) state.studio?.render();
	}
	function drawMeasurement() {
		rulerLayer.replaceChildren();
		measurementOutput.hidden = !measurement;
		get("[data-calibrate-ten]").hidden = !measurement || measurement.pointerId !== null || Math.hypot(measurement.end[0] - measurement.start[0], measurement.end[1] - measurement.start[1]) < 1;
		if (!measurement) return;
		const { start, end } = measurement;
		rulerLayer.append(node$1("line", {
			x1: start[0],
			y1: start[1],
			x2: end[0],
			y2: end[1],
			stroke: "#ffe09c",
			"stroke-width": 3,
			"vector-effect": "non-scaling-stroke"
		}));
		measurementOutput.textContent = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 2 }).format(mapDistanceMeters(start, end, state.config.pixelsPerMeter)) + " m";
	}
	get("[data-calibrate-ten]").onclick = () => {
		if (!measurement || !state.loaded) return;
		const ppm = Math.hypot(measurement.end[0] - measurement.start[0], measurement.end[1] - measurement.start[1]) / 10;
		if (!(ppm > 0)) return;
		state.config.pixelsPerMeter = ppm;
		get("[data-config=\"pixelsPerMeter\"]").value = Number((map.width / ppm).toPrecision(10));
		markDirty();
		draw();
	};
	function setViewTool(next) {
		viewTool = next;
		if (next !== "ruler" && measurement) {
			const pointer = measurement.pointerId;
			measurement = null;
			if (pointer != null && viewport.hasPointerCapture(pointer)) viewport.releasePointerCapture(pointer);
			drawMeasurement();
		}
		syncPointerTools();
	}
	function claimEditPointer() {
		if (pan) {
			const pointer = pan.pointerId;
			pan = null;
			if (viewport.hasPointerCapture(pointer)) viewport.releasePointerCapture(pointer);
		}
		spaceDown = false;
		setViewTool("");
	}
	hand.onclick = () => setViewTool(viewTool === "pan" ? "" : "pan");
	ruler.onclick = () => setViewTool(viewTool === "ruler" ? "" : "ruler");
	viewport.addEventListener("wheel", (event) => {
		if (!event.target.closest("#mapAreaCanvas")) return;
		event.preventDefault();
		const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1);
		zoomBy(Math.exp(-delta * .002), event.clientX, event.clientY);
	}, {
		...viewOptions,
		passive: false
	});
	window.addEventListener("keydown", (event) => {
		if (event.key === "Escape" && viewTool) {
			setViewTool("");
			event.preventDefault();
			return;
		}
		if (event.code !== "Space" || event.repeat || event.target.closest?.("input, select, textarea, [contenteditable]")) return;
		if (!viewport.matches(":hover") && event.target.closest?.("button, summary, [role=\"button\"]")) return;
		spaceDown = true;
		syncPointerTools();
		event.preventDefault();
	}, viewOptions);
	function releaseSpace() {
		if (!spaceDown) return;
		spaceDown = false;
		syncPointerTools();
	}
	window.addEventListener("keyup", (event) => {
		if (event.code === "Space") releaseSpace();
	}, viewOptions);
	window.addEventListener("blur", releaseSpace, viewOptions);
	viewport.addEventListener("pointerdown", (event) => {
		if (pan || !event.isPrimary) return;
		suppressPanClick = false;
		if (stroke || lightDrag || event.button === 1 && event.buttons & 1) return;
		if (!(event.button === 1 || event.button === 0 && pointerTool() === "pan")) {
			if (viewTool !== "ruler" || event.button !== 0) return;
			event.stopPropagation();
			event.preventDefault();
			suppressPanClick = true;
			const start = brushPoint(event);
			if (!start) return;
			measurement = {
				start,
				end: start,
				pointerId: event.pointerId
			};
			viewport.setPointerCapture(event.pointerId);
			drawMeasurement();
			return;
		}
		event.stopPropagation();
		event.preventDefault();
		pan = {
			pointerId: event.pointerId,
			x: event.clientX,
			y: event.clientY,
			left: offsetX,
			top: offsetY
		};
		suppressPanClick = true;
		viewport.setPointerCapture(event.pointerId);
		syncPointerTools();
	}, {
		...viewOptions,
		capture: true
	});
	viewport.addEventListener("pointermove", (event) => {
		if (measurement?.pointerId === event.pointerId) {
			const end = brushPoint(event, true);
			if (end) {
				measurement.end = end;
				drawMeasurement();
			}
			return;
		}
		if (pan?.pointerId !== event.pointerId) return;
		event.stopPropagation();
		offsetX = pan.left + event.clientX - pan.x;
		offsetY = pan.top + event.clientY - pan.y;
		positionBoard();
	}, viewOptions);
	function finishPan(event) {
		if (measurement?.pointerId === event.pointerId) {
			if (event.type === "pointercancel") measurement = null;
			else {
				if (event.type === "pointerup") measurement.end = brushPoint(event, true) ?? measurement.end;
				measurement.pointerId = null;
			}
			drawMeasurement();
			return;
		}
		if (pan?.pointerId !== event.pointerId) return;
		event.stopPropagation();
		pan = null;
		syncPointerTools();
	}
	for (const type of [
		"pointerup",
		"pointercancel",
		"lostpointercapture"
	]) viewport.addEventListener(type, finishPan, viewOptions);
	for (const type of [
		"click",
		"dblclick",
		"auxclick",
		"contextmenu"
	]) viewport.addEventListener(type, (event) => {
		if (!suppressPanClick && viewTool !== "ruler" && !get("[data-light-only]").checked) return;
		event.preventDefault();
		event.stopPropagation();
	}, {
		...viewOptions,
		capture: true
	});
	viewport.addEventListener("pointerdown", (event) => {
		if (get("[data-light-only]").checked) event.stopPropagation();
	}, {
		...viewOptions,
		capture: true
	});
	if (roomData) {
		state.studio = mountPolygonStudio({
			map,
			svg,
			toolbar,
			roomList,
			roomNotice,
			...roomData,
			dbJson,
			getAreas: () => areas,
			getWalls: () => state.layers.sight ? state.config.geometry.filter((shape) => shape.points?.length >= 2) : [],
			inRoomMode: () => state.mode === "rooms",
			isVisible: () => state.layers.rooms && !get("[data-light-only]").checked,
			canPoint: () => !state.saving && !pointerTool(),
			pointerTool,
			claimRoomPointer() {
				if (state.tool !== "room") refreshToolPicker("room");
				const lightOnly = get("[data-light-only]");
				if (lightOnly.checked) {
					lightOnly.checked = false;
					toolPanel.inert = false;
					draw();
				}
				if (!state.layers.rooms) state.setLayer("rooms", true);
				claimEditPointer();
			},
			changed(next) {
				state.updateAreas(next);
				roomData.changed(next);
			},
			centerOn([x, y]) {
				const scale = fitScale() * zoom.valueAsNumber;
				offsetX = (map.width / 2 - x) * scale;
				offsetY = (map.height / 2 - y) * scale;
				positionBoard();
			}
		});
		state.studio.render();
	}
	refreshToolPicker("room");
	for (const button of modeButtons) button.setAttribute("aria-selected", String(button.dataset.modeButton === state.mode));
	refreshList();
	initialize();
	maskMode.onchange = () => {
		resetFlood();
		maskPoints.length = 0;
		refreshList();
		draw();
	};
	get("[data-find-islands]").onclick = () => {
		const limit = get("[data-island-size]");
		if (!mask || !limit.reportValidity()) return;
		islands = findSmallSolidIslands(mask, limit.valueAsNumber);
		get("[data-island-status]").textContent = `${islands.length} små Solid-områden markerade.`;
		draw();
	};
	get("[data-mask-undo]").onclick = () => {
		if (maskPoints.length) {
			maskPoints.pop();
			refreshList();
			draw();
		} else if (history.undo()) {
			clearIslands();
			state.config.freeSight = serializeMask(mask);
			markDirty();
			draw();
		}
	};
	get("[data-mask-redo]").onclick = () => {
		if (history.redo()) {
			clearIslands();
			state.config.freeSight = serializeMask(mask);
			markDirty();
			draw();
		}
	};
	get("[data-mask-reset]").onclick = async () => {
		if (!state.loaded || !mask) return;
		if (!await resetFreeSight(mask, history, state.config, () => window.askConfirm("Nollställ fri sikt", "Vill du ta bort all markerad fri sikt på den här kartan? Hela kartan kommer att återgå till Solid. Ljuskällor, rum och andra kartlager påverkas inte.", "Nollställ fri sikt", true))) return;
		clearIslands();
		maskPoints.length = 0;
		resetFlood();
		markDirty();
		draw();
	};
	get("[data-mask-finish]").onclick = () => {
		if (maskPoints.length < 3) return;
		const before = mask.cells.slice();
		polygonMask(mask, maskPoints, Number(maskMode.value === "add"));
		maskPoints.length = 0;
		commitMask(before);
	};
	let lightDrag = null;
	let skipLightClick = false;
	svg.onpointerdown = (event) => {
		if (!state.loaded || !event.isPrimary || event.button !== 0 || pan) return;
		if (tool.value === "light" && !state.layers.lights) return;
		const token = event.target.closest?.("[data-character-token]");
		if (tool.value === "position" && token) {
			const id = token.dataset.characterToken;
			const position = state.positions.find((item) => item.character_id === id)?.position;
			const point = brushPoint(event, true);
			if (!point || !position) return;
			select(id);
			lightDrag = {
				characterId: id,
				pointerId: event.pointerId,
				moved: true,
				offset: [position[0] - point[0], position[1] - point[1]]
			};
			svg.setPointerCapture(event.pointerId);
			event.preventDefault();
			return;
		}
		const marker = event.target.closest?.("[data-light-ids]");
		if (state.mode === "lights" && tool.value === "light" && marker) {
			const ids = marker.dataset.lightIds.split(",").filter(Boolean);
			if (!ids.length) return;
			const light = ids.includes(state.selected) ? state.config.lights.find((item) => item.id === state.selected) : state.config.lights.find((item) => item.id === ids[0]);
			if (!light) return;
			select(light.id);
			lightDrag = {
				id: light.id,
				pointerId: event.pointerId,
				moved: false,
				x: event.clientX,
				y: event.clientY
			};
			svg.setPointerCapture(event.pointerId);
			event.preventDefault();
			return;
		}
		if (state.mode !== "sight" || tool.value !== "mask" || !["paint", "erase"].includes(maskMode.value)) return;
		const point = brushPoint(event);
		const size = get("[data-radius]");
		if (!point || !size.reportValidity()) return;
		stroke = {
			before: mask.cells.slice(),
			point,
			radius: size.valueAsNumber,
			value: Number(maskMode.value === "paint")
		};
		svg.setPointerCapture(event.pointerId);
		paintMask(mask, point, point, stroke.radius, stroke.value);
		updateMaskOverlay();
	};
	svg.onpointermove = (event) => {
		if (!event.isPrimary) return;
		if (lightDrag?.pointerId === event.pointerId) {
			const point = brushPoint(event);
			if (!point) return;
			if (lightDrag.characterId) {
				const [dx, dy] = lightDrag.offset;
				const destination = [Math.max(0, Math.min(map.width - .001, point[0] + dx)), Math.max(0, Math.min(map.height - .001, point[1] + dy))];
				if (moveCharacter(lightDrag.characterId, destination)) draw(lightDrag);
				return;
			}
			const light = state.config.lights.find((item) => item.id === lightDrag.id);
			if (!light || !moveLight(light, point)) return;
			lightDrag.moved ||= Math.hypot(event.clientX - lightDrag.x, event.clientY - lightDrag.y) > 3;
			draw(lightDrag);
			return;
		}
		if (!stroke) return;
		const point = brushPoint(event, true);
		if (!point) return;
		paintMask(mask, stroke.point, point, stroke.radius, stroke.value);
		stroke.point = point;
		updateMaskOverlay();
	};
	svg.onpointerup = svg.onlostpointercapture = (event) => {
		if (lightDrag?.pointerId === event?.pointerId) {
			if (lightDrag.moved) {
				if (!lightDrag.characterId) markDirty();
				skipLightClick = true;
				requestAnimationFrame(() => {
					skipLightClick = false;
				});
			}
			lightDrag = null;
			draw();
			return;
		}
		if (!stroke) return;
		const { before } = stroke;
		stroke = null;
		commitMask(before);
	};
	svg.addEventListener("click", (event) => {
		if (skipLightClick) {
			skipLightClick = false;
			return;
		}
		if (!state.loaded || [
			"rooms",
			"effects",
			"objects"
		].includes(state.mode) || tool.value === "pan") return;
		if (tool.value === "light" && !state.layers.lights) return;
		const point = brushPoint(event);
		if (!point) return;
		const clickedMarker = event.target.closest?.("[data-light-ids]");
		if (state.mode === "lights" && tool.value === "light" && clickedMarker) {
			const ids = clickedMarker.dataset.lightIds.split(",").filter(Boolean);
			const selected = ids.includes(state.selected) ? state.selected : ids.find((id) => state.config.lights.some((light) => light.id === id));
			if (selected) select(selected);
			return;
		}
		if (state.mode === "sight" && tool.value === "mask") {
			if (maskMode.value === "flood") {
				floodPoint = point;
				queueFlood();
			} else if (["add", "subtract"].includes(maskMode.value)) {
				maskPoints.push(point);
				draw();
			}
			return;
		}
		if (tool.value === "surface") return placeSurface(point);
		if (state.mode === "sight" && tool.value === "geometry") state.points.push(point);
		else if (state.mode === "lights" && tool.value === "position") {
			if (!state.selected) return announce("Välj en rollperson först.");
			if (event.target.closest?.("[data-character-token]")) return;
			if (!moveCharacter(state.selected, point)) return announce("Platsen blockerar rörelse.");
		} else if (state.mode === "lights") {
			const light = state.config.lights.find((item) => item.id === state.selected);
			if (light) {
				if (!moveLight(light, point)) return announce("Platsen blockerar förflyttningen.");
			} else addLight(point);
		}
		draw();
	});
	get("[data-save]").onclick = async () => {
		if (!state.loaded || state.saving || [...opener.querySelectorAll("input[type=number]:enabled")].filter((input) => input.getClientRects().length).some((input) => !input.reportValidity())) return;
		if (floodPoint) return announce("Vänta tills fyllningen har slutförts.");
		if (state.points.length || maskPoints.length || stroke || lightDrag) return announce("Slutför eller ångra den påbörjade formen före sparning.");
		state.saving = true;
		const save = get("[data-save]");
		setSaveStatus("Sparar…", "saving");
		save.disabled = true;
		const changes = [...state.changedPositions].map((character_id) => ({
			character_id,
			position: state.positions.find((p) => p.character_id === character_id)?.position ?? null
		}));
		workspace.inert = settings.inert = true;
		try {
			state.revision = await dbJson("rpc/save_campaign_map_academy", {
				method: "POST",
				body: JSON.stringify({
					p_map_id: map.id,
					p_campaign_id: map.campaign_id,
					p_configuration: state.config,
					p_revision: state.revision,
					p_positions: changes
				})
			});
			state.changedPositions.clear();
			state.dirty = false;
			setSaveStatus("Sparat", "saved");
			announce("Kartakademin sparad.");
		} catch (error) {
			setSaveStatus("Fel vid sparning", "error");
			announce("Sparningen avbröts: " + error.message);
		} finally {
			state.saving = false;
			workspace.inert = settings.inert = false;
			save.disabled = false;
		}
	};
}
window.aleaKartakademin = {
	openEditor,
	closeEditor,
	syncCampaign,
	clearCampaign,
	syncCamera: () => current?.view?.renderer?.syncCamera(),
	getEditMode: () => editor?.mode ?? null,
	getTool: () => editor?.tool ?? null,
	isLayerVisible: (name) => editor?.layers?.[name] ?? true,
	setLayer: (name, visible) => editor?.setLayer?.(name, visible),
	updateEditorAreas: (areas) => editor?.updateAreas?.(areas),
	hasPendingChanges: () => Boolean(editor?.dirty || editor?.saving || editor?.studio?.pending),
	isSaving: () => Boolean(editor?.saving || editor?.studio?.busy)
};
//#endregion
//#region features/map/adventure-hex.js
function adventureGrid(map, config) {
	const ppm = Number(config?.pixelsPerMeter) || Number(map.pixels_per_meter);
	const pitch = ppm > 0 ? 1.5 * ppm : map.height / 30;
	return {
		pitch,
		size: pitch / 1.5,
		width: Math.sqrt(3) * pitch / 1.5,
		movement: (config?.geometry || []).filter((shape) => shape.movement),
		mask: config?.freeSight?.runs?.length ? createMask(map.width, map.height, config.freeSight) : null
	};
}
function hexCenter(grid, q, r) {
	return [grid.width * (q + r / 2), grid.pitch * r];
}
function adventureCell(map, grid, point, rows, movingId) {
	if (!point || !grid) return null;
	const r = point[1] / grid.pitch, q = point[0] / grid.width - r / 2, s = -q - r;
	let col = Math.round(q), row = Math.round(r);
	const third = Math.round(s), dq = Math.abs(col - q), dr = Math.abs(row - r), ds = Math.abs(third - s);
	if (dq > dr && dq > ds) col = -row - third;
	else if (dr > ds) row = -col - third;
	const center = hexCenter(grid, col, row);
	const [x, y] = center;
	if (x - grid.width / 2 < 0 || x + grid.width / 2 > map.width || y - grid.size < 0 || y + grid.size > map.height || isBlocked(grid.movement, center, "movement") || grid.mask && !isFree(grid.mask, center) || rows.some((item) => item.id !== movingId && item.q === col && item.r === row)) return null;
	return {
		q: col || 0,
		r: row || 0,
		x,
		y
	};
}
//#endregion
//#region features/map/adventure-figures.js
var table = "adventure_map_figures";
var sourceFields = [
	"character_id",
	"npc_character_id",
	"npc_id",
	"monster_id"
];
var ns = "http://www.w3.org/2000/svg";
var board = document.getElementById("adventureSlBoard");
var status$1 = document.getElementById("adventureFigureStatus");
var viewport = document.getElementById("mapViewport");
var page = document.getElementById("mapPage");
var art = () => window.aleaCombatPaperDollMap;
var controls = document.getElementById("adventureControls");
var boardOpen = false;
var view, drag, press, ghost, highlight, swallowClick = false;
function svg(tag, attrs = {}) {
	const el = document.createElementNS(ns, tag);
	for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
	return el;
}
function notice$1(message = "") {
	status$1.textContent = message;
}
function scope(v) {
	return "campaign_id=eq." + v.campaign + "&session_id=eq." + v.session + "&map_id=eq." + v.map.id;
}
function sourceField(row) {
	return sourceFields.find((field) => row[field]);
}
function actor(row, prefix = "map") {
	const field = sourceField(row);
	return {
		id: prefix + "-" + (row.character_id || row.id || row[field]),
		source_id: row[field],
		name_snapshot: row.name,
		source_type: field === "monster_id" ? "monster" : field === "npc_id" ? "npc" : "character",
		side: field === "monster_id" ? "enemies" : field === "character_id" ? "heroes" : "neutral",
		race: row.race,
		gender: row.gender
	};
}
function sources(category) {
	if (category === "monster") return campaignMonsters.filter((m) => m.active !== false).map((m) => ({
		monster_id: m.id,
		name: m.name,
		race: m.race,
		gender: m.gender
	}));
	const people = chars.filter((c) => c._dbId && !!c.isNpc === (category === "npc")).map((c) => ({
		[category === "npc" ? "npc_character_id" : "character_id"]: c._dbId,
		name: c.identity?.namn || c.name || "Namnlös",
		race: c.identity?.ras,
		gender: c.identity?.kon
	}));
	if (category === "npc") people.push(...campaignNpcs.filter((n) => n.active !== false).map((n) => ({
		npc_id: n.id,
		name: n.name,
		race: n.race,
		gender: n.gender
	})));
	return people;
}
function tokenArt(row, width, prefix) {
	return art()?.renderAdventureToken(actor(row, prefix), width) || "";
}
function renderPieces(v, landingId) {
	const rows = v.pending ? [...v.rows.filter((r) => r.id !== v.pending.id), v.pending] : v.rows;
	if (!v.grid) {
		v.pieces.replaceChildren();
		return;
	}
	const remaining = new Map([...v.pieces.children].map((el) => [el.dataset.pieceKey, el]));
	let previous = null;
	for (const row of rows.slice().sort((a, b) => a.r - b.r || a.q - b.q)) {
		const [x, y] = hexCenter(v.grid, row.q, row.r), w = v.grid.width;
		const key = row.character_id || row.id, drawing = tokenArt(row, w, row.character_id ? "hero" : "map");
		const piece = remaining.get(key) || svg("g", { "data-piece-key": key });
		remaining.delete(key);
		piece.dataset.figureId = row.id;
		piece.toggleAttribute("data-selected", v.selected === row.id);
		piece.setAttribute("transform", "translate(" + x + " " + y + ")");
		const signature = [
			row.name,
			row.player_visible,
			w,
			drawing
		].join("|");
		if (piece.artSignature !== signature) {
			piece.artSignature = signature;
			const title = svg("title");
			title.textContent = row.name + (row.player_visible ? "" : " · dold för spelarna");
			const face = svg("g", { "data-face": "" });
			if (drawing) face.innerHTML = drawing;
			else {
				const label = svg("text", {
					"text-anchor": "middle",
					fill: "ivory",
					"font-size": w * .2
				});
				label.textContent = row.name;
				face.append(label);
			}
			piece.replaceChildren(title, svg("ellipse", {
				cx: 0,
				cy: -.17 * w,
				rx: w * .48,
				ry: w * .59,
				fill: "transparent"
			}), face);
			piece.toggleAttribute("data-concealed", !row.player_visible);
			if (!row.player_visible) piece.append(svg("circle", {
				class: "figure-secret",
				cx: w * .37,
				cy: w * .17,
				r: w * .065
			}));
		}
		const next = previous ? previous.nextElementSibling : v.pieces.firstElementChild;
		if (piece !== next) v.pieces.insertBefore(piece, next);
		previous = piece;
		if (row.id === landingId && !matchMedia("(prefers-reduced-motion: reduce)").matches) piece.querySelector("[data-face]").animate([
			{ transform: "translateY(-8px) scale(1.08)" },
			{
				transform: "translateY(0) scale(.98)",
				offset: .75
			},
			{ transform: "scale(1)" }
		], {
			duration: 185,
			easing: "ease-out"
		});
	}
	for (const el of remaining.values()) el.remove();
}
function toolPanel(v) {
	if (v.session === void 0) return "<p>Läser spelmötet…</p>";
	if (!v.session) return "<p>Starta eller återuppta ett spelmöte för att placera figurer.</p><button class=\"btn\" type=\"button\" data-action=\"session\">Öppna Spelmöte</button>";
	const choices = sources(v.category);
	if (!choices.some((r) => r[sourceField(r)] === v.choice)) v.choice = choices[0]?.[sourceField(choices[0])];
	const select = (value, label, selected) => "<option value=\"" + escAttr(value) + "\"" + (selected ? " selected" : "") + ">" + escAttr(label) + "</option>";
	const list = v.rows.map((r) => "<div class=\"slcb-visibility-row\" data-instance=\"" + escAttr(r.id) + "\"><span><b>" + escAttr(r.name) + "</b><small>Hex " + r.q + ", " + r.r + " · " + (r.player_visible ? "Synlig" : "Dold") + "</small></span><div><button type=\"button\" class=\"btn\" data-action=\"move\">Flytta</button> <button type=\"button\" class=\"btn\" data-action=\"visibility\">" + (r.player_visible ? "Dölj" : "Visa") + "</button> <button type=\"button\" class=\"btn\" data-action=\"remove\">Ta bort från kartan</button></div></div>").join("");
	return "<div class=\"figure-picker\"><label>Typ<select data-field=\"category\">" + [
		["character", "Rollpersoner"],
		["npc", "SLP"],
		["monster", "Fiender"]
	].map(([key, label]) => select(key, label, v.category === key)).join("") + "</select></label><label>Figur<select data-field=\"choice\">" + choices.map((r) => select(r[sourceField(r)], r.name, r[sourceField(r)] === v.choice)).join("") + "</select></label>" + (v.category === "character" ? "" : "<label><input type=\"checkbox\" data-field=\"hidden\"" + (v.hidden ? " checked" : "") + "> Dold för spelarna</label>") + "<button type=\"button\" class=\"btn\" data-action=\"place\"" + (!choices.length || !v.ready || !v.grid ? " disabled" : "") + ">Placera på kartan</button></div>" + (list ? "<h4>På kartan</h4><div class=\"slcb-visibility-list\">" + list + "</div>" : "");
}
function renderBoard(v) {
	const owner = canManageCampaignMaps();
	const context = adventurePlayerPreview ? "Spelarvy" : v?.map.name || "Karta";
	const content = "<div data-map-controls></div>" + (v?.gm ? "<section class=\"slcb-module\"><h3>Figurer</h3>" + toolPanel(v) + "</section>" : "");
	const html = owner ? slControlBoardHtml({
		open: boardOpen,
		panelId: "adventureFigurePanel",
		toggle: "aleaAdventureFigures.toggle()",
		context,
		panel: boardOpen ? content : ""
	}) : "<div data-map-controls></div>";
	if (board.htmlSignature !== html) {
		if (board.contains(controls)) board.after(controls);
		board.innerHTML = html;
		board.htmlSignature = html;
		board.querySelector("[data-map-controls]")?.append(controls);
	}
	controls.hidden = owner && !boardOpen;
	const preview = document.getElementById("adventurePreview");
	preview.classList.toggle("hidden", !owner);
	preview.textContent = adventurePlayerPreview ? "Återgå till SL-vy" : "Visa spelarvy";
	preview.setAttribute("aria-pressed", String(adventurePlayerPreview));
	const picker = document.getElementById("adventureZoomPreset");
	for (const option of picker.options) {
		const missing = option.value === "room" && !mapSelectedAreaId ? "Välj ett rum" : option.value === "group" && !v?.rows.some((r) => r.character_id) ? "Placera en rollperson" : option.value === "person" && !v?.rows.some((r) => r.id === v.selected) ? "Välj en figur" : "";
		option.disabled = !!option.value && (!v || !!missing);
		option.label = option.textContent + (missing ? " · " + missing : "");
	}
}
function toggle() {
	boardOpen = !boardOpen;
	renderBoard(view);
}
function selectPiece(v, id) {
	v.selected = id;
	renderPieces(v);
	renderBoard(v);
}
function zoomTo(mode) {
	const v = view;
	if (!v || !mode) return;
	if (mode === "all") {
		resetMapView();
		return;
	}
	const grid = v.grid || adventureGrid(v.map, null);
	const selected = v.rows.find((r) => r.id === v.selected), room = campaignMapAreas.find((a) => a.id === mapSelectedAreaId);
	const d = room?.shape_data;
	const roomPoints = room?.shape_type === "rect" ? [[d.x, d.y], [d.x + d.width, d.y + d.height]] : d?.points || [];
	const group = v.rows.filter((r) => r.character_id).map((r) => hexCenter(grid, r.q, r.r));
	let points = mode === "room" ? roomPoints : mode === "group" ? group : selected ? [hexCenter(grid, selected.q, selected.r)] : [];
	if (mode === "battle" && !points.length) points = group.length ? group : roomPoints;
	if (mode === "battle" && !points.length) points = [[-mapView.x / mapView.scale, -mapView.y / mapView.scale]];
	if (!points.length) return;
	const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
	const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
	const pad = mode === "room" ? grid.width * .35 : grid.width;
	const span = mode === "battle" ? grid.width * 9 : mode === "person" ? grid.width * 4 : 0;
	const width = span || Math.max(grid.width * 2, x1 - x0 + 2 * pad), height = span || Math.max(grid.pitch * 2, y1 - y0 + 2 * pad);
	const scale = Math.min(6, viewport.clientWidth / width, viewport.clientHeight / height);
	mapView.fitted = false;
	mapView.scale = scale;
	mapView.x = -(x0 + x1) * scale / 2;
	mapView.y = -(y0 + y1) * scale / 2;
	applyMapTransform();
}
document.getElementById("adventureZoomPreset").addEventListener("change", (e) => {
	zoomTo(e.target.value);
	e.target.value = "";
});
function close() {
	cancel();
	view?.layer.remove();
	view = null;
	renderBoard(null);
	notice$1();
}
function sync$2(map) {
	if (!map?.image_url || !centralCampaignId || page.classList.contains("hidden")) {
		if (view) close();
		else renderBoard(null);
		return;
	}
	const gm = adventureCanManage(), campaign = centralCampaignId;
	if (view?.map.id === map.id && view.gm === gm && view.campaign === campaign) {
		view.map = map;
		renderBoard(view);
		return;
	}
	close();
	const layer = svg("svg", {
		class: "adventure-figure-layer",
		width: "100%",
		height: "100%"
	});
	const bounds = svg("svg", {
		width: map.width,
		height: map.height,
		overflow: "hidden"
	});
	const lights = svg("g"), pieces = svg("g");
	bounds.append(lights, pieces);
	layer.append(bounds);
	viewport.append(layer);
	view = {
		map,
		campaign,
		gm,
		layer,
		pieces,
		lights,
		session: void 0,
		rows: [],
		open: false,
		ready: false,
		version: 0,
		category: "character",
		hidden: true,
		prepared: /* @__PURE__ */ new Set()
	};
	syncCamera();
	renderBoard(view);
	refresh();
}
function syncCamera() {
	if (!view) return;
	const { width, height, x, y, scale } = adventureCameraFrame();
	if (!width || !height) return;
	view.layer.setAttribute("viewBox", [
		-x / scale,
		-y / scale,
		width / scale,
		height / scale
	].join(" "));
	updatePointer();
}
function setGeometry(map, config) {
	if (view?.map.id !== map.id) return;
	if (view.grid && view.config === config && view.scale === map.pixels_per_meter) return;
	view.config = config;
	view.scale = map.pixels_per_meter;
	view.grid = adventureGrid(map, config);
	renderPieces(view);
	renderBoard(view);
	updatePointer();
}
function geometryError(map) {
	if (view?.map.id !== map.id) return;
	cancel();
	view.grid = null;
	renderPieces(view);
	renderBoard(view);
	if (view.gm) notice$1("Kartans placeringsyta kunde inte läsas.");
}
async function prepare(v, rows) {
	if (!rows.length) return;
	await (v.artReady ??= art().loadMapTokens());
	if (view !== v) return;
	const fresh = rows.filter((row) => {
		const key = sourceField(row) + ":" + row[sourceField(row)];
		if (v.prepared.has(key)) return false;
		v.prepared.add(key);
		return true;
	});
	if (fresh.length) {
		const activeSources = fresh.map((row) => row.npc_id ? campaignNpcs.find((n) => n.id === row.npc_id) : row.monster_id ? campaignMonsters.find((m) => m.id === row.monster_id) : null).filter(Boolean);
		if (activeSources.length) await preloadNpcPortraits(activeSources);
		if (view !== v) return;
		await Promise.all(fresh.map((row) => art().prepareAdventureToken(actor(row))));
	}
	if (view === v && fresh.length) renderPieces(v);
}
async function readRows(v) {
	const version = ++v.version;
	if (!v.session) return;
	try {
		const rows = v.gm ? await dbJson(table + "?" + scope(v) + "&select=id,character_id,npc_character_id,npc_id,monster_id,name,race,gender,q,r,player_visible&order=r,q") : await dbJson("rpc/read_adventure_player_figures", {
			method: "POST",
			body: JSON.stringify({
				p_map_id: v.map.id,
				p_session_id: v.session
			})
		});
		if (view !== v || v.version !== version) return;
		v.rows = rows;
		v.ready = true;
		v.layer.toggleAttribute("data-gm", v.gm);
		renderPieces(v);
		renderBoard(v);
		await prepare(v, v.gm ? [...rows, ...sources("character")] : rows);
	} catch (error) {
		if (view !== v || v.version !== version) return;
		cancel();
		v.ready = false;
		v.rows = [];
		v.layer.removeAttribute("data-gm");
		renderPieces(v);
		renderBoard(v);
		notice$1("Figurerna kunde inte läsas. " + error.message);
	}
}
function sessionChanged(campaign, id) {
	const v = view;
	if (!v || v.campaign !== campaign || v.session === id) return;
	cancel();
	notice$1();
	v.session = id;
	v.pending = null;
	v.busy = false;
	v.ready = false;
	v.rows = [];
	v.layer.removeAttribute("data-gm");
	renderPieces(v);
	renderBoard(v);
	v.reading = readRows(v);
}
async function refresh() {
	const v = view;
	if (!v) return;
	const previous = v.session;
	try {
		const session = await window.aleaReadAdventureSession();
		if (view !== v) return;
		sessionChanged(v.campaign, session?.status === "active" ? session.id : null);
		if (previous === v.session && !v.busy) await readRows(v);
		else await v.reading;
	} catch (error) {
		if (view === v) {
			sessionChanged(v.campaign, null);
			notice$1("Spelmötet kunde inte läsas. " + error.message);
		}
	}
}
function stopPress() {
	clearTimeout(press?.timer);
	if (press?.loading) notice$1();
	press = null;
}
function clearLight() {
	if (!highlight) return;
	const el = highlight;
	highlight = null;
	el.dataset.fading = "";
	setTimeout(() => el.remove(), 140);
}
function cancel() {
	stopPress();
	clearLight();
	ghost?.remove();
	ghost = null;
	drag = null;
	if (status$1.querySelector("[data-cancel]")) notice$1();
}
function ready$1(v) {
	return v && v.gm && v.ready && v.grid && v.session && !v.busy && !page.classList.contains("hidden");
}
function existing(v, row) {
	return row.id ? row : row.character_id ? v.rows.find((r) => r.character_id === row.character_id) : null;
}
function begin(v, row, mode, point, pointerId) {
	if (!ready$1(v) || !row) return false;
	cancel();
	const placed = existing(v, row);
	const drawing = tokenArt(placed || row, 100, "lift");
	if (!drawing) {
		notice$1("Figurbilden är inte tillgänglig ännu.");
		return false;
	}
	drag = {
		v,
		row: placed || row,
		mode,
		point,
		pointerId,
		cell: null
	};
	ghost = svg("svg", {
		class: "adventure-figure-ghost",
		viewBox: "-100 -145 200 200",
		"aria-hidden": "true"
	});
	ghost.innerHTML = drawing;
	ghost.style.display = "none";
	document.body.append(ghost);
	if (mode === "armed") {
		notice$1(row.name + " · Tryck på en ledig hex.");
		const button = document.createElement("button");
		button.type = "button";
		button.className = "smallbtn";
		button.dataset.cancel = "";
		button.textContent = "Avbryt";
		button.onclick = cancel;
		status$1.append(button);
	}
	updatePointer();
	return true;
}
function updatePointer() {
	if (!drag?.point || !ghost) return;
	const { v, point, row } = drag;
	if (!ready$1(v)) {
		cancel();
		return;
	}
	const over = viewport.contains(document.elementFromPoint(point.clientX, point.clientY));
	const cell = over ? adventureCell(v.map, v.grid, mapPointer(point, v.layer), v.rows, row.id) : null;
	const width = over ? v.grid.width * mapScreenScale(v.layer).scaleX : 54;
	ghost.style.display = over || drag.mode === "held" ? "block" : "none";
	ghost.style.width = width * 2 + "px";
	ghost.style.height = width * 2 + "px";
	ghost.style.transform = "translate3d(" + (point.clientX - width) + "px," + (point.clientY - width * 1.45 - 4) + "px,0)";
	if (cell?.q === drag.cell?.q && cell?.r === drag.cell?.r) return;
	clearLight();
	drag.cell = cell;
	if (cell) {
		highlight = svg("polygon", {
			class: "adventure-hex-light",
			points: combatHexPoints(cell.x, cell.y, v.grid.size * .97),
			"data-cell": cell.q + "," + cell.r
		});
		v.lights.append(highlight);
	}
}
async function change(v, request, optimistic) {
	if (!ready$1(v)) return;
	const session = v.session;
	v.busy = true;
	v.version++;
	if (optimistic) {
		v.pending = optimistic;
		renderPieces(v, optimistic.id);
	}
	try {
		const result = await request();
		if (!result?.length) throw Error("Figurens läge har ändrats.");
		if (view === v && v.session === session) {
			if (optimistic) {
				const saved = {
					...optimistic,
					id: result[0].id
				};
				v.rows = [...v.rows.filter((r) => r.id !== saved.id && !(saved.character_id && r.character_id === saved.character_id)), saved];
			}
			notice$1();
		}
	} catch (error) {
		if (view === v && v.session === session) notice$1(/duplicate key/.test(error.message) ? "Hexagonen är upptagen." : "Kunde inte spara. " + error.message);
	} finally {
		if (view === v && v.session === session) {
			v.pending = null;
			v.busy = false;
			renderPieces(v);
			await readRows(v);
		}
	}
}
function persist() {
	const { v, row, cell } = drag;
	cancel();
	if (!cell || !ready$1(v)) return;
	const position = {
		q: cell.q,
		r: cell.r
	}, headers = { Prefer: "return=representation" };
	const query = table + "?" + scope(v) + "&id=eq." + row.id + "&select=id";
	const record = {
		player_visible: true,
		...row,
		...position,
		id: row.id || crypto.randomUUID()
	};
	if (row.id) change(v, () => dbJson(query, {
		method: "PATCH",
		headers,
		body: JSON.stringify(position)
	}), record);
	else {
		const body = {
			...row,
			...position,
			campaign_id: v.campaign,
			session_id: v.session,
			map_id: v.map.id
		};
		if (row.character_id) {
			delete body.player_visible;
			headers.Prefer += ",resolution=merge-duplicates";
		} else body.id = record.id;
		const url = table + "?select=id" + (row.character_id ? "&on_conflict=session_id,character_id" : "");
		change(v, () => dbJson(url, {
			method: "POST",
			headers,
			body: JSON.stringify(body)
		}), record);
	}
}
async function arm(row) {
	const v = view;
	if (!ready$1(v) || !row) return;
	const session = v.session;
	try {
		await prepare(v, [row]);
	} catch {
		if (view === v) notice$1("Figurbilden kunde inte laddas.");
		return;
	}
	if (view !== v || v.session !== session || !begin(v, row, "armed", null, null)) return;
	boardOpen = false;
	renderBoard(v);
	viewport.scrollIntoView({
		block: "nearest",
		behavior: "instant"
	});
}
board.addEventListener("change", (e) => {
	const v = view, field = e.target.dataset.field;
	if (!v?.gm || !field) return;
	v[field] = field === "hidden" ? e.target.checked : e.target.value;
	renderBoard(v);
});
board.addEventListener("click", (e) => {
	const action = e.target.closest("[data-action]")?.dataset.action, v = view;
	if (!action || !v?.gm) return;
	if (action === "session") {
		window.openGameSessionPanel();
		return;
	}
	if (!ready$1(v)) return;
	if (action === "place") {
		const row = sources(v.category).find((r) => r[sourceField(r)] === v.choice);
		if (row) arm({
			...row,
			player_visible: v.category === "character" || !v.hidden
		});
		return;
	}
	const row = v.rows.find((r) => r.id === e.target.closest("[data-instance]")?.dataset.instance);
	if (!row) return;
	if (action === "move") {
		selectPiece(v, row.id);
		arm(row);
		return;
	}
	const url = table + "?" + scope(v) + "&id=eq." + row.id + "&select=id", headers = { Prefer: "return=representation" };
	change(v, () => dbJson(url, action === "remove" ? {
		method: "DELETE",
		headers
	} : {
		method: "PATCH",
		headers,
		body: JSON.stringify({ player_visible: !row.player_visible })
	}));
});
async function lift(p) {
	if (press !== p || p.loading) return;
	if (!tokenArt(p.row, 100, "lift")) {
		p.loading = true;
		notice$1("Laddar " + p.row.name + "…");
		try {
			await prepare(p.v, [p.row]);
		} catch {
			if (press === p) notice$1("Figurbilden kunde inte laddas.");
			return;
		}
		if (press !== p) return;
		notice$1();
	}
	if (begin(p.v, p.row, "held", p.point, p.id)) {
		swallowClick = true;
		document.documentElement.setPointerCapture?.(p.id);
	}
}
document.addEventListener("pointerdown", (e) => {
	if (e.button !== 0) return;
	if (!e.isPrimary) {
		if (drag || press) {
			cancel();
			swallowClick = true;
			e.preventDefault();
			e.stopPropagation();
		}
		return;
	}
	swallowClick = false;
	const v = view;
	if (!v?.ready) return;
	const point = {
		clientX: e.clientX,
		clientY: e.clientY
	};
	if (!v.gm) {
		const piece = e.target.closest("[data-figure-id]");
		if (piece && v.layer.contains(piece)) {
			e.preventDefault();
			e.stopPropagation();
			swallowClick = true;
			selectPiece(v, piece.dataset.figureId);
		}
		return;
	}
	if (!ready$1(v)) return;
	if (drag?.mode === "armed" && viewport.contains(e.target)) {
		e.stopPropagation();
		e.preventDefault();
		drag.point = point;
		drag.pointerId = e.pointerId;
		drag.start = point;
		document.documentElement.setPointerCapture?.(e.pointerId);
		updatePointer();
		drag.pressedCell = drag.cell;
		return;
	}
	const portrait = e.target.closest(".arcane-character-rail [data-character]");
	let token = e.target.closest("[data-figure-id]");
	if (!token && e.pointerType === "touch" && viewport.contains(e.target)) {
		let nearest = 22;
		for (const piece of v.pieces.children) {
			const r = piece.getBoundingClientRect(), distance = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
			if (distance < nearest) {
				token = piece;
				nearest = distance;
			}
		}
	}
	const row = portrait ? sources("character").find((r) => r.character_id === portrait.dataset.character) : token && v.layer.contains(token) ? v.rows.find((r) => r.id === token.dataset.figureId) : null;
	if (!row) return;
	cancel();
	e.stopPropagation();
	if (token) {
		e.preventDefault();
		swallowClick = true;
		closeMapStatusMenu();
		selectPiece(v, row.id);
	}
	const p = press = {
		v,
		row,
		token,
		id: e.pointerId,
		point,
		start: point
	};
	p.timer = setTimeout(() => lift(p), 170);
}, true);
document.addEventListener("dragstart", (e) => {
	if (press || drag) e.preventDefault();
}, true);
document.addEventListener("pointermove", (e) => {
	const point = {
		clientX: e.clientX,
		clientY: e.clientY
	};
	if (press?.id === e.pointerId) {
		press.point = point;
		if (Math.hypot(point.clientX - press.start.clientX, point.clientY - press.start.clientY) > 4) lift(press);
	}
	if (!drag || drag.pointerId != null && drag.pointerId !== e.pointerId) return;
	if (drag.start && Math.hypot(point.clientX - drag.start.clientX, point.clientY - drag.start.clientY) > 10) {
		cancel();
		return;
	}
	drag.point = point;
	updatePointer();
}, true);
document.addEventListener("pointerup", (e) => {
	if (press?.id === e.pointerId) {
		if (press.token) {
			e.stopPropagation();
			e.preventDefault();
			swallowClick = true;
			notice$1(press.row.name + " vald");
		}
		stopPress();
	}
	if (!drag || e.pointerId !== drag.pointerId) return;
	e.stopPropagation();
	e.preventDefault();
	swallowClick = true;
	drag.point = {
		clientX: e.clientX,
		clientY: e.clientY
	};
	updatePointer();
	if (!drag) return;
	if (drag.mode === "armed" && (!drag.pressedCell || drag.cell?.q !== drag.pressedCell.q || drag.cell?.r !== drag.pressedCell.r)) {
		cancel();
		return;
	}
	persist();
}, true);
document.addEventListener("click", (e) => {
	if (swallowClick) {
		swallowClick = false;
		e.preventDefault();
		e.stopImmediatePropagation();
	}
}, true);
document.addEventListener("pointercancel", cancel, true);
document.addEventListener("lostpointercapture", (e) => {
	if (drag?.pointerId === e.pointerId && e.target === document.documentElement) cancel();
}, true);
document.addEventListener("keydown", (e) => {
	if (e.key === "Escape") cancel();
});
window.addEventListener("blur", cancel);
window.addEventListener("scroll", updatePointer, true);
window.addEventListener("resize", updatePointer);
new MutationObserver(() => {
	if (page.classList.contains("hidden")) {
		adventureRequestedMap = null;
		close();
	}
}).observe(page, {
	attributes: true,
	attributeFilter: ["class"]
});
window.aleaAdventureFigures = Object.freeze({
	sync: sync$2,
	syncCamera,
	refresh,
	sessionChanged,
	setGeometry,
	geometryError,
	close,
	toggle
});
if (typeof activeCampaignMap !== "undefined" && !page.classList.contains("hidden")) renderMapPanel();
var header = document.querySelector(".alea-app-header");
if (header) new ResizeObserver(() => page.style.setProperty("--adventure-header", header.offsetHeight + "px")).observe(header);
new ResizeObserver(() => {
	if (view && mapView.fitted) resetMapView();
	else syncCamera();
}).observe(viewport);
document.getElementById("sharedMapList").addEventListener("click", (event) => {
	const id = event.target.closest("[data-shared-map]")?.dataset.sharedMap;
	if (id && campaignMaps.some((m) => m.id === id && m.player_visible)) selectAdventureMap(id);
});
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/lib/websocket-factory.js
/**
* Utilities for creating WebSocket instances across runtimes.
*/
var WebSocketFactory = class {
	/**
	* Static-only utility – prevent instantiation.
	*/
	constructor() {}
	static detectEnvironment() {
		var _a;
		if (typeof WebSocket !== "undefined") return {
			type: "native",
			constructor: WebSocket
		};
		if (typeof globalThis !== "undefined" && typeof globalThis.WebSocket !== "undefined") return {
			type: "native",
			constructor: globalThis.WebSocket
		};
		if (typeof global !== "undefined" && typeof global.WebSocket !== "undefined") return {
			type: "native",
			constructor: global.WebSocket
		};
		if (typeof globalThis !== "undefined" && typeof globalThis.WebSocketPair !== "undefined" && typeof globalThis.WebSocket === "undefined") return {
			type: "cloudflare",
			error: "Cloudflare Workers detected. WebSocket clients are not supported in Cloudflare Workers.",
			workaround: "Use Cloudflare Workers WebSocket API for server-side WebSocket handling, or deploy to a different runtime."
		};
		if (typeof globalThis !== "undefined" && globalThis.EdgeRuntime || typeof navigator !== "undefined" && ((_a = navigator.userAgent) === null || _a === void 0 ? void 0 : _a.includes("Vercel-Edge"))) return {
			type: "unsupported",
			error: "Edge runtime detected (Vercel Edge/Netlify Edge). WebSockets are not supported in edge functions.",
			workaround: "Use serverless functions or a different deployment target for WebSocket functionality."
		};
		const _process = globalThis["process"];
		if (_process) {
			const processVersions = _process["versions"];
			if (processVersions && processVersions["node"]) {
				const versionString = processVersions["node"];
				const nodeVersion = parseInt(versionString.replace(/^v/, "").split(".")[0]);
				if (nodeVersion >= 22) {
					if (typeof globalThis.WebSocket !== "undefined") return {
						type: "native",
						constructor: globalThis.WebSocket
					};
					return {
						type: "unsupported",
						error: `Node.js ${nodeVersion} detected but native WebSocket not found.`,
						workaround: "Provide a WebSocket implementation via the transport option."
					};
				}
				return {
					type: "unsupported",
					error: `Node.js ${nodeVersion} detected without native WebSocket support.`,
					workaround: "For Node.js < 22, install \"ws\" package and provide it via the transport option:\nimport ws from \"ws\"\nnew RealtimeClient(url, { transport: ws })"
				};
			}
		}
		return {
			type: "unsupported",
			error: "Unknown JavaScript runtime without WebSocket support.",
			workaround: "Ensure you're running in a supported environment (browser, Node.js, Deno) or provide a custom WebSocket implementation."
		};
	}
	/**
	* Returns the best available WebSocket constructor for the current runtime.
	*
	* @category Realtime
	*
	* @example Example with error handling
	* ```ts
	* try {
	*   const WS = WebSocketFactory.getWebSocketConstructor()
	*   const socket = new WS('wss://example.com/socket')
	* } catch (error) {
	*   console.error('WebSocket not available in this environment.', error)
	* }
	* ```
	*/
	static getWebSocketConstructor() {
		const env = this.detectEnvironment();
		if (env.constructor) return env.constructor;
		let errorMessage = env.error || "WebSocket not supported in this environment.";
		if (env.workaround) errorMessage += `\n\nSuggested solution: ${env.workaround}`;
		throw new Error(errorMessage);
	}
	/**
	* Detects whether the runtime can establish WebSocket connections.
	*
	* @category Realtime
	*
	* @example Example in a Node.js script
	* ```ts
	* if (!WebSocketFactory.isWebSocketSupported()) {
	*   console.error('WebSockets are required for this script.')
	*   process.exitCode = 1
	* }
	* ```
	*/
	static isWebSocketSupported() {
		try {
			const env = this.detectEnvironment();
			return env.type === "native" || env.type === "ws";
		} catch (_a) {
			return false;
		}
	}
};
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/lib/constants.js
var DEFAULT_VERSION = `realtime-js/2.101.0`;
var VSN_1_0_0 = "1.0.0";
var VSN_2_0_0 = "2.0.0";
var DEFAULT_VSN$1 = VSN_2_0_0;
var DEFAULT_TIMEOUT$1 = 1e4;
var CHANNEL_STATES$1 = {
	closed: "closed",
	errored: "errored",
	joined: "joined",
	joining: "joining",
	leaving: "leaving"
};
var CHANNEL_EVENTS$1 = {
	close: "phx_close",
	error: "phx_error",
	join: "phx_join",
	reply: "phx_reply",
	leave: "phx_leave",
	access_token: "access_token"
};
var CONNECTION_STATE = {
	connecting: "connecting",
	open: "open",
	closing: "closing",
	closed: "closed"
};
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/lib/serializer.js
var Serializer = class {
	constructor(allowedMetadataKeys) {
		this.HEADER_LENGTH = 1;
		this.USER_BROADCAST_PUSH_META_LENGTH = 6;
		this.KINDS = {
			userBroadcastPush: 3,
			userBroadcast: 4
		};
		this.BINARY_ENCODING = 0;
		this.JSON_ENCODING = 1;
		this.BROADCAST_EVENT = "broadcast";
		this.allowedMetadataKeys = [];
		this.allowedMetadataKeys = allowedMetadataKeys !== null && allowedMetadataKeys !== void 0 ? allowedMetadataKeys : [];
	}
	encode(msg, callback) {
		if (msg.event === this.BROADCAST_EVENT && !(msg.payload instanceof ArrayBuffer) && typeof msg.payload.event === "string") return callback(this._binaryEncodeUserBroadcastPush(msg));
		let payload = [
			msg.join_ref,
			msg.ref,
			msg.topic,
			msg.event,
			msg.payload
		];
		return callback(JSON.stringify(payload));
	}
	_binaryEncodeUserBroadcastPush(message) {
		var _a;
		if (this._isArrayBuffer((_a = message.payload) === null || _a === void 0 ? void 0 : _a.payload)) return this._encodeBinaryUserBroadcastPush(message);
		else return this._encodeJsonUserBroadcastPush(message);
	}
	_encodeBinaryUserBroadcastPush(message) {
		var _a, _b;
		const userPayload = (_b = (_a = message.payload) === null || _a === void 0 ? void 0 : _a.payload) !== null && _b !== void 0 ? _b : /* @__PURE__ */ new ArrayBuffer(0);
		return this._encodeUserBroadcastPush(message, this.BINARY_ENCODING, userPayload);
	}
	_encodeJsonUserBroadcastPush(message) {
		var _a, _b;
		const userPayload = (_b = (_a = message.payload) === null || _a === void 0 ? void 0 : _a.payload) !== null && _b !== void 0 ? _b : {};
		const encodedUserPayload = new TextEncoder().encode(JSON.stringify(userPayload)).buffer;
		return this._encodeUserBroadcastPush(message, this.JSON_ENCODING, encodedUserPayload);
	}
	_encodeUserBroadcastPush(message, encodingType, encodedPayload) {
		var _a, _b;
		const topic = message.topic;
		const ref = (_a = message.ref) !== null && _a !== void 0 ? _a : "";
		const joinRef = (_b = message.join_ref) !== null && _b !== void 0 ? _b : "";
		const userEvent = message.payload.event;
		const rest = this.allowedMetadataKeys ? this._pick(message.payload, this.allowedMetadataKeys) : {};
		const metadata = Object.keys(rest).length === 0 ? "" : JSON.stringify(rest);
		if (joinRef.length > 255) throw new Error(`joinRef length ${joinRef.length} exceeds maximum of 255`);
		if (ref.length > 255) throw new Error(`ref length ${ref.length} exceeds maximum of 255`);
		if (topic.length > 255) throw new Error(`topic length ${topic.length} exceeds maximum of 255`);
		if (userEvent.length > 255) throw new Error(`userEvent length ${userEvent.length} exceeds maximum of 255`);
		if (metadata.length > 255) throw new Error(`metadata length ${metadata.length} exceeds maximum of 255`);
		const metaLength = this.USER_BROADCAST_PUSH_META_LENGTH + joinRef.length + ref.length + topic.length + userEvent.length + metadata.length;
		const header = new ArrayBuffer(this.HEADER_LENGTH + metaLength);
		let view = new DataView(header);
		let offset = 0;
		view.setUint8(offset++, this.KINDS.userBroadcastPush);
		view.setUint8(offset++, joinRef.length);
		view.setUint8(offset++, ref.length);
		view.setUint8(offset++, topic.length);
		view.setUint8(offset++, userEvent.length);
		view.setUint8(offset++, metadata.length);
		view.setUint8(offset++, encodingType);
		Array.from(joinRef, (char) => view.setUint8(offset++, char.charCodeAt(0)));
		Array.from(ref, (char) => view.setUint8(offset++, char.charCodeAt(0)));
		Array.from(topic, (char) => view.setUint8(offset++, char.charCodeAt(0)));
		Array.from(userEvent, (char) => view.setUint8(offset++, char.charCodeAt(0)));
		Array.from(metadata, (char) => view.setUint8(offset++, char.charCodeAt(0)));
		var combined = new Uint8Array(header.byteLength + encodedPayload.byteLength);
		combined.set(new Uint8Array(header), 0);
		combined.set(new Uint8Array(encodedPayload), header.byteLength);
		return combined.buffer;
	}
	decode(rawPayload, callback) {
		if (this._isArrayBuffer(rawPayload)) return callback(this._binaryDecode(rawPayload));
		if (typeof rawPayload === "string") {
			const [join_ref, ref, topic, event, payload] = JSON.parse(rawPayload);
			return callback({
				join_ref,
				ref,
				topic,
				event,
				payload
			});
		}
		return callback({});
	}
	_binaryDecode(buffer) {
		const view = new DataView(buffer);
		const kind = view.getUint8(0);
		const decoder = new TextDecoder();
		switch (kind) {
			case this.KINDS.userBroadcast: return this._decodeUserBroadcast(buffer, view, decoder);
		}
	}
	_decodeUserBroadcast(buffer, view, decoder) {
		const topicSize = view.getUint8(1);
		const userEventSize = view.getUint8(2);
		const metadataSize = view.getUint8(3);
		const payloadEncoding = view.getUint8(4);
		let offset = this.HEADER_LENGTH + 4;
		const topic = decoder.decode(buffer.slice(offset, offset + topicSize));
		offset = offset + topicSize;
		const userEvent = decoder.decode(buffer.slice(offset, offset + userEventSize));
		offset = offset + userEventSize;
		const metadata = decoder.decode(buffer.slice(offset, offset + metadataSize));
		offset = offset + metadataSize;
		const payload = buffer.slice(offset, buffer.byteLength);
		const parsedPayload = payloadEncoding === this.JSON_ENCODING ? JSON.parse(decoder.decode(payload)) : payload;
		const data = {
			type: this.BROADCAST_EVENT,
			event: userEvent,
			payload: parsedPayload
		};
		if (metadataSize > 0) data["meta"] = JSON.parse(metadata);
		return {
			join_ref: null,
			ref: null,
			topic,
			event: this.BROADCAST_EVENT,
			payload: data
		};
	}
	_isArrayBuffer(buffer) {
		var _a;
		return buffer instanceof ArrayBuffer || ((_a = buffer === null || buffer === void 0 ? void 0 : buffer.constructor) === null || _a === void 0 ? void 0 : _a.name) === "ArrayBuffer";
	}
	_pick(obj, keys) {
		if (!obj || typeof obj !== "object") return {};
		return Object.fromEntries(Object.entries(obj).filter(([key]) => keys.includes(key)));
	}
};
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/lib/transformers.js
/**
* Helpers to convert the change Payload into native JS types.
*/
var PostgresTypes;
(function(PostgresTypes) {
	PostgresTypes["abstime"] = "abstime";
	PostgresTypes["bool"] = "bool";
	PostgresTypes["date"] = "date";
	PostgresTypes["daterange"] = "daterange";
	PostgresTypes["float4"] = "float4";
	PostgresTypes["float8"] = "float8";
	PostgresTypes["int2"] = "int2";
	PostgresTypes["int4"] = "int4";
	PostgresTypes["int4range"] = "int4range";
	PostgresTypes["int8"] = "int8";
	PostgresTypes["int8range"] = "int8range";
	PostgresTypes["json"] = "json";
	PostgresTypes["jsonb"] = "jsonb";
	PostgresTypes["money"] = "money";
	PostgresTypes["numeric"] = "numeric";
	PostgresTypes["oid"] = "oid";
	PostgresTypes["reltime"] = "reltime";
	PostgresTypes["text"] = "text";
	PostgresTypes["time"] = "time";
	PostgresTypes["timestamp"] = "timestamp";
	PostgresTypes["timestamptz"] = "timestamptz";
	PostgresTypes["timetz"] = "timetz";
	PostgresTypes["tsrange"] = "tsrange";
	PostgresTypes["tstzrange"] = "tstzrange";
})(PostgresTypes || (PostgresTypes = {}));
/**
* Takes an array of columns and an object of string values then converts each string value
* to its mapped type.
*
* @param {{name: String, type: String}[]} columns
* @param {Object} record
* @param {Object} options The map of various options that can be applied to the mapper
* @param {Array} options.skipTypes The array of types that should not be converted
*
* @example convertChangeData([{name: 'first_name', type: 'text'}, {name: 'age', type: 'int4'}], {first_name: 'Paul', age:'33'}, {})
* //=>{ first_name: 'Paul', age: 33 }
*/
var convertChangeData = (columns, record, options = {}) => {
	var _a;
	const skipTypes = (_a = options.skipTypes) !== null && _a !== void 0 ? _a : [];
	if (!record) return {};
	return Object.keys(record).reduce((acc, rec_key) => {
		acc[rec_key] = convertColumn(rec_key, columns, record, skipTypes);
		return acc;
	}, {});
};
/**
* Converts the value of an individual column.
*
* @param {String} columnName The column that you want to convert
* @param {{name: String, type: String}[]} columns All of the columns
* @param {Object} record The map of string values
* @param {Array} skipTypes An array of types that should not be converted
* @return {object} Useless information
*
* @example convertColumn('age', [{name: 'first_name', type: 'text'}, {name: 'age', type: 'int4'}], {first_name: 'Paul', age: '33'}, [])
* //=> 33
* @example convertColumn('age', [{name: 'first_name', type: 'text'}, {name: 'age', type: 'int4'}], {first_name: 'Paul', age: '33'}, ['int4'])
* //=> "33"
*/
var convertColumn = (columnName, columns, record, skipTypes) => {
	const column = columns.find((x) => x.name === columnName);
	const colType = column === null || column === void 0 ? void 0 : column.type;
	const value = record[columnName];
	if (colType && !skipTypes.includes(colType)) return convertCell(colType, value);
	return noop(value);
};
/**
* If the value of the cell is `null`, returns null.
* Otherwise converts the string value to the correct type.
* @param {String} type A postgres column type
* @param {String} value The cell value
*
* @example convertCell('bool', 't')
* //=> true
* @example convertCell('int8', '10')
* //=> 10
* @example convertCell('_int4', '{1,2,3,4}')
* //=> [1,2,3,4]
*/
var convertCell = (type, value) => {
	if (type.charAt(0) === "_") return toArray(value, type.slice(1, type.length));
	switch (type) {
		case PostgresTypes.bool: return toBoolean(value);
		case PostgresTypes.float4:
		case PostgresTypes.float8:
		case PostgresTypes.int2:
		case PostgresTypes.int4:
		case PostgresTypes.int8:
		case PostgresTypes.numeric:
		case PostgresTypes.oid: return toNumber(value);
		case PostgresTypes.json:
		case PostgresTypes.jsonb: return toJson(value);
		case PostgresTypes.timestamp: return toTimestampString(value);
		case PostgresTypes.abstime:
		case PostgresTypes.date:
		case PostgresTypes.daterange:
		case PostgresTypes.int4range:
		case PostgresTypes.int8range:
		case PostgresTypes.money:
		case PostgresTypes.reltime:
		case PostgresTypes.text:
		case PostgresTypes.time:
		case PostgresTypes.timestamptz:
		case PostgresTypes.timetz:
		case PostgresTypes.tsrange:
		case PostgresTypes.tstzrange: return noop(value);
		default: return noop(value);
	}
};
var noop = (value) => {
	return value;
};
var toBoolean = (value) => {
	switch (value) {
		case "t": return true;
		case "f": return false;
		default: return value;
	}
};
var toNumber = (value) => {
	if (typeof value === "string") {
		const parsedValue = parseFloat(value);
		if (!Number.isNaN(parsedValue)) return parsedValue;
	}
	return value;
};
var toJson = (value) => {
	if (typeof value === "string") try {
		return JSON.parse(value);
	} catch (_a) {
		return value;
	}
	return value;
};
/**
* Converts a Postgres Array into a native JS array
*
* @example toArray('{}', 'int4')
* //=> []
* @example toArray('{"[2021-01-01,2021-12-31)","(2021-01-01,2021-12-32]"}', 'daterange')
* //=> ['[2021-01-01,2021-12-31)', '(2021-01-01,2021-12-32]']
* @example toArray([1,2,3,4], 'int4')
* //=> [1,2,3,4]
*/
var toArray = (value, type) => {
	if (typeof value !== "string") return value;
	const lastIdx = value.length - 1;
	const closeBrace = value[lastIdx];
	if (value[0] === "{" && closeBrace === "}") {
		let arr;
		const valTrim = value.slice(1, lastIdx);
		try {
			arr = JSON.parse("[" + valTrim + "]");
		} catch (_) {
			arr = valTrim ? valTrim.split(",") : [];
		}
		return arr.map((val) => convertCell(type, val));
	}
	return value;
};
/**
* Fixes timestamp to be ISO-8601. Swaps the space between the date and time for a 'T'
* See https://github.com/supabase/supabase/issues/18
*
* @example toTimestampString('2019-09-10 00:00:00')
* //=> '2019-09-10T00:00:00'
*/
var toTimestampString = (value) => {
	if (typeof value === "string") return value.replace(" ", "T");
	return value;
};
var httpEndpointURL = (socketUrl) => {
	const wsUrl = new URL(socketUrl);
	wsUrl.protocol = wsUrl.protocol.replace(/^ws/i, "http");
	wsUrl.pathname = wsUrl.pathname.replace(/\/+$/, "").replace(/\/socket\/websocket$/i, "").replace(/\/socket$/i, "").replace(/\/websocket$/i, "");
	if (wsUrl.pathname === "" || wsUrl.pathname === "/") wsUrl.pathname = "/api/broadcast";
	else wsUrl.pathname = wsUrl.pathname + "/api/broadcast";
	return wsUrl.href;
};
//#endregion
//#region node_modules/@supabase/phoenix/priv/static/phoenix.mjs
var closure = (value) => {
	if (typeof value === "function") return value;
	else {
		let closure2 = function() {
			return value;
		};
		return closure2;
	}
};
var globalSelf = typeof self !== "undefined" ? self : null;
var phxWindow = typeof window !== "undefined" ? window : null;
var global$1 = globalSelf || phxWindow || globalThis;
var DEFAULT_VSN = "2.0.0";
var DEFAULT_TIMEOUT = 1e4;
var WS_CLOSE_NORMAL = 1e3;
var MAX_LONGPOLL_BATCH_SIZE = 100;
var SOCKET_STATES = (
/** @type {const} */
{
	connecting: 0,
	open: 1,
	closing: 2,
	closed: 3
});
var CHANNEL_STATES = (
/** @type {const} */
{
	closed: "closed",
	errored: "errored",
	joined: "joined",
	joining: "joining",
	leaving: "leaving"
});
var CHANNEL_EVENTS = (
/** @type {const} */
{
	close: "phx_close",
	error: "phx_error",
	join: "phx_join",
	reply: "phx_reply",
	leave: "phx_leave"
});
var TRANSPORTS = (
/** @type {const} */
{
	longpoll: "longpoll",
	websocket: "websocket"
});
var XHR_STATES = (
/** @type {const} */
{ complete: 4 });
var AUTH_TOKEN_PREFIX = "base64url.bearer.phx.";
var Push = class {
	/**
	* Initializes the Push
	* @param {Channel} channel - The Channel
	* @param {ChannelEvent} event - The event, for example `"phx_join"`
	* @param {() => Record<string, unknown>} payload - The payload, for example `{user_id: 123}`
	* @param {number} timeout - The push timeout in milliseconds
	*/
	constructor(channel, event, payload, timeout) {
		this.channel = channel;
		this.event = event;
		this.payload = payload || function() {
			return {};
		};
		this.receivedResp = null;
		this.timeout = timeout;
		this.timeoutTimer = null;
		this.recHooks = [];
		this.sent = false;
		this.ref = void 0;
	}
	/**
	*
	* @param {number} timeout
	*/
	resend(timeout) {
		this.timeout = timeout;
		this.reset();
		this.send();
	}
	/**
	*
	*/
	send() {
		if (this.hasReceived("timeout")) return;
		this.startTimeout();
		this.sent = true;
		this.channel.socket.push({
			topic: this.channel.topic,
			event: this.event,
			payload: this.payload(),
			ref: this.ref,
			join_ref: this.channel.joinRef()
		});
	}
	/**
	*
	* @param {string} status
	* @param {(response: any) => void} callback
	*/
	receive(status, callback) {
		if (this.hasReceived(status)) callback(this.receivedResp.response);
		this.recHooks.push({
			status,
			callback
		});
		return this;
	}
	reset() {
		this.cancelRefEvent();
		this.ref = null;
		this.refEvent = null;
		this.receivedResp = null;
		this.sent = false;
	}
	destroy() {
		this.cancelRefEvent();
		this.cancelTimeout();
	}
	/**
	* @private
	*/
	matchReceive({ status, response, _ref }) {
		this.recHooks.filter((h) => h.status === status).forEach((h) => h.callback(response));
	}
	/**
	* @private
	*/
	cancelRefEvent() {
		if (!this.refEvent) return;
		this.channel.off(this.refEvent);
	}
	cancelTimeout() {
		clearTimeout(this.timeoutTimer);
		this.timeoutTimer = null;
	}
	startTimeout() {
		if (this.timeoutTimer) this.cancelTimeout();
		this.ref = this.channel.socket.makeRef();
		this.refEvent = this.channel.replyEventName(this.ref);
		this.channel.on(this.refEvent, (payload) => {
			this.cancelRefEvent();
			this.cancelTimeout();
			this.receivedResp = payload;
			this.matchReceive(payload);
		});
		this.timeoutTimer = setTimeout(() => {
			this.trigger("timeout", {});
		}, this.timeout);
	}
	/**
	* @private
	*/
	hasReceived(status) {
		return this.receivedResp && this.receivedResp.status === status;
	}
	trigger(status, response) {
		this.channel.trigger(this.refEvent, {
			status,
			response
		});
	}
};
var Timer = class {
	/**
	* @param {() => void} callback
	* @param {(tries: number) => number} timerCalc
	*/
	constructor(callback, timerCalc) {
		this.callback = callback;
		this.timerCalc = timerCalc;
		this.timer = void 0;
		this.tries = 0;
	}
	reset() {
		this.tries = 0;
		clearTimeout(this.timer);
	}
	/**
	* Cancels any previous scheduleTimeout and schedules callback
	*/
	scheduleTimeout() {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			this.tries = this.tries + 1;
			this.callback();
		}, this.timerCalc(this.tries + 1));
	}
};
var Channel = class {
	/**
	* @param {string} topic
	* @param {Params | (() => Params)} params
	* @param {Socket} socket
	*/
	constructor(topic, params, socket) {
		this.state = CHANNEL_STATES.closed;
		this.topic = topic;
		this.params = closure(params || {});
		this.socket = socket;
		this.bindings = [];
		this.bindingRef = 0;
		this.timeout = this.socket.timeout;
		this.joinedOnce = false;
		this.joinPush = new Push(this, CHANNEL_EVENTS.join, this.params, this.timeout);
		this.pushBuffer = [];
		this.stateChangeRefs = [];
		this.rejoinTimer = new Timer(() => {
			if (this.socket.isConnected()) this.rejoin();
		}, this.socket.rejoinAfterMs);
		this.stateChangeRefs.push(this.socket.onError(() => this.rejoinTimer.reset()));
		this.stateChangeRefs.push(this.socket.onOpen(() => {
			this.rejoinTimer.reset();
			if (this.isErrored()) this.rejoin();
		}));
		this.joinPush.receive("ok", () => {
			this.state = CHANNEL_STATES.joined;
			this.rejoinTimer.reset();
			this.pushBuffer.forEach((pushEvent) => pushEvent.send());
			this.pushBuffer = [];
		});
		this.joinPush.receive("error", (reason) => {
			this.state = CHANNEL_STATES.errored;
			if (this.socket.hasLogger()) this.socket.log("channel", `error ${this.topic}`, reason);
			if (this.socket.isConnected()) this.rejoinTimer.scheduleTimeout();
		});
		this.onClose(() => {
			this.rejoinTimer.reset();
			if (this.socket.hasLogger()) this.socket.log("channel", `close ${this.topic}`);
			this.state = CHANNEL_STATES.closed;
			this.socket.remove(this);
		});
		this.onError((reason) => {
			if (this.socket.hasLogger()) this.socket.log("channel", `error ${this.topic}`, reason);
			if (this.isJoining()) this.joinPush.reset();
			this.state = CHANNEL_STATES.errored;
			if (this.socket.isConnected()) this.rejoinTimer.scheduleTimeout();
		});
		this.joinPush.receive("timeout", () => {
			if (this.socket.hasLogger()) this.socket.log("channel", `timeout ${this.topic}`, this.joinPush.timeout);
			new Push(this, CHANNEL_EVENTS.leave, closure({}), this.timeout).send();
			this.state = CHANNEL_STATES.errored;
			this.joinPush.reset();
			if (this.socket.isConnected()) this.rejoinTimer.scheduleTimeout();
		});
		this.on(CHANNEL_EVENTS.reply, (payload, ref) => {
			this.trigger(this.replyEventName(ref), payload);
		});
	}
	/**
	* Join the channel
	* @param {number} timeout
	* @returns {Push}
	*/
	join(timeout = this.timeout) {
		if (this.joinedOnce) throw new Error("tried to join multiple times. 'join' can only be called a single time per channel instance");
		else {
			this.timeout = timeout;
			this.joinedOnce = true;
			this.rejoin();
			return this.joinPush;
		}
	}
	/**
	* Teardown the channel.
	*
	* Destroys and stops related timers.
	*/
	teardown() {
		this.pushBuffer.forEach((push) => push.destroy());
		this.pushBuffer = [];
		this.rejoinTimer.reset();
		this.joinPush.destroy();
		this.state = CHANNEL_STATES.closed;
		this.bindings = [];
	}
	/**
	* Hook into channel close
	* @param {ChannelBindingCallback} callback
	*/
	onClose(callback) {
		this.on(CHANNEL_EVENTS.close, callback);
	}
	/**
	* Hook into channel errors
	* @param {ChannelOnErrorCallback} callback
	* @return {number}
	*/
	onError(callback) {
		return this.on(CHANNEL_EVENTS.error, (reason) => callback(reason));
	}
	/**
	* Subscribes on channel events
	*
	* Subscription returns a ref counter, which can be used later to
	* unsubscribe the exact event listener
	*
	* @example
	* const ref1 = channel.on("event", do_stuff)
	* const ref2 = channel.on("event", do_other_stuff)
	* channel.off("event", ref1)
	* // Since unsubscription, do_stuff won't fire,
	* // while do_other_stuff will keep firing on the "event"
	*
	* @param {string} event
	* @param {ChannelBindingCallback} callback
	* @returns {number} ref
	*/
	on(event, callback) {
		let ref = this.bindingRef++;
		this.bindings.push({
			event,
			ref,
			callback
		});
		return ref;
	}
	/**
	* Unsubscribes off of channel events
	*
	* Use the ref returned from a channel.on() to unsubscribe one
	* handler, or pass nothing for the ref to unsubscribe all
	* handlers for the given event.
	*
	* @example
	* // Unsubscribe the do_stuff handler
	* const ref1 = channel.on("event", do_stuff)
	* channel.off("event", ref1)
	*
	* // Unsubscribe all handlers from event
	* channel.off("event")
	*
	* @param {string} event
	* @param {number} [ref]
	*/
	off(event, ref) {
		this.bindings = this.bindings.filter((bind) => {
			return !(bind.event === event && (typeof ref === "undefined" || ref === bind.ref));
		});
	}
	/**
	* @private
	*/
	canPush() {
		return this.socket.isConnected() && this.isJoined();
	}
	/**
	* Sends a message `event` to phoenix with the payload `payload`.
	* Phoenix receives this in the `handle_in(event, payload, socket)`
	* function. if phoenix replies or it times out (default 10000ms),
	* then optionally the reply can be received.
	*
	* @example
	* channel.push("event")
	*   .receive("ok", payload => console.log("phoenix replied:", payload))
	*   .receive("error", err => console.log("phoenix errored", err))
	*   .receive("timeout", () => console.log("timed out pushing"))
	* @param {string} event
	* @param {Object} payload
	* @param {number} [timeout]
	* @returns {Push}
	*/
	push(event, payload, timeout = this.timeout) {
		payload = payload || {};
		if (!this.joinedOnce) throw new Error(`tried to push '${event}' to '${this.topic}' before joining. Use channel.join() before pushing events`);
		let pushEvent = new Push(this, event, function() {
			return payload;
		}, timeout);
		if (this.canPush()) pushEvent.send();
		else {
			pushEvent.startTimeout();
			this.pushBuffer.push(pushEvent);
		}
		return pushEvent;
	}
	/** Leaves the channel
	*
	* Unsubscribes from server events, and
	* instructs channel to terminate on server
	*
	* Triggers onClose() hooks
	*
	* To receive leave acknowledgements, use the `receive`
	* hook to bind to the server ack, ie:
	*
	* @example
	* channel.leave().receive("ok", () => alert("left!") )
	*
	* @param {number} timeout
	* @returns {Push}
	*/
	leave(timeout = this.timeout) {
		this.rejoinTimer.reset();
		this.joinPush.cancelTimeout();
		this.state = CHANNEL_STATES.leaving;
		let onClose = () => {
			if (this.socket.hasLogger()) this.socket.log("channel", `leave ${this.topic}`);
			this.trigger(CHANNEL_EVENTS.close, "leave");
		};
		let leavePush = new Push(this, CHANNEL_EVENTS.leave, closure({}), timeout);
		leavePush.receive("ok", () => onClose()).receive("timeout", () => onClose());
		leavePush.send();
		if (!this.canPush()) leavePush.trigger("ok", {});
		return leavePush;
	}
	/**
	* Overridable message hook
	*
	* Receives all events for specialized message handling
	* before dispatching to the channel callbacks.
	*
	* Must return the payload, modified or unmodified
	* @type{ChannelOnMessage}
	*/
	onMessage(_event, payload, _ref) {
		return payload;
	}
	/**
	* Overridable filter hook
	*
	* If this function returns `true`, `binding`'s callback will be called.
	*
	* @type{ChannelFilterBindings}
	*/
	filterBindings(_binding, _payload, _ref) {
		return true;
	}
	isMember(topic, event, payload, joinRef) {
		if (this.topic !== topic) return false;
		if (joinRef && joinRef !== this.joinRef()) {
			if (this.socket.hasLogger()) this.socket.log("channel", "dropping outdated message", {
				topic,
				event,
				payload,
				joinRef
			});
			return false;
		} else return true;
	}
	joinRef() {
		return this.joinPush.ref;
	}
	/**
	* @private
	*/
	rejoin(timeout = this.timeout) {
		if (this.isLeaving()) return;
		this.socket.leaveOpenTopic(this.topic);
		this.state = CHANNEL_STATES.joining;
		this.joinPush.resend(timeout);
	}
	/**
	* @param {string} event
	* @param {unknown} [payload]
	* @param {?string} [ref]
	* @param {?string} [joinRef]
	*/
	trigger(event, payload, ref, joinRef) {
		let handledPayload = this.onMessage(event, payload, ref, joinRef);
		if (payload && !handledPayload) throw new Error("channel onMessage callbacks must return the payload, modified or unmodified");
		let eventBindings = this.bindings.filter((bind) => bind.event === event && this.filterBindings(bind, payload, ref));
		for (let i = 0; i < eventBindings.length; i++) eventBindings[i].callback(handledPayload, ref, joinRef || this.joinRef());
	}
	/**
	* @param {string} ref
	*/
	replyEventName(ref) {
		return `chan_reply_${ref}`;
	}
	isClosed() {
		return this.state === CHANNEL_STATES.closed;
	}
	isErrored() {
		return this.state === CHANNEL_STATES.errored;
	}
	isJoined() {
		return this.state === CHANNEL_STATES.joined;
	}
	isJoining() {
		return this.state === CHANNEL_STATES.joining;
	}
	isLeaving() {
		return this.state === CHANNEL_STATES.leaving;
	}
};
var Ajax = class {
	static request(method, endPoint, headers, body, timeout, ontimeout, callback) {
		if (global$1.XDomainRequest) {
			let req = new global$1.XDomainRequest();
			return this.xdomainRequest(req, method, endPoint, body, timeout, ontimeout, callback);
		} else if (global$1.XMLHttpRequest) {
			let req = new global$1.XMLHttpRequest();
			return this.xhrRequest(req, method, endPoint, headers, body, timeout, ontimeout, callback);
		} else if (global$1.fetch && global$1.AbortController) return this.fetchRequest(method, endPoint, headers, body, timeout, ontimeout, callback);
		else throw new Error("No suitable XMLHttpRequest implementation found");
	}
	static fetchRequest(method, endPoint, headers, body, timeout, ontimeout, callback) {
		let options = {
			method,
			headers,
			body
		};
		let controller = null;
		if (timeout) {
			controller = new AbortController();
			setTimeout(() => controller.abort(), timeout);
			options.signal = controller.signal;
		}
		global$1.fetch(endPoint, options).then((response) => response.text()).then((data) => this.parseJSON(data)).then((data) => callback && callback(data)).catch((err) => {
			if (err.name === "AbortError" && ontimeout) ontimeout();
			else callback && callback(null);
		});
		return controller;
	}
	static xdomainRequest(req, method, endPoint, body, timeout, ontimeout, callback) {
		req.timeout = timeout;
		req.open(method, endPoint);
		req.onload = () => {
			let response = this.parseJSON(req.responseText);
			callback && callback(response);
		};
		if (ontimeout) req.ontimeout = ontimeout;
		req.onprogress = () => {};
		req.send(body);
		return req;
	}
	static xhrRequest(req, method, endPoint, headers, body, timeout, ontimeout, callback) {
		req.open(method, endPoint, true);
		req.timeout = timeout;
		for (let [key, value] of Object.entries(headers)) req.setRequestHeader(key, value);
		req.onerror = () => callback && callback(null);
		req.onreadystatechange = () => {
			if (req.readyState === XHR_STATES.complete && callback) callback(this.parseJSON(req.responseText));
		};
		if (ontimeout) req.ontimeout = ontimeout;
		req.send(body);
		return req;
	}
	static parseJSON(resp) {
		if (!resp || resp === "") return null;
		try {
			return JSON.parse(resp);
		} catch {
			console && console.log("failed to parse JSON response", resp);
			return null;
		}
	}
	static serialize(obj, parentKey) {
		let queryStr = [];
		for (var key in obj) {
			if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
			let paramKey = parentKey ? `${parentKey}[${key}]` : key;
			let paramVal = obj[key];
			if (typeof paramVal === "object") queryStr.push(this.serialize(paramVal, paramKey));
			else queryStr.push(encodeURIComponent(paramKey) + "=" + encodeURIComponent(paramVal));
		}
		return queryStr.join("&");
	}
	static appendParams(url, params) {
		if (Object.keys(params).length === 0) return url;
		return `${url}${url.match(/\?/) ? "&" : "?"}${this.serialize(params)}`;
	}
};
var arrayBufferToBase64 = (buffer) => {
	let binary = "";
	let bytes = new Uint8Array(buffer);
	let len = bytes.byteLength;
	for (let i = 0; i < len; i++) binary += String.fromCharCode(bytes[i]);
	return btoa(binary);
};
var LongPoll = class {
	constructor(endPoint, protocols) {
		if (protocols && protocols.length === 2 && protocols[1].startsWith(AUTH_TOKEN_PREFIX)) this.authToken = atob(protocols[1].slice(AUTH_TOKEN_PREFIX.length));
		this.endPoint = null;
		this.token = null;
		this.skipHeartbeat = true;
		this.reqs = /* @__PURE__ */ new Set();
		this.awaitingBatchAck = false;
		this.currentBatch = null;
		this.currentBatchTimer = null;
		this.batchBuffer = [];
		this.onopen = function() {};
		this.onerror = function() {};
		this.onmessage = function() {};
		this.onclose = function() {};
		this.pollEndpoint = this.normalizeEndpoint(endPoint);
		this.readyState = SOCKET_STATES.connecting;
		setTimeout(() => this.poll(), 0);
	}
	normalizeEndpoint(endPoint) {
		return endPoint.replace("ws://", "http://").replace("wss://", "https://").replace(new RegExp("(.*)/" + TRANSPORTS.websocket), "$1/" + TRANSPORTS.longpoll);
	}
	endpointURL() {
		return Ajax.appendParams(this.pollEndpoint, { token: this.token });
	}
	closeAndRetry(code, reason, wasClean) {
		this.close(code, reason, wasClean);
		this.readyState = SOCKET_STATES.connecting;
	}
	ontimeout() {
		this.onerror("timeout");
		this.closeAndRetry(1005, "timeout", false);
	}
	isActive() {
		return this.readyState === SOCKET_STATES.open || this.readyState === SOCKET_STATES.connecting;
	}
	poll() {
		const headers = { "Accept": "application/json" };
		if (this.authToken) headers["X-Phoenix-AuthToken"] = this.authToken;
		this.ajax("GET", headers, null, () => this.ontimeout(), (resp) => {
			if (resp) {
				var { status, token, messages } = resp;
				if (status === 410 && this.token !== null) {
					this.onerror(410);
					this.closeAndRetry(3410, "session_gone", false);
					return;
				}
				this.token = token;
			} else status = 0;
			switch (status) {
				case 200:
					messages.forEach((msg) => {
						setTimeout(() => this.onmessage({ data: msg }), 0);
					});
					this.poll();
					break;
				case 204:
					this.poll();
					break;
				case 410:
					this.readyState = SOCKET_STATES.open;
					this.onopen({});
					this.poll();
					break;
				case 403:
					this.onerror(403);
					this.close(1008, "forbidden", false);
					break;
				case 0:
				case 500:
					this.onerror(500);
					this.closeAndRetry(1011, "internal server error", 500);
					break;
				default: throw new Error(`unhandled poll status ${status}`);
			}
		});
	}
	send(body) {
		if (typeof body !== "string") body = arrayBufferToBase64(body);
		if (this.currentBatch) this.currentBatch.push(body);
		else if (this.awaitingBatchAck) this.batchBuffer.push(body);
		else {
			this.currentBatch = [body];
			this.currentBatchTimer = setTimeout(() => {
				this.batchSend(this.currentBatch);
				this.currentBatch = null;
			}, 0);
		}
	}
	batchSend(messages, offset = 0) {
		this.awaitingBatchAck = true;
		const next = offset + MAX_LONGPOLL_BATCH_SIZE;
		const batch = messages.slice(offset, next);
		this.ajax("POST", { "Content-Type": "application/x-ndjson" }, batch.join("\n"), () => this.onerror("timeout"), (resp) => {
			if (!resp || resp.status !== 200) {
				this.awaitingBatchAck = false;
				this.onerror(resp && resp.status);
				this.closeAndRetry(1011, "internal server error", false);
			} else if (next < messages.length) this.batchSend(messages, next);
			else if (this.batchBuffer.length > 0) {
				this.batchSend(this.batchBuffer);
				this.batchBuffer = [];
			} else this.awaitingBatchAck = false;
		});
	}
	close(code, reason, wasClean) {
		for (let req of this.reqs) req.abort();
		this.readyState = SOCKET_STATES.closed;
		let opts = Object.assign({
			code: 1e3,
			reason: void 0,
			wasClean: true
		}, {
			code,
			reason,
			wasClean
		});
		this.batchBuffer = [];
		clearTimeout(this.currentBatchTimer);
		this.currentBatchTimer = null;
		if (typeof CloseEvent !== "undefined") this.onclose(new CloseEvent("close", opts));
		else this.onclose(opts);
	}
	ajax(method, headers, body, onCallerTimeout, callback) {
		let req;
		let ontimeout = () => {
			this.reqs.delete(req);
			onCallerTimeout();
		};
		req = Ajax.request(method, this.endpointURL(), headers, body, this.timeout, ontimeout, (resp) => {
			this.reqs.delete(req);
			if (this.isActive()) callback(resp);
		});
		this.reqs.add(req);
	}
};
var Presence = class _Presence {
	/**
	* Initializes the Presence
	* @param {Channel} channel - The Channel
	* @param {PresenceOptions} [opts] - The options, for example `{events: {state: "state", diff: "diff"}}`
	*/
	constructor(channel, opts = {}) {
		let events = opts.events || {
			state: "presence_state",
			diff: "presence_diff"
		};
		this.state = /* @__PURE__ */ Object.create(null);
		this.pendingDiffs = [];
		this.channel = channel;
		this.joinRef = null;
		this.caller = {
			onJoin: function() {},
			onLeave: function() {},
			onSync: function() {}
		};
		this.channel.on(events.state, (newState) => {
			let { onJoin, onLeave, onSync } = this.caller;
			this.joinRef = this.channel.joinRef();
			this.state = _Presence.syncState(this.state, newState, onJoin, onLeave);
			this.pendingDiffs.forEach((diff) => {
				this.state = _Presence.syncDiff(this.state, diff, onJoin, onLeave);
			});
			this.pendingDiffs = [];
			onSync();
		});
		this.channel.on(events.diff, (diff) => {
			let { onJoin, onLeave, onSync } = this.caller;
			if (this.inPendingSyncState()) this.pendingDiffs.push(diff);
			else {
				this.state = _Presence.syncDiff(this.state, diff, onJoin, onLeave);
				onSync();
			}
		});
	}
	/**
	* @param {PresenceOnJoin} callback
	*/
	onJoin(callback) {
		this.caller.onJoin = callback;
	}
	/**
	* @param {PresenceOnLeave} callback
	*/
	onLeave(callback) {
		this.caller.onLeave = callback;
	}
	/**
	* @param {PresenceOnSync} callback
	*/
	onSync(callback) {
		this.caller.onSync = callback;
	}
	/**
	* Returns the array of presences, with selected metadata.
	*
	* @template [T=PresenceState]
	* @param {((key: string, obj: PresenceState) => T)} [by]
	*
	* @returns {T[]}
	*/
	list(by) {
		return _Presence.list(this.state, by);
	}
	inPendingSyncState() {
		return !this.joinRef || this.joinRef !== this.channel.joinRef();
	}
	/**
	* Used to sync the list of presences on the server
	* with the client's state. An optional `onJoin` and `onLeave` callback can
	* be provided to react to changes in the client's local presences across
	* disconnects and reconnects with the server.
	*
	* @param {Record<string, PresenceState>} currentState
	* @param {Record<string, PresenceState>} newState
	* @param {PresenceOnJoin} onJoin
	* @param {PresenceOnLeave} onLeave
	*
	* @returns {Record<string, PresenceState>}
	*/
	static syncState(currentState, newState, onJoin, onLeave) {
		let state = this.toNullProtoObj(this.clone(currentState));
		newState = this.toNullProtoObj(newState);
		let joins = /* @__PURE__ */ Object.create(null);
		let leaves = /* @__PURE__ */ Object.create(null);
		this.map(state, (key, presence) => {
			if (!newState[key]) leaves[key] = presence;
		});
		this.map(newState, (key, newPresence) => {
			let currentPresence = state[key];
			if (currentPresence) {
				let newRefs = newPresence.metas.map((m) => m.phx_ref);
				let curRefs = currentPresence.metas.map((m) => m.phx_ref);
				let joinedMetas = newPresence.metas.filter((m) => curRefs.indexOf(m.phx_ref) < 0);
				let leftMetas = currentPresence.metas.filter((m) => newRefs.indexOf(m.phx_ref) < 0);
				if (joinedMetas.length > 0) {
					joins[key] = newPresence;
					joins[key].metas = joinedMetas;
				}
				if (leftMetas.length > 0) {
					leaves[key] = this.clone(currentPresence);
					leaves[key].metas = leftMetas;
				}
			} else joins[key] = newPresence;
		});
		return this.syncDiff(state, {
			joins,
			leaves
		}, onJoin, onLeave);
	}
	/**
	*
	* Used to sync a diff of presence join and leave
	* events from the server, as they happen. Like `syncState`, `syncDiff`
	* accepts optional `onJoin` and `onLeave` callbacks to react to a user
	* joining or leaving from a device.
	*
	* @param {Record<string, PresenceState>} state
	* @param {PresenceDiff} diff
	* @param {PresenceOnJoin} onJoin
	* @param {PresenceOnLeave} onLeave
	*
	* @returns {Record<string, PresenceState>}
	*/
	static syncDiff(state, diff, onJoin, onLeave) {
		state = this.toNullProtoObj(state);
		let { joins, leaves } = this.clone(diff);
		if (!onJoin) onJoin = function() {};
		if (!onLeave) onLeave = function() {};
		this.map(joins, (key, newPresence) => {
			let currentPresence = state[key];
			state[key] = this.clone(newPresence);
			if (currentPresence) {
				let joinedRefs = state[key].metas.map((m) => m.phx_ref);
				let curMetas = currentPresence.metas.filter((m) => joinedRefs.indexOf(m.phx_ref) < 0);
				state[key].metas.unshift(...curMetas);
			}
			onJoin(key, currentPresence, newPresence);
		});
		this.map(leaves, (key, leftPresence) => {
			let currentPresence = state[key];
			if (!currentPresence) return;
			let refsToRemove = leftPresence.metas.map((m) => m.phx_ref);
			currentPresence.metas = currentPresence.metas.filter((p) => {
				return refsToRemove.indexOf(p.phx_ref) < 0;
			});
			onLeave(key, currentPresence, leftPresence);
			if (currentPresence.metas.length === 0) delete state[key];
		});
		return state;
	}
	/**
	* Returns the array of presences, with selected metadata.
	*
	* @template [T=PresenceState]
	* @param {Record<string, PresenceState>} presences
	* @param {((key: string, obj: PresenceState) => T)} [chooser]
	*
	* @returns {T[]}
	*/
	static list(presences, chooser) {
		if (!chooser) chooser = function(key, pres) {
			return pres;
		};
		return this.map(presences, (key, presence) => {
			return chooser(key, presence);
		});
	}
	/**
	* @template T
	* @param {Record<string, PresenceState>} obj
	* @param {(key: string, obj: PresenceState) => T} func
	*/
	static map(obj, func) {
		return Object.getOwnPropertyNames(obj).map((key) => func(key, obj[key]));
	}
	static toNullProtoObj(obj) {
		if (Object.getPrototypeOf(obj) === null) return obj;
		let cleaned = /* @__PURE__ */ Object.create(null);
		Object.getOwnPropertyNames(obj).forEach((key) => {
			cleaned[key] = obj[key];
		});
		return cleaned;
	}
	/**
	* @template T
	* @param {T} obj
	* @returns {T}
	*/
	static clone(obj) {
		return JSON.parse(JSON.stringify(obj));
	}
};
var serializer_default = {
	HEADER_LENGTH: 1,
	META_LENGTH: 4,
	KINDS: {
		push: 0,
		reply: 1,
		broadcast: 2
	},
	encode(msg, callback) {
		if (msg.payload.constructor === ArrayBuffer) return callback(this.binaryEncode(msg));
		else {
			let payload = [
				msg.join_ref,
				msg.ref,
				msg.topic,
				msg.event,
				msg.payload
			];
			return callback(JSON.stringify(payload));
		}
	},
	decode(rawPayload, callback) {
		if (rawPayload.constructor === ArrayBuffer) return callback(this.binaryDecode(rawPayload));
		else {
			let [join_ref, ref, topic, event, payload] = JSON.parse(rawPayload);
			return callback({
				join_ref,
				ref,
				topic,
				event,
				payload
			});
		}
	},
	binaryEncode(message) {
		let { join_ref, ref, event, topic, payload } = message;
		let encoder = new TextEncoder();
		let joinRefBytes = encoder.encode(join_ref);
		let refBytes = encoder.encode(ref);
		let topicBytes = encoder.encode(topic);
		let eventBytes = encoder.encode(event);
		this.assertFieldSize(joinRefBytes.byteLength, "join_ref");
		this.assertFieldSize(refBytes.byteLength, "ref");
		this.assertFieldSize(topicBytes.byteLength, "topic");
		this.assertFieldSize(eventBytes.byteLength, "event");
		let metaLength = this.META_LENGTH + joinRefBytes.byteLength + refBytes.byteLength + topicBytes.byteLength + eventBytes.byteLength;
		let header = new ArrayBuffer(this.HEADER_LENGTH + metaLength);
		let headerBytes = new Uint8Array(header);
		let view = new DataView(header);
		let offset = 0;
		view.setUint8(offset++, this.KINDS.push);
		view.setUint8(offset++, joinRefBytes.byteLength);
		view.setUint8(offset++, refBytes.byteLength);
		view.setUint8(offset++, topicBytes.byteLength);
		view.setUint8(offset++, eventBytes.byteLength);
		headerBytes.set(joinRefBytes, offset);
		offset += joinRefBytes.byteLength;
		headerBytes.set(refBytes, offset);
		offset += refBytes.byteLength;
		headerBytes.set(topicBytes, offset);
		offset += topicBytes.byteLength;
		headerBytes.set(eventBytes, offset);
		offset += eventBytes.byteLength;
		var combined = new Uint8Array(header.byteLength + payload.byteLength);
		combined.set(headerBytes, 0);
		combined.set(new Uint8Array(payload), header.byteLength);
		return combined.buffer;
	},
	assertFieldSize(size, name) {
		if (size > 255) throw new Error(`unable to convert ${name} to binary: must be less than or equal to 255 bytes, but is ${size} bytes`);
	},
	binaryDecode(buffer) {
		let view = new DataView(buffer);
		let kind = view.getUint8(0);
		let decoder = new TextDecoder();
		switch (kind) {
			case this.KINDS.push: return this.decodePush(buffer, view, decoder);
			case this.KINDS.reply: return this.decodeReply(buffer, view, decoder);
			case this.KINDS.broadcast: return this.decodeBroadcast(buffer, view, decoder);
		}
	},
	decodePush(buffer, view, decoder) {
		let joinRefSize = view.getUint8(1);
		let topicSize = view.getUint8(2);
		let eventSize = view.getUint8(3);
		let offset = this.HEADER_LENGTH + this.META_LENGTH - 1;
		let joinRef = decoder.decode(buffer.slice(offset, offset + joinRefSize));
		offset = offset + joinRefSize;
		let topic = decoder.decode(buffer.slice(offset, offset + topicSize));
		offset = offset + topicSize;
		let event = decoder.decode(buffer.slice(offset, offset + eventSize));
		offset = offset + eventSize;
		return {
			join_ref: joinRef,
			ref: null,
			topic,
			event,
			payload: buffer.slice(offset, buffer.byteLength)
		};
	},
	decodeReply(buffer, view, decoder) {
		let joinRefSize = view.getUint8(1);
		let refSize = view.getUint8(2);
		let topicSize = view.getUint8(3);
		let eventSize = view.getUint8(4);
		let offset = this.HEADER_LENGTH + this.META_LENGTH;
		let joinRef = decoder.decode(buffer.slice(offset, offset + joinRefSize));
		offset = offset + joinRefSize;
		let ref = decoder.decode(buffer.slice(offset, offset + refSize));
		offset = offset + refSize;
		let topic = decoder.decode(buffer.slice(offset, offset + topicSize));
		offset = offset + topicSize;
		let event = decoder.decode(buffer.slice(offset, offset + eventSize));
		offset = offset + eventSize;
		let payload = {
			status: event,
			response: buffer.slice(offset, buffer.byteLength)
		};
		return {
			join_ref: joinRef,
			ref,
			topic,
			event: CHANNEL_EVENTS.reply,
			payload
		};
	},
	decodeBroadcast(buffer, view, decoder) {
		let topicSize = view.getUint8(1);
		let eventSize = view.getUint8(2);
		let offset = this.HEADER_LENGTH + 2;
		let topic = decoder.decode(buffer.slice(offset, offset + topicSize));
		offset = offset + topicSize;
		let event = decoder.decode(buffer.slice(offset, offset + eventSize));
		offset = offset + eventSize;
		return {
			join_ref: null,
			ref: null,
			topic,
			event,
			payload: buffer.slice(offset, buffer.byteLength)
		};
	}
};
var Socket = class {
	/** Initializes the Socket *
	*
	* For IE8 support use an ES5-shim (https://github.com/es-shims/es5-shim)
	*
	* @constructor
	* @param {string} endPoint - The string WebSocket endpoint, ie, `"ws://example.com/socket"`,
	*                                               `"wss://example.com"`
	*                                               `"/socket"` (inherited host & protocol)
	* @param {SocketOptions} [opts] - Optional configuration
	*/
	constructor(endPoint, opts = {}) {
		this.stateChangeCallbacks = {
			open: [],
			close: [],
			error: [],
			message: []
		};
		this.channels = [];
		this.sendBuffer = [];
		this.ref = 0;
		this.fallbackRef = null;
		this.timeout = opts.timeout || DEFAULT_TIMEOUT;
		this.transport = opts.transport || global$1.WebSocket || LongPoll;
		this.conn = void 0;
		this.primaryPassedHealthCheck = false;
		this.longPollFallbackMs = opts.longPollFallbackMs;
		this.fallbackTimer = null;
		let envSessionStorage = null;
		try {
			envSessionStorage = global$1 && global$1.sessionStorage;
		} catch {}
		this.sessionStore = opts.sessionStorage || envSessionStorage;
		this.establishedConnections = 0;
		this.defaultEncoder = serializer_default.encode.bind(serializer_default);
		this.defaultDecoder = serializer_default.decode.bind(serializer_default);
		this.closeWasClean = true;
		this.disconnecting = false;
		this.binaryType = opts.binaryType || "arraybuffer";
		this.connectClock = 1;
		this.pageHidden = false;
		this.encode = void 0;
		this.decode = void 0;
		if (this.transport !== LongPoll) {
			this.encode = opts.encode || this.defaultEncoder;
			this.decode = opts.decode || this.defaultDecoder;
		} else {
			this.encode = this.defaultEncoder;
			this.decode = this.defaultDecoder;
		}
		let awaitingConnectionOnPageShow = null;
		if (phxWindow && phxWindow.addEventListener) {
			phxWindow.addEventListener("pagehide", (_e) => {
				if (this.conn) {
					this.disconnect();
					awaitingConnectionOnPageShow = this.connectClock;
				}
			});
			phxWindow.addEventListener("pageshow", (_e) => {
				if (awaitingConnectionOnPageShow === this.connectClock) {
					awaitingConnectionOnPageShow = null;
					this.connect();
				}
			});
			phxWindow.addEventListener("visibilitychange", () => {
				if (document.visibilityState === "hidden") this.pageHidden = true;
				else {
					this.pageHidden = false;
					if (!this.isConnected() && !this.closeWasClean) this.teardown(() => this.connect());
				}
			});
		}
		this.heartbeatIntervalMs = opts.heartbeatIntervalMs || 3e4;
		this.autoSendHeartbeat = opts.autoSendHeartbeat ?? true;
		this.heartbeatCallback = opts.heartbeatCallback ?? (() => {});
		this.rejoinAfterMs = (tries) => {
			if (opts.rejoinAfterMs) return opts.rejoinAfterMs(tries);
			else return [
				1e3,
				2e3,
				5e3
			][tries - 1] || 1e4;
		};
		this.reconnectAfterMs = (tries) => {
			if (opts.reconnectAfterMs) return opts.reconnectAfterMs(tries);
			else return [
				10,
				50,
				100,
				150,
				200,
				250,
				500,
				1e3,
				2e3
			][tries - 1] || 5e3;
		};
		this.logger = opts.logger || null;
		if (!this.logger && opts.debug) this.logger = (kind, msg, data) => {
			console.log(`${kind}: ${msg}`, data);
		};
		this.longpollerTimeout = opts.longpollerTimeout || 2e4;
		this.params = closure(opts.params || {});
		this.endPoint = `${endPoint}/${TRANSPORTS.websocket}`;
		this.vsn = opts.vsn || DEFAULT_VSN;
		this.heartbeatTimeoutTimer = null;
		this.heartbeatTimer = null;
		this.heartbeatSentAt = null;
		this.pendingHeartbeatRef = null;
		this.reconnectTimer = new Timer(() => {
			if (this.pageHidden) {
				this.log("Not reconnecting as page is hidden!");
				this.teardown();
				return;
			}
			this.teardown(async () => {
				if (opts.beforeReconnect) await opts.beforeReconnect();
				this.connect();
			});
		}, this.reconnectAfterMs);
		this.authToken = opts.authToken && closure(opts.authToken);
	}
	/**
	* Returns the LongPoll transport reference
	*/
	getLongPollTransport() {
		return LongPoll;
	}
	/**
	* Disconnects and replaces the active transport
	*
	* @param {SocketTransport} newTransport - The new transport class to instantiate
	*
	*/
	replaceTransport(newTransport) {
		this.connectClock++;
		this.closeWasClean = true;
		clearTimeout(this.fallbackTimer);
		this.reconnectTimer.reset();
		if (this.conn) {
			this.conn.close();
			this.conn = null;
		}
		this.transport = newTransport;
	}
	/**
	* Returns the socket protocol
	*
	* @returns {"wss" | "ws"}
	*/
	protocol() {
		return location.protocol.match(/^https/) ? "wss" : "ws";
	}
	/**
	* The fully qualified socket url
	*
	* @returns {string}
	*/
	endPointURL() {
		let uri = Ajax.appendParams(Ajax.appendParams(this.endPoint, this.params()), { vsn: this.vsn });
		if (uri.charAt(0) !== "/") return uri;
		if (uri.charAt(1) === "/") return `${this.protocol()}:${uri}`;
		return `${this.protocol()}://${location.host}${uri}`;
	}
	/**
	* Disconnects the socket
	*
	* See https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent#Status_codes for valid status codes.
	*
	* @param {() => void} [callback] - Optional callback which is called after socket is disconnected.
	* @param {number} [code] - A status code for disconnection (Optional).
	* @param {string} [reason] - A textual description of the reason to disconnect. (Optional)
	*/
	disconnect(callback, code, reason) {
		this.connectClock++;
		this.disconnecting = true;
		this.closeWasClean = true;
		clearTimeout(this.fallbackTimer);
		this.reconnectTimer.reset();
		this.teardown(() => {
			this.disconnecting = false;
			callback && callback();
		}, code, reason);
	}
	/**
	* @param {Params} [params] - [DEPRECATED] The params to send when connecting, for example `{user_id: userToken}`
	*
	* Passing params to connect is deprecated; pass them in the Socket constructor instead:
	* `new Socket("/socket", {params: {user_id: userToken}})`.
	*/
	connect(params) {
		if (params) {
			console && console.log("passing params to connect is deprecated. Instead pass :params to the Socket constructor");
			this.params = closure(params);
		}
		if (this.conn && !this.disconnecting) return;
		if (this.longPollFallbackMs && this.transport !== LongPoll) this.connectWithFallback(LongPoll, this.longPollFallbackMs);
		else this.transportConnect();
	}
	/**
	* Logs the message. Override `this.logger` for specialized logging. noops by default
	* @param {string} kind
	* @param {string} msg
	* @param {Object} data
	*/
	log(kind, msg, data) {
		this.logger && this.logger(kind, msg, data);
	}
	/**
	* Returns true if a logger has been set on this socket.
	*/
	hasLogger() {
		return this.logger !== null;
	}
	/**
	* Registers callbacks for connection open events
	*
	* @example socket.onOpen(function(){ console.info("the socket was opened") })
	*
	* @param {SocketOnOpen} callback
	*/
	onOpen(callback) {
		let ref = this.makeRef();
		this.stateChangeCallbacks.open.push([ref, callback]);
		return ref;
	}
	/**
	* Registers callbacks for connection close events
	* @param {SocketOnClose} callback
	* @returns {string}
	*/
	onClose(callback) {
		let ref = this.makeRef();
		this.stateChangeCallbacks.close.push([ref, callback]);
		return ref;
	}
	/**
	* Registers callbacks for connection error events
	*
	* @example socket.onError(function(error){ alert("An error occurred") })
	*
	* @param {SocketOnError} callback
	* @returns {string}
	*/
	onError(callback) {
		let ref = this.makeRef();
		this.stateChangeCallbacks.error.push([ref, callback]);
		return ref;
	}
	/**
	* Registers callbacks for connection message events
	* @param {SocketOnMessage} callback
	* @returns {string}
	*/
	onMessage(callback) {
		let ref = this.makeRef();
		this.stateChangeCallbacks.message.push([ref, callback]);
		return ref;
	}
	/**
	* Sets a callback that receives lifecycle events for internal heartbeat messages.
	* Useful for instrumenting connection health (e.g. sent/ok/timeout/disconnected).
	* @param {HeartbeatCallback} callback
	*/
	onHeartbeat(callback) {
		this.heartbeatCallback = callback;
	}
	/**
	* Pings the server and invokes the callback with the RTT in milliseconds
	* @param {(timeDelta: number) => void} callback
	*
	* Returns true if the ping was pushed or false if unable to be pushed.
	*/
	ping(callback) {
		if (!this.isConnected()) return false;
		let ref = this.makeRef();
		let startTime = Date.now();
		this.push({
			topic: "phoenix",
			event: "heartbeat",
			payload: {},
			ref
		});
		let onMsgRef = this.onMessage((msg) => {
			if (msg.ref === ref) {
				this.off([onMsgRef]);
				callback(Date.now() - startTime);
			}
		});
		return true;
	}
	/**
	* @private
	*
	* @param {Function}
	*/
	transportName(transport) {
		switch (transport) {
			case LongPoll: return "LongPoll";
			default: return transport.name;
		}
	}
	/**
	* @private
	*/
	transportConnect() {
		this.connectClock++;
		this.closeWasClean = false;
		let protocols = void 0;
		if (this.authToken) protocols = ["phoenix", `${AUTH_TOKEN_PREFIX}${btoa(this.authToken()).replace(/=/g, "")}`];
		this.conn = new this.transport(this.endPointURL(), protocols);
		this.conn.binaryType = this.binaryType;
		this.conn.timeout = this.longpollerTimeout;
		this.conn.onopen = () => this.onConnOpen();
		this.conn.onerror = (error) => this.onConnError(error);
		this.conn.onmessage = (event) => this.onConnMessage(event);
		this.conn.onclose = (event) => this.onConnClose(event);
	}
	getSession(key) {
		return this.sessionStore && this.sessionStore.getItem(key);
	}
	storeSession(key, val) {
		this.sessionStore && this.sessionStore.setItem(key, val);
	}
	connectWithFallback(fallbackTransport, fallbackThreshold = 2500) {
		clearTimeout(this.fallbackTimer);
		let established = false;
		let primaryTransport = true;
		let openRef, errorRef;
		let fallbackTransportName = this.transportName(fallbackTransport);
		let fallback = (reason) => {
			this.log("transport", `falling back to ${fallbackTransportName}...`, reason);
			this.off([openRef, errorRef]);
			primaryTransport = false;
			this.replaceTransport(fallbackTransport);
			this.transportConnect();
		};
		if (this.getSession(`phx:fallback:${fallbackTransportName}`)) return fallback("memorized");
		this.fallbackTimer = setTimeout(fallback, fallbackThreshold);
		errorRef = this.onError((reason) => {
			this.log("transport", "error", reason);
			if (primaryTransport && !established) {
				clearTimeout(this.fallbackTimer);
				fallback(reason);
			}
		});
		if (this.fallbackRef) this.off([this.fallbackRef]);
		this.fallbackRef = this.onOpen(() => {
			established = true;
			if (!primaryTransport) {
				let fallbackTransportName2 = this.transportName(fallbackTransport);
				if (!this.primaryPassedHealthCheck) this.storeSession(`phx:fallback:${fallbackTransportName2}`, "true");
				return this.log("transport", `established ${fallbackTransportName2} fallback`);
			}
			clearTimeout(this.fallbackTimer);
			this.fallbackTimer = setTimeout(fallback, fallbackThreshold);
			this.ping((rtt) => {
				this.log("transport", "connected to primary after", rtt);
				this.primaryPassedHealthCheck = true;
				clearTimeout(this.fallbackTimer);
			});
		});
		this.transportConnect();
	}
	clearHeartbeats() {
		clearTimeout(this.heartbeatTimer);
		clearTimeout(this.heartbeatTimeoutTimer);
	}
	onConnOpen() {
		if (this.hasLogger()) this.log("transport", `connected to ${this.endPointURL()}`);
		this.closeWasClean = false;
		this.disconnecting = false;
		this.establishedConnections++;
		this.flushSendBuffer();
		this.reconnectTimer.reset();
		if (this.autoSendHeartbeat) this.resetHeartbeat();
		this.triggerStateCallbacks("open");
	}
	/**
	* @private
	*/
	heartbeatTimeout() {
		if (this.pendingHeartbeatRef) {
			this.pendingHeartbeatRef = null;
			this.heartbeatSentAt = null;
			if (this.hasLogger()) this.log("transport", "heartbeat timeout. Attempting to re-establish connection");
			try {
				this.heartbeatCallback("timeout");
			} catch (e) {
				this.log("error", "error in heartbeat callback", e);
			}
			this.triggerChanError(/* @__PURE__ */ new Error("heartbeat timeout"));
			this.closeWasClean = false;
			this.teardown(() => this.reconnectTimer.scheduleTimeout(), WS_CLOSE_NORMAL, "heartbeat timeout");
		}
	}
	resetHeartbeat() {
		if (this.conn && this.conn.skipHeartbeat) return;
		this.pendingHeartbeatRef = null;
		this.clearHeartbeats();
		this.heartbeatTimer = setTimeout(() => this.sendHeartbeat(), this.heartbeatIntervalMs);
	}
	teardown(callback, code, reason) {
		if (!this.conn) return callback && callback();
		const connToClose = this.conn;
		this.waitForBufferDone(connToClose, () => {
			if (code) connToClose.close(code, reason || "");
			else connToClose.close();
			this.waitForSocketClosed(connToClose, () => {
				if (this.conn === connToClose) {
					this.conn.onopen = function() {};
					this.conn.onerror = function() {};
					this.conn.onmessage = function() {};
					this.conn.onclose = function() {};
					this.conn = null;
				}
				callback && callback();
			});
		});
	}
	waitForBufferDone(conn, callback, tries = 1) {
		if (tries === 5 || !conn.bufferedAmount) {
			callback();
			return;
		}
		setTimeout(() => {
			this.waitForBufferDone(conn, callback, tries + 1);
		}, 150 * tries);
	}
	waitForSocketClosed(conn, callback, tries = 1) {
		if (tries === 5 || conn.readyState === SOCKET_STATES.closed) {
			callback();
			return;
		}
		setTimeout(() => {
			this.waitForSocketClosed(conn, callback, tries + 1);
		}, 150 * tries);
	}
	/**
	* @param {CloseEvent} event
	*/
	onConnClose(event) {
		if (this.conn) this.conn.onclose = () => {};
		if (this.hasLogger()) this.log("transport", "close", event);
		this.triggerChanError(event);
		this.clearHeartbeats();
		if (!this.closeWasClean) this.reconnectTimer.scheduleTimeout();
		this.triggerStateCallbacks("close", event);
	}
	/**
	* @private
	* @param {Event} error
	*/
	onConnError(error) {
		if (this.hasLogger()) this.log("transport", "error", error);
		let transportBefore = this.transport;
		let establishedBefore = this.establishedConnections;
		this.triggerStateCallbacks("error", error, transportBefore, establishedBefore);
		if (transportBefore === this.transport || establishedBefore > 0) this.triggerChanError(error);
	}
	/**
	* @private
	* @param {unknown} [reason] underlying close/error event forwarded to channel error listeners
	*/
	triggerChanError(reason) {
		this.channels.forEach((channel) => {
			if (!(channel.isErrored() || channel.isLeaving() || channel.isClosed())) channel.trigger(CHANNEL_EVENTS.error, reason);
		});
	}
	/**
	* @returns {string}
	*/
	connectionState() {
		switch (this.conn && this.conn.readyState) {
			case SOCKET_STATES.connecting: return "connecting";
			case SOCKET_STATES.open: return "open";
			case SOCKET_STATES.closing: return "closing";
			default: return "closed";
		}
	}
	/**
	* @returns {boolean}
	*/
	isConnected() {
		return this.connectionState() === "open";
	}
	/**
	*
	* @param {Channel} channel
	*/
	remove(channel) {
		this.off(channel.stateChangeRefs);
		this.channels = this.channels.filter((c) => c !== channel);
	}
	/**
	* Removes `onOpen`, `onClose`, `onError,` and `onMessage` registrations.
	*
	* @param {string[]} refs - list of refs returned by calls to
	*                 `onOpen`, `onClose`, `onError,` and `onMessage`
	*/
	off(refs) {
		for (let key in this.stateChangeCallbacks) this.stateChangeCallbacks[key] = this.stateChangeCallbacks[key].filter(([ref]) => {
			return refs.indexOf(ref) === -1;
		});
	}
	/**
	* Initiates a new channel for the given topic
	*
	* @param {string} topic
	* @param {Params | (() => Params)} [chanParams]- Parameters for the channel
	* @returns {Channel}
	*/
	channel(topic, chanParams = {}) {
		let chan = new Channel(topic, chanParams, this);
		this.channels.push(chan);
		return chan;
	}
	/**
	* @param {Message<Record<string, any>>} data
	*/
	push(data) {
		if (this.hasLogger()) {
			let { topic, event, payload, ref, join_ref } = data;
			this.log("push", `${topic} ${event} (${join_ref}, ${ref})`, payload);
		}
		if (this.isConnected()) this.encode(data, (result) => this.conn.send(result));
		else this.sendBuffer.push(() => this.encode(data, (result) => this.conn.send(result)));
	}
	/**
	* Return the next message ref, accounting for overflows
	* @returns {string}
	*/
	makeRef() {
		let newRef = this.ref + 1;
		if (newRef === this.ref) this.ref = 0;
		else this.ref = newRef;
		return this.ref.toString();
	}
	sendHeartbeat() {
		if (!this.isConnected()) {
			try {
				this.heartbeatCallback("disconnected");
			} catch (e) {
				this.log("error", "error in heartbeat callback", e);
			}
			return;
		}
		if (this.pendingHeartbeatRef) {
			this.heartbeatTimeout();
			return;
		}
		this.pendingHeartbeatRef = this.makeRef();
		this.heartbeatSentAt = Date.now();
		this.push({
			topic: "phoenix",
			event: "heartbeat",
			payload: {},
			ref: this.pendingHeartbeatRef
		});
		try {
			this.heartbeatCallback("sent");
		} catch (e) {
			this.log("error", "error in heartbeat callback", e);
		}
		this.heartbeatTimeoutTimer = setTimeout(() => this.heartbeatTimeout(), this.heartbeatIntervalMs);
	}
	flushSendBuffer() {
		if (this.isConnected() && this.sendBuffer.length > 0) {
			this.sendBuffer.forEach((callback) => callback());
			this.sendBuffer = [];
		}
	}
	/**
	* @param {MessageEvent<any>} rawMessage
	*/
	onConnMessage(rawMessage) {
		this.decode(rawMessage.data, (msg) => {
			let { topic, event, payload, ref, join_ref } = msg;
			if (ref && ref === this.pendingHeartbeatRef) {
				const latency = this.heartbeatSentAt ? Date.now() - this.heartbeatSentAt : void 0;
				this.clearHeartbeats();
				try {
					this.heartbeatCallback(payload.status === "ok" ? "ok" : "error", latency);
				} catch (e) {
					this.log("error", "error in heartbeat callback", e);
				}
				this.pendingHeartbeatRef = null;
				this.heartbeatSentAt = null;
				if (this.autoSendHeartbeat) this.heartbeatTimer = setTimeout(() => this.sendHeartbeat(), this.heartbeatIntervalMs);
			}
			if (this.hasLogger()) this.log("receive", `${payload.status || ""} ${topic} ${event} ${ref && "(" + ref + ")" || ""}`.trim(), payload);
			for (let i = 0; i < this.channels.length; i++) {
				const channel = this.channels[i];
				if (!channel.isMember(topic, event, payload, join_ref)) continue;
				channel.trigger(event, payload, ref, join_ref);
			}
			this.triggerStateCallbacks("message", msg);
		});
	}
	/**
	* @private
	* @template {keyof SocketStateChangeCallbacks} K
	* @param {K} event
	* @param {...Parameters<SocketStateChangeCallbacks[K][number][1]>} args
	* @returns {void}
	*/
	triggerStateCallbacks(event, ...args) {
		try {
			this.stateChangeCallbacks[event].forEach(([_, callback]) => {
				try {
					callback(...args);
				} catch (e) {
					this.log("error", `error in ${event} callback`, e);
				}
			});
		} catch (e) {
			this.log("error", `error triggering ${event} callbacks`, e);
		}
	}
	leaveOpenTopic(topic) {
		let dupChannel = this.channels.find((c) => c.topic === topic && (c.isJoined() || c.isJoining()));
		if (dupChannel) {
			if (this.hasLogger()) this.log("transport", `leaving duplicate topic "${topic}"`);
			dupChannel.leave();
		}
	}
};
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/phoenix/presenceAdapter.js
var PresenceAdapter = class PresenceAdapter {
	constructor(channel, opts) {
		const phoenixOptions = phoenixPresenceOptions(opts);
		this.presence = new Presence(channel.getChannel(), phoenixOptions);
		this.presence.onJoin((key, currentPresence, newPresence) => {
			const onJoinPayload = PresenceAdapter.onJoinPayload(key, currentPresence, newPresence);
			channel.getChannel().trigger("presence", onJoinPayload);
		});
		this.presence.onLeave((key, currentPresence, leftPresence) => {
			const onLeavePayload = PresenceAdapter.onLeavePayload(key, currentPresence, leftPresence);
			channel.getChannel().trigger("presence", onLeavePayload);
		});
		this.presence.onSync(() => {
			channel.getChannel().trigger("presence", { event: "sync" });
		});
	}
	get state() {
		return PresenceAdapter.transformState(this.presence.state);
	}
	/**
	* @private
	* Remove 'metas' key
	* Change 'phx_ref' to 'presence_ref'
	* Remove 'phx_ref' and 'phx_ref_prev'
	*
	* @example Transform state
	* // returns {
	*  abc123: [
	*    { presence_ref: '2', user_id: 1 },
	*    { presence_ref: '3', user_id: 2 }
	*  ]
	* }
	* RealtimePresence.transformState({
	*  abc123: {
	*    metas: [
	*      { phx_ref: '2', phx_ref_prev: '1' user_id: 1 },
	*      { phx_ref: '3', user_id: 2 }
	*    ]
	*  }
	* })
	*
	*/
	static transformState(state) {
		state = cloneState(state);
		return Object.getOwnPropertyNames(state).reduce((newState, key) => {
			const presences = state[key];
			newState[key] = transformState(presences);
			return newState;
		}, {});
	}
	static onJoinPayload(key, currentPresence, newPresence) {
		return {
			event: "join",
			key,
			currentPresences: parseCurrentPresences(currentPresence),
			newPresences: transformState(newPresence)
		};
	}
	static onLeavePayload(key, currentPresence, leftPresence) {
		return {
			event: "leave",
			key,
			currentPresences: parseCurrentPresences(currentPresence),
			leftPresences: transformState(leftPresence)
		};
	}
};
function transformState(presences) {
	return presences.metas.map((presence) => {
		presence["presence_ref"] = presence["phx_ref"];
		delete presence["phx_ref"];
		delete presence["phx_ref_prev"];
		return presence;
	});
}
function cloneState(state) {
	return JSON.parse(JSON.stringify(state));
}
function phoenixPresenceOptions(opts) {
	return (opts === null || opts === void 0 ? void 0 : opts.events) && { events: opts.events };
}
function parseCurrentPresences(currentPresences) {
	return (currentPresences === null || currentPresences === void 0 ? void 0 : currentPresences.metas) ? transformState(currentPresences) : [];
}
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/RealtimePresence.js
var REALTIME_PRESENCE_LISTEN_EVENTS;
(function(REALTIME_PRESENCE_LISTEN_EVENTS) {
	REALTIME_PRESENCE_LISTEN_EVENTS["SYNC"] = "sync";
	REALTIME_PRESENCE_LISTEN_EVENTS["JOIN"] = "join";
	REALTIME_PRESENCE_LISTEN_EVENTS["LEAVE"] = "leave";
})(REALTIME_PRESENCE_LISTEN_EVENTS || (REALTIME_PRESENCE_LISTEN_EVENTS = {}));
var RealtimePresence = class {
	get state() {
		return this.presenceAdapter.state;
	}
	/**
	* Creates a Presence helper that keeps the local presence state in sync with the server.
	*
	* @param channel - The realtime channel to bind to.
	* @param opts - Optional custom event names, e.g. `{ events: { state: 'state', diff: 'diff' } }`.
	*
	* @category Realtime
	*
	* @example Example for a presence channel
	* ```ts
	* const presence = new RealtimePresence(channel)
	*
	* channel.on('presence', ({ event, key }) => {
	*   console.log(`Presence ${event} on ${key}`)
	* })
	* ```
	*/
	constructor(channel, opts) {
		this.channel = channel;
		this.presenceAdapter = new PresenceAdapter(this.channel.channelAdapter, opts);
	}
};
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/phoenix/channelAdapter.js
var ChannelAdapter = class {
	constructor(socket, topic, params) {
		const phoenixParams = phoenixChannelParams(params);
		this.channel = socket.getSocket().channel(topic, phoenixParams);
		this.socket = socket;
	}
	get state() {
		return this.channel.state;
	}
	set state(state) {
		this.channel.state = state;
	}
	get joinedOnce() {
		return this.channel.joinedOnce;
	}
	get joinPush() {
		return this.channel.joinPush;
	}
	get rejoinTimer() {
		return this.channel.rejoinTimer;
	}
	on(event, callback) {
		return this.channel.on(event, callback);
	}
	off(event, refNumber) {
		this.channel.off(event, refNumber);
	}
	subscribe(timeout) {
		return this.channel.join(timeout);
	}
	unsubscribe(timeout) {
		return this.channel.leave(timeout);
	}
	teardown() {
		this.channel.teardown();
	}
	onClose(callback) {
		this.channel.onClose(callback);
	}
	onError(callback) {
		return this.channel.onError(callback);
	}
	push(event, payload, timeout) {
		let push;
		try {
			push = this.channel.push(event, payload, timeout);
		} catch (error) {
			throw `tried to push '${event}' to '${this.channel.topic}' before joining. Use channel.subscribe() before pushing events`;
		}
		if (this.channel.pushBuffer.length > 100) {
			const removedPush = this.channel.pushBuffer.shift();
			removedPush.cancelTimeout();
			this.socket.log("channel", `discarded push due to buffer overflow: ${removedPush.event}`, removedPush.payload());
		}
		return push;
	}
	updateJoinPayload(payload) {
		const oldPayload = this.channel.joinPush.payload();
		this.channel.joinPush.payload = () => Object.assign(Object.assign({}, oldPayload), payload);
	}
	canPush() {
		return this.socket.isConnected() && this.state === CHANNEL_STATES$1.joined;
	}
	isJoined() {
		return this.state === CHANNEL_STATES$1.joined;
	}
	isJoining() {
		return this.state === CHANNEL_STATES$1.joining;
	}
	isClosed() {
		return this.state === CHANNEL_STATES$1.closed;
	}
	isLeaving() {
		return this.state === CHANNEL_STATES$1.leaving;
	}
	updateFilterBindings(filterBindings) {
		this.channel.filterBindings = filterBindings;
	}
	updatePayloadTransform(callback) {
		this.channel.onMessage = callback;
	}
	/**
	* @internal
	*/
	getChannel() {
		return this.channel;
	}
};
function phoenixChannelParams(options) {
	return { config: Object.assign({
		broadcast: {
			ack: false,
			self: false
		},
		presence: {
			key: "",
			enabled: false
		},
		private: false
	}, options.config) };
}
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/RealtimeChannel.js
var REALTIME_POSTGRES_CHANGES_LISTEN_EVENT;
(function(REALTIME_POSTGRES_CHANGES_LISTEN_EVENT) {
	REALTIME_POSTGRES_CHANGES_LISTEN_EVENT["ALL"] = "*";
	REALTIME_POSTGRES_CHANGES_LISTEN_EVENT["INSERT"] = "INSERT";
	REALTIME_POSTGRES_CHANGES_LISTEN_EVENT["UPDATE"] = "UPDATE";
	REALTIME_POSTGRES_CHANGES_LISTEN_EVENT["DELETE"] = "DELETE";
})(REALTIME_POSTGRES_CHANGES_LISTEN_EVENT || (REALTIME_POSTGRES_CHANGES_LISTEN_EVENT = {}));
var REALTIME_LISTEN_TYPES;
(function(REALTIME_LISTEN_TYPES) {
	REALTIME_LISTEN_TYPES["BROADCAST"] = "broadcast";
	REALTIME_LISTEN_TYPES["PRESENCE"] = "presence";
	REALTIME_LISTEN_TYPES["POSTGRES_CHANGES"] = "postgres_changes";
	REALTIME_LISTEN_TYPES["SYSTEM"] = "system";
})(REALTIME_LISTEN_TYPES || (REALTIME_LISTEN_TYPES = {}));
var REALTIME_SUBSCRIBE_STATES;
(function(REALTIME_SUBSCRIBE_STATES) {
	REALTIME_SUBSCRIBE_STATES["SUBSCRIBED"] = "SUBSCRIBED";
	REALTIME_SUBSCRIBE_STATES["TIMED_OUT"] = "TIMED_OUT";
	REALTIME_SUBSCRIBE_STATES["CLOSED"] = "CLOSED";
	REALTIME_SUBSCRIBE_STATES["CHANNEL_ERROR"] = "CHANNEL_ERROR";
})(REALTIME_SUBSCRIBE_STATES || (REALTIME_SUBSCRIBE_STATES = {}));
/** A channel is the basic building block of Realtime
* and narrows the scope of data flow to subscribed clients.
* You can think of a channel as a chatroom where participants are able to see who's online
* and send and receive messages.
*/
var RealtimeChannel = class RealtimeChannel {
	get state() {
		return this.channelAdapter.state;
	}
	set state(state) {
		this.channelAdapter.state = state;
	}
	get joinedOnce() {
		return this.channelAdapter.joinedOnce;
	}
	get timeout() {
		return this.socket.timeout;
	}
	get joinPush() {
		return this.channelAdapter.joinPush;
	}
	get rejoinTimer() {
		return this.channelAdapter.rejoinTimer;
	}
	/**
	* Creates a channel that can broadcast messages, sync presence, and listen to Postgres changes.
	*
	* The topic determines which realtime stream you are subscribing to. Config options let you
	* enable acknowledgement for broadcasts, presence tracking, or private channels.
	*
	* @category Realtime
	*
	* @example Example for a public channel
	* ```ts
	* import RealtimeClient from '@supabase/realtime-js'
	*
	* const client = new RealtimeClient('https://xyzcompany.supabase.co/realtime/v1', {
	*   params: { apikey: 'public-anon-key' },
	* })
	* const channel = new RealtimeChannel('realtime:public:messages', { config: {} }, client)
	* ```
	*/
	constructor(topic, params = { config: {} }, socket) {
		var _a, _b;
		this.topic = topic;
		this.params = params;
		this.socket = socket;
		this.bindings = {};
		this.subTopic = topic.replace(/^realtime:/i, "");
		this.params.config = Object.assign({
			broadcast: {
				ack: false,
				self: false
			},
			presence: {
				key: "",
				enabled: false
			},
			private: false
		}, params.config);
		this.channelAdapter = new ChannelAdapter(this.socket.socketAdapter, topic, this.params);
		this.presence = new RealtimePresence(this);
		this._onClose(() => {
			this.socket._remove(this);
		});
		this._updateFilterTransform();
		this.broadcastEndpointURL = httpEndpointURL(this.socket.socketAdapter.endPointURL());
		this.private = this.params.config.private || false;
		if (!this.private && ((_b = (_a = this.params.config) === null || _a === void 0 ? void 0 : _a.broadcast) === null || _b === void 0 ? void 0 : _b.replay)) throw `tried to use replay on public channel '${this.topic}'. It must be a private channel.`;
	}
	/**
	* Subscribe registers your client with the server
	* @category Realtime
	*/
	subscribe(callback, timeout = this.timeout) {
		var _a, _b, _c;
		if (!this.socket.isConnected()) this.socket.connect();
		if (this.channelAdapter.isClosed()) {
			const { config: { broadcast, presence, private: isPrivate } } = this.params;
			const postgres_changes = (_b = (_a = this.bindings.postgres_changes) === null || _a === void 0 ? void 0 : _a.map((r) => r.filter)) !== null && _b !== void 0 ? _b : [];
			const presence_enabled = !!this.bindings[REALTIME_LISTEN_TYPES.PRESENCE] && this.bindings[REALTIME_LISTEN_TYPES.PRESENCE].length > 0 || ((_c = this.params.config.presence) === null || _c === void 0 ? void 0 : _c.enabled) === true;
			const accessTokenPayload = {};
			const config = {
				broadcast,
				presence: Object.assign(Object.assign({}, presence), { enabled: presence_enabled }),
				postgres_changes,
				private: isPrivate
			};
			if (this.socket.accessTokenValue) accessTokenPayload.access_token = this.socket.accessTokenValue;
			this._onError((reason) => {
				callback === null || callback === void 0 || callback(REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR, reason);
			});
			this._onClose(() => callback === null || callback === void 0 ? void 0 : callback(REALTIME_SUBSCRIBE_STATES.CLOSED));
			this.updateJoinPayload(Object.assign({ config }, accessTokenPayload));
			this._updateFilterMessage();
			this.channelAdapter.subscribe(timeout).receive("ok", async ({ postgres_changes }) => {
				if (!this.socket._isManualToken()) this.socket.setAuth();
				if (postgres_changes === void 0) {
					callback === null || callback === void 0 || callback(REALTIME_SUBSCRIBE_STATES.SUBSCRIBED);
					return;
				}
				this._updatePostgresBindings(postgres_changes, callback);
			}).receive("error", (error) => {
				this.state = CHANNEL_STATES$1.errored;
				callback === null || callback === void 0 || callback(REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR, new Error(JSON.stringify(Object.values(error).join(", ") || "error")));
			}).receive("timeout", () => {
				callback === null || callback === void 0 || callback(REALTIME_SUBSCRIBE_STATES.TIMED_OUT);
			});
		}
		return this;
	}
	_updatePostgresBindings(postgres_changes, callback) {
		var _a;
		const clientPostgresBindings = this.bindings.postgres_changes;
		const bindingsLen = (_a = clientPostgresBindings === null || clientPostgresBindings === void 0 ? void 0 : clientPostgresBindings.length) !== null && _a !== void 0 ? _a : 0;
		const newPostgresBindings = [];
		for (let i = 0; i < bindingsLen; i++) {
			const clientPostgresBinding = clientPostgresBindings[i];
			const { filter: { event, schema, table, filter } } = clientPostgresBinding;
			const serverPostgresFilter = postgres_changes && postgres_changes[i];
			if (serverPostgresFilter && serverPostgresFilter.event === event && RealtimeChannel.isFilterValueEqual(serverPostgresFilter.schema, schema) && RealtimeChannel.isFilterValueEqual(serverPostgresFilter.table, table) && RealtimeChannel.isFilterValueEqual(serverPostgresFilter.filter, filter)) newPostgresBindings.push(Object.assign(Object.assign({}, clientPostgresBinding), { id: serverPostgresFilter.id }));
			else {
				this.unsubscribe();
				this.state = CHANNEL_STATES$1.errored;
				callback === null || callback === void 0 || callback(REALTIME_SUBSCRIBE_STATES.CHANNEL_ERROR, /* @__PURE__ */ new Error("mismatch between server and client bindings for postgres changes"));
				return;
			}
		}
		this.bindings.postgres_changes = newPostgresBindings;
		if (this.state != CHANNEL_STATES$1.errored && callback) callback(REALTIME_SUBSCRIBE_STATES.SUBSCRIBED);
	}
	/**
	* Returns the current presence state for this channel.
	*
	* The shape is a map keyed by presence key (for example a user id) where each entry contains the
	* tracked metadata for that user.
	*
	* @category Realtime
	*/
	presenceState() {
		return this.presence.state;
	}
	/**
	* Sends the supplied payload to the presence tracker so other subscribers can see that this
	* client is online. Use `untrack` to stop broadcasting presence for the same key.
	*
	* @category Realtime
	*/
	async track(payload, opts = {}) {
		return await this.send({
			type: "presence",
			event: "track",
			payload
		}, opts.timeout || this.timeout);
	}
	/**
	* Removes the current presence state for this client.
	*
	* @category Realtime
	*/
	async untrack(opts = {}) {
		return await this.send({
			type: "presence",
			event: "untrack"
		}, opts);
	}
	/**
	* Listen to realtime events on this channel.
	* @category Realtime
	*
	* @remarks
	* - By default, Broadcast and Presence are enabled for all projects.
	* - By default, listening to database changes is disabled for new projects due to database performance and security concerns. You can turn it on by managing Realtime's [replication](/docs/guides/api#realtime-api-overview).
	* - You can receive the "previous" data for updates and deletes by setting the table's `REPLICA IDENTITY` to `FULL` (e.g., `ALTER TABLE your_table REPLICA IDENTITY FULL;`).
	* - Row level security is not applied to delete statements. When RLS is enabled and replica identity is set to full, only the primary key is sent to clients.
	*
	* @example Listen to broadcast messages
	* ```js
	* const channel = supabase.channel("room1")
	*
	* channel.on("broadcast", { event: "cursor-pos" }, (payload) => {
	*   console.log("Cursor position received!", payload);
	* }).subscribe((status) => {
	*   if (status === "SUBSCRIBED") {
	*     channel.send({
	*       type: "broadcast",
	*       event: "cursor-pos",
	*       payload: { x: Math.random(), y: Math.random() },
	*     });
	*   }
	* });
	* ```
	*
	* @example Listen to presence sync
	* ```js
	* const channel = supabase.channel('room1')
	* channel
	*   .on('presence', { event: 'sync' }, () => {
	*     console.log('Synced presence state: ', channel.presenceState())
	*   })
	*   .subscribe(async (status) => {
	*     if (status === 'SUBSCRIBED') {
	*       await channel.track({ online_at: new Date().toISOString() })
	*     }
	*   })
	* ```
	*
	* @example Listen to presence join
	* ```js
	* const channel = supabase.channel('room1')
	* channel
	*   .on('presence', { event: 'join' }, ({ newPresences }) => {
	*     console.log('Newly joined presences: ', newPresences)
	*   })
	*   .subscribe(async (status) => {
	*     if (status === 'SUBSCRIBED') {
	*       await channel.track({ online_at: new Date().toISOString() })
	*     }
	*   })
	* ```
	*
	* @example Listen to presence leave
	* ```js
	* const channel = supabase.channel('room1')
	* channel
	*   .on('presence', { event: 'leave' }, ({ leftPresences }) => {
	*     console.log('Newly left presences: ', leftPresences)
	*   })
	*   .subscribe(async (status) => {
	*     if (status === 'SUBSCRIBED') {
	*       await channel.track({ online_at: new Date().toISOString() })
	*       await channel.untrack()
	*     }
	*   })
	* ```
	*
	* @example Listen to all database changes
	* ```js
	* supabase
	*   .channel('room1')
	*   .on('postgres_changes', { event: '*', schema: '*' }, payload => {
	*     console.log('Change received!', payload)
	*   })
	*   .subscribe()
	* ```
	*
	* @example Listen to a specific table
	* ```js
	* supabase
	*   .channel('room1')
	*   .on('postgres_changes', { event: '*', schema: 'public', table: 'countries' }, payload => {
	*     console.log('Change received!', payload)
	*   })
	*   .subscribe()
	* ```
	*
	* @example Listen to inserts
	* ```js
	* supabase
	*   .channel('room1')
	*   .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'countries' }, payload => {
	*     console.log('Change received!', payload)
	*   })
	*   .subscribe()
	* ```
	*
	* @exampleDescription Listen to updates
	* By default, Supabase will send only the updated record. If you want to receive the previous values as well you can
	* enable full replication for the table you are listening to:
	*
	* ```sql
	* alter table "your_table" replica identity full;
	* ```
	*
	* @example Listen to updates
	* ```js
	* supabase
	*   .channel('room1')
	*   .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'countries' }, payload => {
	*     console.log('Change received!', payload)
	*   })
	*   .subscribe()
	* ```
	*
	* @exampleDescription Listen to deletes
	* By default, Supabase does not send deleted records. If you want to receive the deleted record you can
	* enable full replication for the table you are listening to:
	*
	* ```sql
	* alter table "your_table" replica identity full;
	* ```
	*
	* @example Listen to deletes
	* ```js
	* supabase
	*   .channel('room1')
	*   .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'countries' }, payload => {
	*     console.log('Change received!', payload)
	*   })
	*   .subscribe()
	* ```
	*
	* @exampleDescription Listen to multiple events
	* You can chain listeners if you want to listen to multiple events for each table.
	*
	* @example Listen to multiple events
	* ```js
	* supabase
	*   .channel('room1')
	*   .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'countries' }, handleRecordInserted)
	*   .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'countries' }, handleRecordDeleted)
	*   .subscribe()
	* ```
	*
	* @exampleDescription Listen to row level changes
	* You can listen to individual rows using the format `{table}:{col}=eq.{val}` - where `{col}` is the column name, and `{val}` is the value which you want to match.
	*
	* @example Listen to row level changes
	* ```js
	* supabase
	*   .channel('room1')
	*   .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'countries', filter: 'id=eq.200' }, handleRecordUpdated)
	*   .subscribe()
	* ```
	*/
	on(type, filter, callback) {
		const stateCheck = this.channelAdapter.isJoined() || this.channelAdapter.isJoining();
		const typeCheck = type === REALTIME_LISTEN_TYPES.PRESENCE || type === REALTIME_LISTEN_TYPES.POSTGRES_CHANGES;
		if (stateCheck && typeCheck) {
			this.socket.log("channel", `cannot add \`${type}\` callbacks for ${this.topic} after \`subscribe()\`.`);
			throw new Error(`cannot add \`${type}\` callbacks for ${this.topic} after \`subscribe()\`.`);
		}
		return this._on(type, filter, callback);
	}
	/**
	* Sends a broadcast message explicitly via REST API.
	*
	* This method always uses the REST API endpoint regardless of WebSocket connection state.
	* Useful when you want to guarantee REST delivery or when gradually migrating from implicit REST fallback.
	*
	* @param event The name of the broadcast event
	* @param payload Payload to be sent (required)
	* @param opts Options including timeout
	* @returns Promise resolving to object with success status, and error details if failed
	*
	* @category Realtime
	*/
	async httpSend(event, payload, opts = {}) {
		var _a;
		if (payload === void 0 || payload === null) return Promise.reject("Payload is required for httpSend()");
		const headers = {
			apikey: this.socket.apiKey ? this.socket.apiKey : "",
			"Content-Type": "application/json"
		};
		if (this.socket.accessTokenValue) headers["Authorization"] = `Bearer ${this.socket.accessTokenValue}`;
		const options = {
			method: "POST",
			headers,
			body: JSON.stringify({ messages: [{
				topic: this.subTopic,
				event,
				payload,
				private: this.private
			}] })
		};
		const response = await this._fetchWithTimeout(this.broadcastEndpointURL, options, (_a = opts.timeout) !== null && _a !== void 0 ? _a : this.timeout);
		if (response.status === 202) return { success: true };
		let errorMessage = response.statusText;
		try {
			const errorBody = await response.json();
			errorMessage = errorBody.error || errorBody.message || errorMessage;
		} catch (_b) {}
		return Promise.reject(new Error(errorMessage));
	}
	/**
	* Sends a message into the channel.
	*
	* @param args Arguments to send to channel
	* @param args.type The type of event to send
	* @param args.event The name of the event being sent
	* @param args.payload Payload to be sent
	* @param opts Options to be used during the send process
	*
	* @category Realtime
	*
	* @remarks
	* - When using REST you don't need to subscribe to the channel
	* - REST calls are only available from 2.37.0 onwards
	*
	* @example Send a message via websocket
	* ```js
	* const channel = supabase.channel('room1')
	*
	* channel.subscribe((status) => {
	*   if (status === 'SUBSCRIBED') {
	*     channel.send({
	*       type: 'broadcast',
	*       event: 'cursor-pos',
	*       payload: { x: Math.random(), y: Math.random() },
	*     })
	*   }
	* })
	* ```
	*
	* @exampleResponse Send a message via websocket
	* ```js
	* ok | timed out | error
	* ```
	*
	* @example Send a message via REST
	* ```js
	* supabase
	*   .channel('room1')
	*   .httpSend('cursor-pos', { x: Math.random(), y: Math.random() })
	* ```
	*/
	async send(args, opts = {}) {
		var _a, _b;
		if (!this.channelAdapter.canPush() && args.type === "broadcast") {
			console.warn("Realtime send() is automatically falling back to REST API. This behavior will be deprecated in the future. Please use httpSend() explicitly for REST delivery.");
			const { event, payload: endpoint_payload } = args;
			const headers = {
				apikey: this.socket.apiKey ? this.socket.apiKey : "",
				"Content-Type": "application/json"
			};
			if (this.socket.accessTokenValue) headers["Authorization"] = `Bearer ${this.socket.accessTokenValue}`;
			const options = {
				method: "POST",
				headers,
				body: JSON.stringify({ messages: [{
					topic: this.subTopic,
					event,
					payload: endpoint_payload,
					private: this.private
				}] })
			};
			try {
				const response = await this._fetchWithTimeout(this.broadcastEndpointURL, options, (_a = opts.timeout) !== null && _a !== void 0 ? _a : this.timeout);
				await ((_b = response.body) === null || _b === void 0 ? void 0 : _b.cancel());
				return response.ok ? "ok" : "error";
			} catch (error) {
				if (error.name === "AbortError") return "timed out";
				else return "error";
			}
		} else return new Promise((resolve) => {
			var _a, _b, _c;
			const push = this.channelAdapter.push(args.type, args, opts.timeout || this.timeout);
			if (args.type === "broadcast" && !((_c = (_b = (_a = this.params) === null || _a === void 0 ? void 0 : _a.config) === null || _b === void 0 ? void 0 : _b.broadcast) === null || _c === void 0 ? void 0 : _c.ack)) resolve("ok");
			push.receive("ok", () => resolve("ok"));
			push.receive("error", () => resolve("error"));
			push.receive("timeout", () => resolve("timed out"));
		});
	}
	/**
	* Updates the payload that will be sent the next time the channel joins (reconnects).
	* Useful for rotating access tokens or updating config without re-creating the channel.
	*
	* @category Realtime
	*/
	updateJoinPayload(payload) {
		this.channelAdapter.updateJoinPayload(payload);
	}
	/**
	* Leaves the channel.
	*
	* Unsubscribes from server events, and instructs channel to terminate on server.
	* Triggers onClose() hooks.
	*
	* To receive leave acknowledgements, use the a `receive` hook to bind to the server ack, ie:
	* channel.unsubscribe().receive("ok", () => alert("left!") )
	*
	* @category Realtime
	*/
	async unsubscribe(timeout = this.timeout) {
		return new Promise((resolve) => {
			this.channelAdapter.unsubscribe(timeout).receive("ok", () => resolve("ok")).receive("timeout", () => resolve("timed out")).receive("error", () => resolve("error"));
		});
	}
	/**
	* Destroys and stops related timers.
	*
	* @category Realtime
	*/
	teardown() {
		this.channelAdapter.teardown();
	}
	/** @internal */
	async _fetchWithTimeout(url, options, timeout) {
		const controller = new AbortController();
		const id = setTimeout(() => controller.abort(), timeout);
		const response = await this.socket.fetch(url, Object.assign(Object.assign({}, options), { signal: controller.signal }));
		clearTimeout(id);
		return response;
	}
	/** @internal */
	_on(type, filter, callback) {
		const typeLower = type.toLocaleLowerCase();
		const binding = {
			type: typeLower,
			filter,
			callback,
			ref: this.channelAdapter.on(type, callback)
		};
		if (this.bindings[typeLower]) this.bindings[typeLower].push(binding);
		else this.bindings[typeLower] = [binding];
		this._updateFilterMessage();
		return this;
	}
	/**
	* Registers a callback that will be executed when the channel closes.
	*
	* @internal
	*/
	_onClose(callback) {
		this.channelAdapter.onClose(callback);
	}
	/**
	* Registers a callback that will be executed when the channel encounteres an error.
	*
	* @internal
	*/
	_onError(callback) {
		this.channelAdapter.onError(callback);
	}
	/** @internal */
	_updateFilterMessage() {
		this.channelAdapter.updateFilterBindings((binding, payload, ref) => {
			var _a, _b, _c, _d, _e, _f, _g;
			const typeLower = binding.event.toLocaleLowerCase();
			if (this._notThisChannelEvent(typeLower, ref)) return false;
			const bind = (_a = this.bindings[typeLower]) === null || _a === void 0 ? void 0 : _a.find((bind) => bind.ref === binding.ref);
			if (!bind) return true;
			if ([
				"broadcast",
				"presence",
				"postgres_changes"
			].includes(typeLower)) if ("id" in bind) {
				const bindId = bind.id;
				const bindEvent = (_b = bind.filter) === null || _b === void 0 ? void 0 : _b.event;
				return bindId && ((_c = payload.ids) === null || _c === void 0 ? void 0 : _c.includes(bindId)) && (bindEvent === "*" || (bindEvent === null || bindEvent === void 0 ? void 0 : bindEvent.toLocaleLowerCase()) === ((_d = payload.data) === null || _d === void 0 ? void 0 : _d.type.toLocaleLowerCase()));
			} else {
				const bindEvent = (_f = (_e = bind === null || bind === void 0 ? void 0 : bind.filter) === null || _e === void 0 ? void 0 : _e.event) === null || _f === void 0 ? void 0 : _f.toLocaleLowerCase();
				return bindEvent === "*" || bindEvent === ((_g = payload === null || payload === void 0 ? void 0 : payload.event) === null || _g === void 0 ? void 0 : _g.toLocaleLowerCase());
			}
			else return bind.type.toLocaleLowerCase() === typeLower;
		});
	}
	/** @internal */
	_notThisChannelEvent(event, ref) {
		const { close, error, leave, join } = CHANNEL_EVENTS$1;
		return ref && [
			close,
			error,
			leave,
			join
		].includes(event) && ref !== this.joinPush.ref;
	}
	/** @internal */
	_updateFilterTransform() {
		this.channelAdapter.updatePayloadTransform((event, payload, ref) => {
			if (typeof payload === "object" && "ids" in payload) {
				const postgresChanges = payload.data;
				const { schema, table, commit_timestamp, type, errors } = postgresChanges;
				const enrichedPayload = {
					schema,
					table,
					commit_timestamp,
					eventType: type,
					new: {},
					old: {},
					errors
				};
				return Object.assign(Object.assign({}, enrichedPayload), this._getPayloadRecords(postgresChanges));
			}
			return payload;
		});
	}
	copyBindings(other) {
		if (this.joinedOnce) throw new Error("cannot copy bindings into joined channel");
		for (const kind in other.bindings) for (const binding of other.bindings[kind]) this._on(binding.type, binding.filter, binding.callback);
	}
	/**
	* Compares two optional filter values for equality.
	* Treats undefined, null, and empty string as equivalent empty values.
	* @internal
	*/
	static isFilterValueEqual(serverValue, clientValue) {
		return (serverValue !== null && serverValue !== void 0 ? serverValue : void 0) === (clientValue !== null && clientValue !== void 0 ? clientValue : void 0);
	}
	/** @internal */
	_getPayloadRecords(payload) {
		const records = {
			new: {},
			old: {}
		};
		if (payload.type === "INSERT" || payload.type === "UPDATE") records.new = convertChangeData(payload.columns, payload.record);
		if (payload.type === "UPDATE" || payload.type === "DELETE") records.old = convertChangeData(payload.columns, payload.old_record);
		return records;
	}
};
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/phoenix/socketAdapter.js
var SocketAdapter = class {
	constructor(endPoint, options) {
		this.socket = new Socket(endPoint, options);
	}
	get timeout() {
		return this.socket.timeout;
	}
	get endPoint() {
		return this.socket.endPoint;
	}
	get transport() {
		return this.socket.transport;
	}
	get heartbeatIntervalMs() {
		return this.socket.heartbeatIntervalMs;
	}
	get heartbeatCallback() {
		return this.socket.heartbeatCallback;
	}
	set heartbeatCallback(callback) {
		this.socket.heartbeatCallback = callback;
	}
	get heartbeatTimer() {
		return this.socket.heartbeatTimer;
	}
	get pendingHeartbeatRef() {
		return this.socket.pendingHeartbeatRef;
	}
	get reconnectTimer() {
		return this.socket.reconnectTimer;
	}
	get vsn() {
		return this.socket.vsn;
	}
	get encode() {
		return this.socket.encode;
	}
	get decode() {
		return this.socket.decode;
	}
	get reconnectAfterMs() {
		return this.socket.reconnectAfterMs;
	}
	get sendBuffer() {
		return this.socket.sendBuffer;
	}
	get stateChangeCallbacks() {
		return this.socket.stateChangeCallbacks;
	}
	connect() {
		this.socket.connect();
	}
	disconnect(callback, code, reason, timeout = 1e4) {
		return new Promise((resolve) => {
			setTimeout(() => resolve("timeout"), timeout);
			this.socket.disconnect(() => {
				callback();
				resolve("ok");
			}, code, reason);
		});
	}
	push(data) {
		this.socket.push(data);
	}
	log(kind, msg, data) {
		this.socket.log(kind, msg, data);
	}
	makeRef() {
		return this.socket.makeRef();
	}
	onOpen(callback) {
		this.socket.onOpen(callback);
	}
	onClose(callback) {
		this.socket.onClose(callback);
	}
	onError(callback) {
		this.socket.onError(callback);
	}
	onMessage(callback) {
		this.socket.onMessage(callback);
	}
	isConnected() {
		return this.socket.isConnected();
	}
	isConnecting() {
		return this.socket.connectionState() == CONNECTION_STATE.connecting;
	}
	isDisconnecting() {
		return this.socket.connectionState() == CONNECTION_STATE.closing;
	}
	connectionState() {
		return this.socket.connectionState();
	}
	endPointURL() {
		return this.socket.endPointURL();
	}
	sendHeartbeat() {
		this.socket.sendHeartbeat();
	}
	/**
	* @internal
	*/
	getSocket() {
		return this.socket;
	}
};
//#endregion
//#region node_modules/@supabase/realtime-js/dist/module/RealtimeClient.js
var CONNECTION_TIMEOUTS = {
	HEARTBEAT_INTERVAL: 25e3,
	RECONNECT_DELAY: 10,
	HEARTBEAT_TIMEOUT_FALLBACK: 100
};
var RECONNECT_INTERVALS = [
	1e3,
	2e3,
	5e3,
	1e4
];
var DEFAULT_RECONNECT_FALLBACK = 1e4;
var WORKER_SCRIPT = `
  addEventListener("message", (e) => {
    if (e.data.event === "start") {
      setInterval(() => postMessage({ event: "keepAlive" }), e.data.interval);
    }
  });`;
var RealtimeClient = class {
	get endPoint() {
		return this.socketAdapter.endPoint;
	}
	get timeout() {
		return this.socketAdapter.timeout;
	}
	get transport() {
		return this.socketAdapter.transport;
	}
	get heartbeatCallback() {
		return this.socketAdapter.heartbeatCallback;
	}
	get heartbeatIntervalMs() {
		return this.socketAdapter.heartbeatIntervalMs;
	}
	get heartbeatTimer() {
		if (this.worker) return this._workerHeartbeatTimer;
		return this.socketAdapter.heartbeatTimer;
	}
	get pendingHeartbeatRef() {
		if (this.worker) return this._pendingWorkerHeartbeatRef;
		return this.socketAdapter.pendingHeartbeatRef;
	}
	get reconnectTimer() {
		return this.socketAdapter.reconnectTimer;
	}
	get vsn() {
		return this.socketAdapter.vsn;
	}
	get encode() {
		return this.socketAdapter.encode;
	}
	get decode() {
		return this.socketAdapter.decode;
	}
	get reconnectAfterMs() {
		return this.socketAdapter.reconnectAfterMs;
	}
	get sendBuffer() {
		return this.socketAdapter.sendBuffer;
	}
	get stateChangeCallbacks() {
		return this.socketAdapter.stateChangeCallbacks;
	}
	/**
	* Initializes the Socket.
	*
	* @param endPoint The string WebSocket endpoint, ie, "ws://example.com/socket", "wss://example.com", "/socket" (inherited host & protocol)
	* @param httpEndpoint The string HTTP endpoint, ie, "https://example.com", "/" (inherited host & protocol)
	* @param options.transport The Websocket Transport, for example WebSocket. This can be a custom implementation
	* @param options.timeout The default timeout in milliseconds to trigger push timeouts.
	* @param options.params The optional params to pass when connecting.
	* @param options.headers Deprecated: headers cannot be set on websocket connections and this option will be removed in the future.
	* @param options.heartbeatIntervalMs The millisec interval to send a heartbeat message.
	* @param options.heartbeatCallback The optional function to handle heartbeat status and latency.
	* @param options.logger The optional function for specialized logging, ie: logger: (kind, msg, data) => { console.log(`${kind}: ${msg}`, data) }
	* @param options.logLevel Sets the log level for Realtime
	* @param options.encode The function to encode outgoing messages. Defaults to JSON: (payload, callback) => callback(JSON.stringify(payload))
	* @param options.decode The function to decode incoming messages. Defaults to Serializer's decode.
	* @param options.reconnectAfterMs he optional function that returns the millsec reconnect interval. Defaults to stepped backoff off.
	* @param options.worker Use Web Worker to set a side flow. Defaults to false.
	* @param options.workerUrl The URL of the worker script. Defaults to https://realtime.supabase.com/worker.js that includes a heartbeat event call to keep the connection alive.
	* @param options.vsn The protocol version to use when connecting. Supported versions are "1.0.0" and "2.0.0". Defaults to "2.0.0".
	*
	* @category Realtime
	*
	* @example Example for a public channel
	* ```ts
	* import RealtimeClient from '@supabase/realtime-js'
	*
	* const client = new RealtimeClient('https://xyzcompany.supabase.co/realtime/v1', {
	*   params: { apikey: 'public-anon-key' },
	* })
	* client.connect()
	* ```
	*/
	constructor(endPoint, options) {
		var _a;
		this.channels = new Array();
		this.accessTokenValue = null;
		this.accessToken = null;
		this.apiKey = null;
		this.httpEndpoint = "";
		/** @deprecated headers cannot be set on websocket connections */
		this.headers = {};
		this.params = {};
		this.ref = 0;
		this.serializer = new Serializer();
		this._manuallySetToken = false;
		this._authPromise = null;
		this._workerHeartbeatTimer = void 0;
		this._pendingWorkerHeartbeatRef = null;
		/**
		* Use either custom fetch, if provided, or default fetch to make HTTP requests
		*
		* @internal
		*/
		this._resolveFetch = (customFetch) => {
			if (customFetch) return (...args) => customFetch(...args);
			return (...args) => fetch(...args);
		};
		if (!((_a = options === null || options === void 0 ? void 0 : options.params) === null || _a === void 0 ? void 0 : _a.apikey)) throw new Error("API key is required to connect to Realtime");
		this.apiKey = options.params.apikey;
		this.socketAdapter = new SocketAdapter(endPoint, this._initializeOptions(options));
		this.httpEndpoint = httpEndpointURL(endPoint);
		this.fetch = this._resolveFetch(options === null || options === void 0 ? void 0 : options.fetch);
	}
	/**
	* Connects the socket, unless already connected.
	*
	* @category Realtime
	*/
	connect() {
		if (this.isConnecting() || this.isDisconnecting() || this.isConnected()) return;
		if (this.accessToken && !this._authPromise) this._setAuthSafely("connect");
		this._setupConnectionHandlers();
		try {
			this.socketAdapter.connect();
		} catch (error) {
			const errorMessage = error.message;
			if (errorMessage.includes("Node.js")) throw new Error(`${errorMessage}\n\nTo use Realtime in Node.js, you need to provide a WebSocket implementation:

Option 1: Use Node.js 22+ which has native WebSocket support
Option 2: Install and provide the "ws" package:

  npm install ws

  import ws from "ws"
  const client = new RealtimeClient(url, {
    ...options,
    transport: ws
  })`);
			throw new Error(`WebSocket not available: ${errorMessage}`);
		}
		this._handleNodeJsRaceCondition();
	}
	/**
	* Returns the URL of the websocket.
	* @returns string The URL of the websocket.
	*
	* @category Realtime
	*/
	endpointURL() {
		return this.socketAdapter.endPointURL();
	}
	/**
	* Disconnects the socket.
	*
	* @param code A numeric status code to send on disconnect.
	* @param reason A custom reason for the disconnect.
	*
	* @category Realtime
	*/
	async disconnect(code, reason) {
		if (this.isDisconnecting()) return "ok";
		return await this.socketAdapter.disconnect(() => {
			clearInterval(this._workerHeartbeatTimer);
			this._terminateWorker();
		}, code, reason);
	}
	/**
	* Returns all created channels
	*
	* @category Realtime
	*/
	getChannels() {
		return this.channels;
	}
	/**
	* Unsubscribes, removes and tears down a single channel
	* @param channel A RealtimeChannel instance
	*
	* @category Realtime
	*/
	async removeChannel(channel) {
		const status = await channel.unsubscribe();
		if (status === "ok") channel.teardown();
		if (this.channels.length === 0) this.disconnect();
		return status;
	}
	/**
	* Unsubscribes, removes and tears down all channels
	*
	* @category Realtime
	*/
	async removeAllChannels() {
		const promises = this.channels.map(async (channel) => {
			const result = await channel.unsubscribe();
			channel.teardown();
			return result;
		});
		const result = await Promise.all(promises);
		this.disconnect();
		return result;
	}
	/**
	* Logs the message.
	*
	* For customized logging, `this.logger` can be overridden in Client constructor.
	*
	* @category Realtime
	*/
	log(kind, msg, data) {
		this.socketAdapter.log(kind, msg, data);
	}
	/**
	* Returns the current state of the socket.
	*
	* @category Realtime
	*/
	connectionState() {
		return this.socketAdapter.connectionState() || CONNECTION_STATE.closed;
	}
	/**
	* Returns `true` is the connection is open.
	*
	* @category Realtime
	*/
	isConnected() {
		return this.socketAdapter.isConnected();
	}
	/**
	* Returns `true` if the connection is currently connecting.
	*
	* @category Realtime
	*/
	isConnecting() {
		return this.socketAdapter.isConnecting();
	}
	/**
	* Returns `true` if the connection is currently disconnecting.
	*
	* @category Realtime
	*/
	isDisconnecting() {
		return this.socketAdapter.isDisconnecting();
	}
	/**
	* Creates (or reuses) a {@link RealtimeChannel} for the provided topic.
	*
	* Topics are automatically prefixed with `realtime:` to match the Realtime service.
	* If a channel with the same topic already exists it will be returned instead of creating
	* a duplicate connection.
	*
	* @category Realtime
	*/
	channel(topic, params = { config: {} }) {
		const realtimeTopic = `realtime:${topic}`;
		const exists = this.getChannels().find((c) => c.topic === realtimeTopic);
		if (!exists) {
			const chan = new RealtimeChannel(`realtime:${topic}`, params, this);
			this.channels.push(chan);
			return chan;
		} else return exists;
	}
	/**
	* Push out a message if the socket is connected.
	*
	* If the socket is not connected, the message gets enqueued within a local buffer, and sent out when a connection is next established.
	*
	* @category Realtime
	*/
	push(data) {
		this.socketAdapter.push(data);
	}
	/**
	* Sets the JWT access token used for channel subscription authorization and Realtime RLS.
	*
	* If param is null it will use the `accessToken` callback function or the token set on the client.
	*
	* On callback used, it will set the value of the token internal to the client.
	*
	* When a token is explicitly provided, it will be preserved across channel operations
	* (including removeChannel and resubscribe). The `accessToken` callback will not be
	* invoked until `setAuth()` is called without arguments.
	*
	* @param token A JWT string to override the token set on the client.
	*
	* @example Setting the authorization header
	* // Use a manual token (preserved across resubscribes, ignores accessToken callback)
	* client.realtime.setAuth('my-custom-jwt')
	*
	* // Switch back to using the accessToken callback
	* client.realtime.setAuth()
	*
	* @category Realtime
	*/
	async setAuth(token = null) {
		this._authPromise = this._performAuth(token);
		try {
			await this._authPromise;
		} finally {
			this._authPromise = null;
		}
	}
	/**
	* Returns true if the current access token was explicitly set via setAuth(token),
	* false if it was obtained via the accessToken callback.
	* @internal
	*/
	_isManualToken() {
		return this._manuallySetToken;
	}
	/**
	* Sends a heartbeat message if the socket is connected.
	*
	* @category Realtime
	*/
	async sendHeartbeat() {
		this.socketAdapter.sendHeartbeat();
	}
	/**
	* Sets a callback that receives lifecycle events for internal heartbeat messages.
	* Useful for instrumenting connection health (e.g. sent/ok/timeout/disconnected).
	*
	* @category Realtime
	*/
	onHeartbeat(callback) {
		this.socketAdapter.heartbeatCallback = this._wrapHeartbeatCallback(callback);
	}
	/**
	* Return the next message ref, accounting for overflows
	*
	* @internal
	*/
	_makeRef() {
		return this.socketAdapter.makeRef();
	}
	/**
	* Removes a channel from RealtimeClient
	*
	* @param channel An open subscription.
	*
	* @internal
	*/
	_remove(channel) {
		this.channels = this.channels.filter((c) => c.topic !== channel.topic);
	}
	/**
	* Perform the actual auth operation
	* @internal
	*/
	async _performAuth(token = null) {
		let tokenToSend;
		let isManualToken = false;
		if (token) {
			tokenToSend = token;
			isManualToken = true;
		} else if (this.accessToken) try {
			tokenToSend = await this.accessToken();
		} catch (e) {
			this.log("error", "Error fetching access token from callback", e);
			tokenToSend = this.accessTokenValue;
		}
		else tokenToSend = this.accessTokenValue;
		if (isManualToken) this._manuallySetToken = true;
		else if (this.accessToken) this._manuallySetToken = false;
		if (this.accessTokenValue != tokenToSend) {
			this.accessTokenValue = tokenToSend;
			this.channels.forEach((channel) => {
				const payload = {
					access_token: tokenToSend,
					version: DEFAULT_VERSION
				};
				tokenToSend && channel.updateJoinPayload(payload);
				if (channel.joinedOnce && channel.channelAdapter.isJoined()) channel.channelAdapter.push(CHANNEL_EVENTS$1.access_token, { access_token: tokenToSend });
			});
		}
	}
	/**
	* Wait for any in-flight auth operations to complete
	* @internal
	*/
	async _waitForAuthIfNeeded() {
		if (this._authPromise) await this._authPromise;
	}
	/**
	* Safely call setAuth with standardized error handling
	* @internal
	*/
	_setAuthSafely(context = "general") {
		if (!this._isManualToken()) this.setAuth().catch((e) => {
			this.log("error", `Error setting auth in ${context}`, e);
		});
	}
	/** @internal */
	_setupConnectionHandlers() {
		this.socketAdapter.onOpen(() => {
			(this._authPromise || (this.accessToken && !this.accessTokenValue ? this.setAuth() : Promise.resolve())).catch((e) => {
				this.log("error", "error waiting for auth on connect", e);
			});
			if (this.worker && !this.workerRef) this._startWorkerHeartbeat();
		});
		this.socketAdapter.onClose(() => {
			if (this.worker && this.workerRef) this._terminateWorker();
		});
		this.socketAdapter.onMessage((message) => {
			if (message.ref && message.ref === this._pendingWorkerHeartbeatRef) this._pendingWorkerHeartbeatRef = null;
		});
	}
	/** @internal */
	_handleNodeJsRaceCondition() {
		if (this.socketAdapter.isConnected()) this.socketAdapter.getSocket().onConnOpen();
	}
	/** @internal */
	_wrapHeartbeatCallback(heartbeatCallback) {
		return (status, latency) => {
			if (status == "sent") this._setAuthSafely();
			if (heartbeatCallback) heartbeatCallback(status, latency);
		};
	}
	/** @internal */
	_startWorkerHeartbeat() {
		if (this.workerUrl) this.log("worker", `starting worker for from ${this.workerUrl}`);
		else this.log("worker", `starting default worker`);
		const objectUrl = this._workerObjectUrl(this.workerUrl);
		this.workerRef = new Worker(objectUrl);
		this.workerRef.onerror = (error) => {
			this.log("worker", "worker error", error.message);
			this._terminateWorker();
			this.disconnect();
		};
		this.workerRef.onmessage = (event) => {
			if (event.data.event === "keepAlive") this.sendHeartbeat();
		};
		this.workerRef.postMessage({
			event: "start",
			interval: this.heartbeatIntervalMs
		});
	}
	/**
	* Terminate the Web Worker and clear the reference
	* @internal
	*/
	_terminateWorker() {
		if (this.workerRef) {
			this.log("worker", "terminating worker");
			this.workerRef.terminate();
			this.workerRef = void 0;
		}
	}
	/** @internal */
	_workerObjectUrl(url) {
		let result_url;
		if (url) result_url = url;
		else {
			const blob = new Blob([WORKER_SCRIPT], { type: "application/javascript" });
			result_url = URL.createObjectURL(blob);
		}
		return result_url;
	}
	/**
	* Initialize socket options with defaults
	* @internal
	*/
	_initializeOptions(options) {
		var _a, _b, _c, _d, _e, _f, _g, _h, _j;
		this.worker = (_a = options === null || options === void 0 ? void 0 : options.worker) !== null && _a !== void 0 ? _a : false;
		this.accessToken = (_b = options === null || options === void 0 ? void 0 : options.accessToken) !== null && _b !== void 0 ? _b : null;
		const result = {};
		result.timeout = (_c = options === null || options === void 0 ? void 0 : options.timeout) !== null && _c !== void 0 ? _c : DEFAULT_TIMEOUT$1;
		result.heartbeatIntervalMs = (_d = options === null || options === void 0 ? void 0 : options.heartbeatIntervalMs) !== null && _d !== void 0 ? _d : CONNECTION_TIMEOUTS.HEARTBEAT_INTERVAL;
		result.transport = (_e = options === null || options === void 0 ? void 0 : options.transport) !== null && _e !== void 0 ? _e : WebSocketFactory.getWebSocketConstructor();
		result.params = options === null || options === void 0 ? void 0 : options.params;
		result.logger = options === null || options === void 0 ? void 0 : options.logger;
		result.heartbeatCallback = this._wrapHeartbeatCallback(options === null || options === void 0 ? void 0 : options.heartbeatCallback);
		result.reconnectAfterMs = (_f = options === null || options === void 0 ? void 0 : options.reconnectAfterMs) !== null && _f !== void 0 ? _f : ((tries) => {
			return RECONNECT_INTERVALS[tries - 1] || DEFAULT_RECONNECT_FALLBACK;
		});
		let defaultEncode;
		let defaultDecode;
		const vsn = (_g = options === null || options === void 0 ? void 0 : options.vsn) !== null && _g !== void 0 ? _g : DEFAULT_VSN$1;
		switch (vsn) {
			case VSN_1_0_0:
				defaultEncode = (payload, callback) => {
					return callback(JSON.stringify(payload));
				};
				defaultDecode = (payload, callback) => {
					return callback(JSON.parse(payload));
				};
				break;
			case VSN_2_0_0:
				defaultEncode = this.serializer.encode.bind(this.serializer);
				defaultDecode = this.serializer.decode.bind(this.serializer);
				break;
			default: throw new Error(`Unsupported serializer version: ${result.vsn}`);
		}
		result.vsn = vsn;
		result.encode = (_h = options === null || options === void 0 ? void 0 : options.encode) !== null && _h !== void 0 ? _h : defaultEncode;
		result.decode = (_j = options === null || options === void 0 ? void 0 : options.decode) !== null && _j !== void 0 ? _j : defaultDecode;
		result.beforeReconnect = this._reconnectAuth.bind(this);
		if ((options === null || options === void 0 ? void 0 : options.logLevel) || (options === null || options === void 0 ? void 0 : options.log_level)) {
			this.logLevel = options.logLevel || options.log_level;
			result.params = Object.assign(Object.assign({}, result.params), { log_level: this.logLevel });
		}
		if (this.worker) {
			if (typeof window !== "undefined" && !window.Worker) throw new Error("Web Worker is not supported");
			this.workerUrl = options === null || options === void 0 ? void 0 : options.workerUrl;
			result.autoSendHeartbeat = !this.worker;
		}
		return result;
	}
	/** @internal */
	async _reconnectAuth() {
		await this._waitForAuthIfNeeded();
		if (!this.isConnected()) this.connect();
	}
};
//#endregion
//#region features/session/gather.js
function createGather({ identity, readSession, connect, publish, open, announce, changed, uuid }) {
	let binding = null, session = null, lookup = null, received = /* @__PURE__ */ new Set(), latest = null, delivery = null, joined = false;
	let members = {}, opened = "", report = null, submitting = false;
	const same = (a, b) => a?.campaign === b?.campaign && a?.user === b?.user && a?.gm === b?.gm;
	const current = (b) => binding === b && same(b, identity());
	function state() {
		return {
			ready: !!binding && current(binding) && joined,
			busy: submitting,
			session,
			online: Object.values(members).filter((tabs) => tabs.some((t) => t.player === true)).length,
			report: report && {
				view: report.view,
				total: report.expected.size,
				opened: report.opened.size
			}
		};
	}
	function disconnect() {
		const old = delivery;
		delivery = null;
		joined = false;
		latest = null;
		received = /* @__PURE__ */ new Set();
		members = {};
		opened = "";
		report = null;
		submitting = false;
		old?.close();
	}
	function reset() {
		binding = null;
		session = null;
		lookup = null;
		disconnect();
		changed(state());
	}
	function presence(rows) {
		members = rows;
		if (report) {
			for (const [user, tabs] of Object.entries(rows)) if (tabs.some((t) => t.player === true && t.opened === report.id)) {
				report.expected.add(user);
				report.opened.add(user);
			}
		}
		changed(state());
	}
	async function receive(message, b, s, channel) {
		if (!current(b) || session !== s || delivery !== channel || b.gm || !message?.id || !["map", "image"].includes(message.view) || !message.target || received.has(message.id)) return;
		received.add(message.id);
		latest = message.id;
		const valid = () => current(b) && session === s && delivery === channel && latest === message.id;
		try {
			if (await readSession(b.campaign) !== s || !valid()) return;
			if (!await open(message, valid) || !valid()) return;
			opened = message.id;
			await channel.track({
				player: true,
				opened
			});
		} catch (error) {
			if (valid()) announce("Kunde inte öppna spelarvyn. " + error.message);
		}
	}
	function refresh() {
		const value = identity();
		if (!value) {
			if (binding) reset();
			return Promise.resolve();
		}
		if (!same(value, binding)) {
			reset();
			binding = value;
		}
		if (lookup) return lookup;
		const b = binding;
		const pending = (async () => {
			const s = await readSession(b.campaign);
			if (!current(b)) return;
			if (s === session && delivery) {
				await delivery.refreshAuth();
				return;
			}
			disconnect();
			session = s;
			if (s) {
				const channel = connect(s, b, {
					message: (m) => void receive(m, b, s, channel),
					presence: (rows) => {
						if (current(b) && channel === delivery) presence(rows);
					},
					status: async (ready) => {
						if (!current(b) || channel !== delivery) return;
						joined = ready;
						if (ready) await channel.track({
							player: !b.gm,
							opened
						});
						changed(state());
					}
				});
				delivery = channel;
				channel.start();
			}
			changed(state());
		})().catch((error) => {
			if (current(b)) console.warn("Kunde inte ansluta till spelmötet", error.message);
		}).finally(() => {
			if (lookup === pending) lookup = null;
		});
		lookup = pending;
		return pending;
	}
	async function send(view, target, prepare) {
		const b = binding, s = session, channel = delivery;
		if (!b?.gm || !current(b) || !s || !channel || !joined || submitting || !target) return false;
		submitting = true;
		changed(state());
		const valid = () => current(b) && s === session && channel === delivery;
		try {
			if (prepare && !await prepare()) return false;
			if (!valid()) return false;
			const id = uuid();
			report = {
				id,
				view,
				opened: /* @__PURE__ */ new Set(),
				expected: new Set(Object.entries(members).filter(([, tabs]) => tabs.some((t) => t.player === true)).map(([user]) => user))
			};
			if (await publish(b.campaign, s, view, target, id) !== id) throw Error("Servern bekräftade inte samlingen.");
			return valid();
		} catch (error) {
			if (valid()) {
				report = null;
				announce("Kunde inte samla spelarna. " + error.message);
			}
			return false;
		} finally {
			if (valid()) {
				submitting = false;
				changed(state());
			}
		}
	}
	return {
		refresh,
		reset,
		state,
		send
	};
}
//#endregion
//#region features/session/gather-ui.js
var byId = (id) => document.getElementById(id);
var rpc = (name, values) => dbJson("rpc/" + name, {
	method: "POST",
	body: JSON.stringify(values)
});
function identity() {
	const user = typeof supabaseSession !== "undefined" && supabaseSession?.user?.id;
	return user && centralCampaignId && supabaseSession.access_token && activeUser() ? {
		campaign: centralCampaignId,
		user,
		gm: !!(activeUser().admin || centralCampaignRole === "gm")
	} : null;
}
function connect(session, b, events) {
	const socket = new RealtimeClient(SUPABASE_URL.replace(/^https:/, "wss:") + "/realtime/v1", {
		params: { apikey: SUPABASE_KEY },
		accessToken: async () => supabaseSession?.access_token || null
	});
	const channel = socket.channel("gather:" + session, { config: {
		private: true,
		presence: { key: b.user }
	} });
	channel.on("broadcast", { event: "gather" }, ({ payload }) => events.message(payload)).on("presence", { event: "sync" }, () => events.presence(channel.presenceState()));
	return {
		start: () => channel.subscribe((status) => events.status(status === "SUBSCRIBED")),
		track: (data) => channel.track(data),
		refreshAuth: () => socket.setAuth(),
		close: () => {
			socket.removeChannel(channel).finally(() => socket.disconnect());
		}
	};
}
async function openDestination(message, valid) {
	const isMap = message.view === "map", panel = byId(isMap ? "mapPage" : "legolasPanel");
	if (!panel || !valid()) return false;
	if (isMap) {
		await loadCampaignMaps(false);
		if (!valid() || campaignActiveMapId !== message.target || !campaignMaps.some((m) => m.id === message.target && m.player_visible)) return false;
		adventureRequestedMap = null;
	} else if (!await window.aleaGatherGallery?.accessible(message.target) || !valid()) return false;
	window.closeGameSessionPanel?.();
	window.aleaGatherGallery?.closeViewer();
	if (panel.classList.contains("hidden")) byId(isMap ? "mapNavBtn" : "materialNavBtn")?.click();
	else if (isMap) await viewCampaignMap(message.target, false);
	if (!valid() || panel.classList.contains("hidden")) return false;
	if (!isMap && !await window.aleaGatherGallery.focus(message.target, valid)) return false;
	const end = performance.now() + 3e4;
	while (valid() && !panel.classList.contains("hidden") && performance.now() < end) {
		const img = byId(isMap ? "mapImage" : "arcaneGalleryImage");
		if ((isMap ? activeCampaignMap?.id === message.target && img?.getAttribute("src") === activeCampaignMap.image_url : window.aleaGatherGallery.visibleId() === message.target) && img?.complete && img.naturalWidth > 0) {
			byId(isMap ? "mapViewport" : "arcaneGalleryPicture")?.scrollIntoView({
				block: "center",
				behavior: "instant"
			});
			showBackupToast(isMap ? "Spelledaren samlade gruppen på " + activeCampaignMap.name : "Spelledaren visar " + img.alt);
			return true;
		}
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
	return false;
}
function render(state) {
	for (const button of document.querySelectorAll("[data-gather-view]")) {
		const unavailable = button.dataset.gatherView === "map" ? !activeCampaignMap?.player_visible || campaignActiveMapId !== activeCampaignMap.id : !window.aleaGatherGallery?.target(button.dataset.gatherView);
		button.disabled = !state.ready || state.busy || unavailable;
		button.title = !state.ready ? "Samling kräver anslutning till ett pågående spelmöte" : unavailable ? button.dataset.gatherView === "map" ? "Gör först kartan aktuell för spelarna" : "Välj en bild" : "Öppna vyn för spelmötets anslutna spelare";
	}
	for (const el of document.querySelectorAll("[data-gather-status]")) {
		const r = state.report;
		el.textContent = r?.view === el.dataset.gatherStatus ? r.total ? r.opened + " av " + r.total + " spelare har öppnat " + (r.view === "map" ? "kartan." : "bilden.") : "Inga spelare var anslutna." : state.ready && identity()?.gm ? state.online === 1 ? "1 spelare ansluten." : state.online + " spelare anslutna." : "";
	}
}
var gather = createGather({
	identity,
	connect,
	open: openDestination,
	announce: (m) => showBackupToast(m),
	readSession: (campaign) => rpc("read_gather_session", { p_campaign_id: campaign }),
	publish: (campaign, session, view, target, id) => rpc("send_session_gather", {
		p_campaign_id: campaign,
		p_session_id: session,
		p_view: view,
		p_target_id: target,
		p_command_id: id
	}),
	changed: render,
	uuid: () => crypto.randomUUID()
});
window.aleaGather = {
	refresh: gather.refresh,
	render: () => render(gather.state())
};
document.addEventListener("click", (event) => {
	const button = event.target.closest("[data-gather-view]");
	if (!button || button.disabled) return;
	const view = button.dataset.gatherView;
	if (view === "map") {
		if (adventureCanManage() && activeCampaignMap?.id === campaignActiveMapId) gather.send("map", campaignActiveMapId);
	} else {
		const image = window.aleaGatherGallery?.target(view);
		if (image) gather.send("image", image.id, image.prepare);
	}
});
window.addEventListener("pagehide", gather.reset);
window.addEventListener("offline", gather.reset);
window.addEventListener("online", gather.refresh);
window.addEventListener("pageshow", gather.refresh);
document.addEventListener("visibilitychange", () => {
	if (!document.hidden) gather.refresh();
});
new MutationObserver(() => {
	if (!byId("loginScreen").classList.contains("hidden")) gather.reset();
	else gather.refresh();
}).observe(byId("loginScreen"), {
	attributes: true,
	attributeFilter: ["class"]
});
gather.refresh();
function createMessenger(campaign, user, { request, changed, identity }) {
	const listeners = /* @__PURE__ */ new Set(), rooms = /* @__PURE__ */ new Map();
	let hydrated = false, closed = false, running, queued = false, timer, backoff = 1e3;
	function rpc(name, args) {
		if (closed) throw Error("Inkorgen är stängd.");
		return request("rpc/messenger_" + name, {
			method: "POST",
			body: JSON.stringify({
				c: campaign,
				...args
			})
		});
	}
	async function reconcile() {
		queued = true;
		if (running) return running;
		running = (async () => {
			do {
				queued = false;
				const [summary, incoming] = await Promise.all([rpc("overview", {}), rpc("incoming", {})]);
				if (closed) return;
				hydrated = true;
				rooms.clear();
				for (const row of summary) rooms.set(row.kind === "DM" ? row.peer : row.kind, row);
				changed();
				for (const callback of listeners) callback();
				if (incoming.length) {
					await rpc("ack", {
						ids: incoming.map((m) => m.seq),
						seen: false
					});
					if (incoming.length === 100) queued = true;
				}
			} while (queued && !closed);
			backoff = 1e3;
		})().finally(() => {
			running = null;
		});
		return running;
	}
	function schedule(delay = 80) {
		if (closed || timer) return;
		timer = setTimeout(() => {
			timer = null;
			reconcile().catch(() => {
				if (!closed) {
					schedule(backoff);
					backoff = Math.min(3e4, backoff * 2);
				}
			});
		}, delay);
	}
	return {
		identity,
		user,
		totalUnread: () => Array.from(rooms.values()).reduce((sum, r) => sum + Number(r.unread), 0),
		sections: (offset, limit) => rpc("sections", {
			page_offset: offset,
			page_limit: limit
		}),
		info: (p) => rooms.get(p.owner),
		schedule,
		listen(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		async ready() {
			if (!hydrated) await reconcile();
		},
		async history(p, { before, from, after, until, limit = 35 } = {}) {
			const room = rooms.get(p.owner);
			if (!room || closed) return [];
			const params = new URLSearchParams({
				thread_id: "eq." + room.room,
				order: "seq." + (after || from ? "asc" : "desc"),
				limit: String(limit)
			});
			if (before) params.append("seq", "lt." + before);
			if (after) params.append("seq", "gt." + after);
			if (from) params.append("seq", "gte." + from);
			if (until) params.append("seq", "lte." + until);
			return (await request("messenger_history_view?" + params)).sort((a, b) => a.seq - b.seq);
		},
		async mark(p, ids) {
			if (ids.length) {
				await rpc("ack", {
					ids,
					seen: true
				});
				schedule();
			}
		},
		async send(p, text, id) {
			if (p.owner === "SYSTEM" || p.self) throw Error("Skrivskyddad konversation.");
			await rpc("send", {
				peer: p.owner === "GROUP" ? null : p.owner,
				body_text: text,
				request: id
			});
			await reconcile();
		},
		close() {
			closed = true;
			clearTimeout(timer);
			rooms.clear();
			listeners.clear();
		}
	};
}
//#endregion
//#region features/party/components.json
var components_default = [
	{
		"key": "ARCANE_PARTY_RAIL_TOP",
		"width": 120,
		"height": 197,
		"use": "Spelarlistans topp",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_RAIL_TOP/d2b97b9cb633d884ec81797982cfc8e3422536b467c0b1884d3081fafc4bf793.webp"
	},
	{
		"key": "ARCANE_PARTY_RAIL_MIDDLE",
		"width": 120,
		"height": 38,
		"use": "Repeterbar spelarlist",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_RAIL_MIDDLE/f1c216202a3cd35b59a73295756ecf3230f3f382fc809df8e9b021230ee52873.webp"
	},
	{
		"key": "ARCANE_PARTY_RAIL_BOTTOM",
		"width": 120,
		"height": 172,
		"use": "Spelarlistans fot",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_RAIL_BOTTOM/19bdf494a2004b4334e7948fadb3d17004944f322799c59267b097c195be22a2.webp"
	},
	{
		"key": "ARCANE_PARTY_LAMP_GREEN",
		"width": 66,
		"height": 66,
		"use": "På plats",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_LAMP_GREEN/ac78d7288076fddff7da9755f6f8339dd0f137a8f6837e895dcb1d2b4b12c4f6.webp"
	},
	{
		"key": "ARCANE_PARTY_LAMP_YELLOW",
		"width": 66,
		"height": 66,
		"use": "Annan vy",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_LAMP_YELLOW/741bc6644ff3a1c5e327e3c1c14cac6588d0ef8131f460b9fd9cb91fd52f6923.webp"
	},
	{
		"key": "ARCANE_PARTY_LAMP_RED",
		"width": 66,
		"height": 66,
		"use": "Frånkopplad",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_LAMP_RED/f235a5105c7c7b1d94fe3ac143460dcd8a1f0d29ab5e94ab501876050f72a42b.webp"
	},
	{
		"key": "ARCANE_PARTY_ENVELOPE",
		"width": 109,
		"height": 76,
		"use": "Oläst brev",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_ENVELOPE/2d05c6cef07cbf1d97c8db9de565c704722de1def296b72c4acebac76b332607.webp"
	},
	{
		"key": "ARCANE_PARTY_MESSAGE_COUNTER",
		"width": 52,
		"height": 53,
		"use": "Bricka för dynamiskt antal",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_MESSAGE_COUNTER/7e35891407bff114cb27e7ef4dadd41234386a61af8ff6ffd8cce65de738231f.webp"
	},
	{
		"key": "ARCANE_PARTY_DRAWER_HANDLE",
		"width": 63,
		"height": 540,
		"use": "Draghandtag",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_DRAWER_HANDLE/dd03e71ab6938196f7ab1e7cbe38d808dd8e609345b5360e72d7dc91e0b301ff.webp"
	},
	{
		"key": "ARCANE_PARTY_ARROW_LEFT",
		"width": 52,
		"height": 105,
		"use": "Fäll ut",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_ARROW_LEFT/466b66954b52d7474e68131ea04e35fe866bbd800ce339709bae8cb2b2dd1bfb.webp"
	},
	{
		"key": "ARCANE_PARTY_ARROW_RIGHT",
		"width": 52,
		"height": 105,
		"use": "Fäll in",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_ARROW_RIGHT/fe48867e09bf90273ad8de30cff76247e15e822d998eff0bbd31aa115e518034.webp"
	},
	{
		"key": "ARCANE_PARTY_PORTRAIT_FRAME",
		"width": 160,
		"height": 161,
		"use": "Öppen porträttram",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PORTRAIT_FRAME/7cd0c150f98185b22fe91d6eb29fadd35baf3d97cce902f74428a6308c4ece91.webp"
	},
	{
		"key": "ARCANE_PARTY_PANEL_TOP",
		"width": 361,
		"height": 144,
		"use": "Panelens överstycke",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PANEL_TOP/5c052775e0ebd7c1944e0a56390c6eb9522082aa804a39f415375c59e6636e81.webp"
	},
	{
		"key": "ARCANE_PARTY_PANEL_MIDDLE",
		"width": 361,
		"height": 72,
		"use": "Repeterbara panelsidor",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PANEL_MIDDLE/80b33031935b24902a398906c43182615eedae3ba023a3f41b66d5656946cd36.webp"
	},
	{
		"key": "ARCANE_PARTY_PANEL_BOTTOM",
		"width": 361,
		"height": 140,
		"use": "Panelens understycke",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PANEL_BOTTOM/1f35099c91c8d451a86ffd088ceab5798fa37f110c993b3775d914d4beb7df3a.webp"
	},
	{
		"key": "ARCANE_PARTY_PANEL_BACKGROUND",
		"width": 240,
		"height": 148,
		"use": "Repeterbart läder",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PANEL_BACKGROUND/ee7a6c1d473a7624e00147d3c2c33f4d5c1a9e6aa2bd6af5a8f7e1c6a5cb96b5.webp"
	},
	{
		"key": "ARCANE_PARTY_PANEL_DIVIDER",
		"width": 182,
		"height": 17,
		"use": "Avdelare mellan deltagare",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PANEL_DIVIDER/52fe05ef7f6fd1b1692cda91b1a159fdb3f6b226238b5c66aec3124aaef483ce.webp"
	},
	{
		"key": "ARCANE_PARTY_PANEL_COMPASS",
		"width": 139,
		"height": 116,
		"use": "Panelens kompass",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PANEL_COMPASS/adf5f373106d1ff232e0fe0ca963c8bd185dfea95b9bdb9606ba9dcf147ce438.webp"
	},
	{
		"key": "ARCANE_PARTY_BORDER_TOP_LEFT",
		"width": 129,
		"height": 109,
		"use": "Övre vänstra hörn",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_BORDER_TOP_LEFT/c89f9a4320b5b7f898451ba23e182a41647e9e6d1130fb8ca5d857307188dcbb.webp"
	},
	{
		"key": "ARCANE_PARTY_BORDER_TOP_RIGHT",
		"width": 133,
		"height": 115,
		"use": "Övre högra hörn",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_BORDER_TOP_RIGHT/7dbcbb31ccf79180dd38ced585f7365c54e03db27b3861f3df6d29154b167275.webp"
	},
	{
		"key": "ARCANE_PARTY_BORDER_BOTTOM_LEFT",
		"width": 140,
		"height": 73,
		"use": "Nedre vänstra hörn",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_BORDER_BOTTOM_LEFT/2e0492c007fde6378c1a159c727c2b52aee1a802f8ba88df618b868a1844539a.webp"
	},
	{
		"key": "ARCANE_PARTY_BORDER_BOTTOM_RIGHT",
		"width": 140,
		"height": 73,
		"use": "Nedre högra hörn",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_BORDER_BOTTOM_RIGHT/905c6cadb942b8c874419658eea7e33d2a1a9a9309513004ca2f61cbe8781a18.webp"
	},
	{
		"key": "ARCANE_PARTY_BORDER_HORIZONTAL",
		"width": 300,
		"height": 55,
		"use": "Vågrät kantbård",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_BORDER_HORIZONTAL/7f00ef214172c48ed06b8fc08eec50cdeaf59af8f150a3d3bce6aa8f62bfa03e.webp"
	},
	{
		"key": "ARCANE_PARTY_BORDER_VERTICAL",
		"width": 55,
		"height": 300,
		"use": "Lodrät kantbård",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_BORDER_VERTICAL/a80d4fc54f4a9cdcf2d1b68a4195ca72605eba82915e2d8dd3b8b2977de9c461.webp"
	},
	{
		"key": "ARCANE_MESSENGER_GROUP_PORTRAIT",
		"sourceKey": "ARCANE_GALLERY_ICON_GROUP",
		"width": 85,
		"height": 83,
		"use": "Gruppkonversation",
		"asset_path": "hermes/system-asset/ARCANE_GALLERY_ICON_GROUP/407b2415dd5e349b59125eee3dc0a35c3a077ae1f3512f2a1609af1aca21ca16.webp"
	},
	{
		"key": "ARCANE_MESSENGER_SYSTEM_PORTRAIT",
		"sourceKey": "ARCANE_PARTY_PANEL_COMPASS",
		"width": 139,
		"height": 116,
		"use": "Personlig systemhistorik",
		"asset_path": "hermes/system-asset/ARCANE_PARTY_PANEL_COMPASS/adf5f373106d1ff232e0fe0ca963c8bd185dfea95b9bdb9606ba9dcf147ce438.webp"
	}
];
//#endregion
//#region features/honors/honors-image-resolver.js
/**
* Resolve only HERMES-published public assets. The stable image_asset_id stored
* on an honor definition matches arcane_system_assets.asset_key.
* Private Drive originals and guessed paths are never used as image fallbacks.
*/
var supabaseOrigin = () => globalThis.ALEA_SUPABASE_CONFIG?.url || "https://wbmosmkirsitkonejzpg.supabase.co";
var publicBase = () => supabaseOrigin() + "/storage/v1/object/public/alea-hermes-public/";
function verifiedHonorImageUrl(record) {
	if (!record) return null;
	if (record.publication_status && record.publication_status !== "published") return null;
	if (typeof record.asset_key === "string" && record.asset_key.startsWith("hermes-alea:")) return globalThis.aleaHermesAssetResolver?.urlForRecord(record) || null;
	const PUBLIC_BASE = publicBase();
	let value = record.public_url || record.optimized_public_url;
	if (!value && typeof record.asset_path === "string") {
		const path = record.asset_path.replace(/^\/+/, "");
		if (!path.startsWith("hermes/")) return null;
		value = PUBLIC_BASE + path.split("/").map(encodeURIComponent).join("/");
	}
	if (typeof value !== "string") return null;
	try {
		const parsed = new URL(value);
		if (parsed.protocol !== "https:" || !parsed.href.startsWith(PUBLIC_BASE) || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
		if (!/\.(webp|avif|png)$/i.test(parsed.pathname)) return null;
		return parsed.href;
	} catch {
		return null;
	}
}
//#endregion
//#region features/party/panel.js
function element(tag, className) {
	const node = document.createElement(tag);
	node.className = className;
	return node;
}
function picture(src) {
	const img = document.createElement("img");
	img.src = src;
	img.alt = "";
	img.draggable = false;
	return img;
}
function partyFirstName(name) {
	return name?.trim().split(/\s+/, 1)[0] || "Namnlös";
}
function partyProfileName(displayName, fallback) {
	const given = displayName?.trim().split(/[\s.@_+]/u, 1)[0];
	return given ? given.charAt(0).toLocaleUpperCase("sv-SE") + given.slice(1) : fallback;
}
function loadArt(components, target) {
	const art = {};
	for (const { key, url } of components) {
		const shortName = key.replace("ARCANE_PARTY_", "");
		art[shortName] = url;
		target.style.setProperty("--" + shortName.toLowerCase().replaceAll("_", "-"), "url(\"" + url + "\")");
	}
	return art;
}
var neutralPortrait = new URL("data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAGGbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAAAAAAAOcGl0bQAAAAAAAQAAACxpbG9jAAAAAEQAAAIAAQAAAAEAAAQkAAAG9wACAAAAAQAAAa4AAAJ2AAAAQmlpbmYAAAAAAAIAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAABppbmZlAgAAAAACAABhdjAxQWxwaGEAAAAAGmlyZWYAAAAAAAAADmF1eGwAAgABAAEAAADDaXBycAAAAJ1pcGNvAAAAFGlzcGUAAAAAAAAAoAAAALYAAAAQcGl4aQAAAAADCAgIAAAADGF2MUOBAAwAAAAAE2NvbHJuY2x4AAEADQAGgAAAAA5waXhpAAAAAAEIAAAADGF2MUOBABwAAAAAOGF1eEMAAAAAdXJuOm1wZWc6bXBlZ0I6Y2ljcDpzeXN0ZW1zOmF1eGlsaWFyeTphbHBoYQAAAAAeaXBtYQAAAAAAAAACAAEEAQKDBAACBAEFhgcAAAl1bWRhdBIACgYYHeftWFQy6QRErAYYFLT6/qxf8eWdxiizxwC2nAvQMJ7Ma41+gmarnnGfhZHLMhd7Dl6j0QDuGi0cSGIwHRh6xq6kDAuTW1eDmKa8o/dkn6jmdTRLOji2a5pwn5XA1so3YgyiG9IYYAPYnpouLtNAL4HANXjsyIkJW030nM7yMt1oAjbD7xtP5WAX12tQO+zJnAyIxnw5/cofrpZJ7k3GcdL9lA99EcxQpDeJk3efLS7ZcNevz6aNLUdSFLfJgawpNw8ZMA04LsFJEvCmrhpUPH82cweZlCJZtppTHJoeBeEjVcq655TAuPn81rIlUVohhH4bjHgL7Dic3+9kJgyDcddOQIMzSLyD/pTOnc5sey6pkVE1sCxsbDfvw+1bFmYOLVm/LnftOBtaEBAmFFSzRjPCJ7NrkiQGFzOWrK3/YEJl/1x+4uqVfLRWbMz5uI7oV2Zi2+p7j7rO/UwfOweR/AXmygCAyLvf7WWKWR07FfpcnDyOhpERug2dfJFrSvFSlGUvmt3Y62yYZnI0csATgb5CjOW5ZknaWVJdxKu3Ens3/8WtqRZ8yVaCZ/33YWrLa0qZ4Kk6XPaaqEDr5Z5PnEnpHLfaNMrZKU98voeSEUoEFxwgg7Fp3qljAnIHx79CJLuLBYX6j1VWWLbr98YeoehPFiIHaD/fd8Ex9wVLvLZIYW4byzHhQfe+m/bi+rhtOtYs3KHsqUrCXFbdKNR2nqKFSWdkrcy7PFdGYZcelTYbPLt/u3gOZ6wycFjrCrq/LWDKX6JdV5ByPGvsYgLWPYKdXKwy6txMWglUs6TYPwyWyz/RZ9/JuW+Qo4H+YmVzgBIACgoYHeftWiAhoNCAMuYNEwHh4Xd0cccYsVUgzaR+1DYUlP+9MtQjWfnqulLpR9zAEa3/FzycLbRX/rZRLnibOnEw52h2xV2SWTd9kki06K/SlBoa68eYmlKLoEiy0vKZg1CyAGjd8WxOyL4HqUTxvp7HNgi9dEvTw+MBEzFgjvHx3JYAFEYv4n0BVxustVLVf3rY9LxsuajQ7wdKUVkCO7gSkiKiN6+whM8ubkvOZHNqRBKe24DQeZtVAbIrJPm//fJsbq3ceWKp6HaE53fgs0SXBIrwLdgm2Yof0aKaw5a8TnX2T0PJWx2bET+71M99lNVbWobRu6WFXFo0AaJAMfrCirEyC+kIQw+WMVKbvB5fImMULbriW/isM1iSk1u7VkI8C/c2mInjuMu/iSupwDo+wjp0H2d/w3aGZQs014HWvZnKsJ++VJg06oK8oS1Zdbyps3kswGLsink6SEDDNnLAhkq0rOFC0NjSCU0sWvZAyLvSwkrar1ur+qxeo1xQZvdm1nCLxyIf3+iPffh25t7+ByZgiSJAlyTFn7htYJGOkKAcpKOWZruNszupXbRvaVpfcXfWX1zeHAg+yoajvHHwQsGzOlg6sC3jOmXYT+NYBuSRuBrRwK8EtBgeCNjsSbRtPeWlrUoXxS+I+5okM8MS1TkEtqlcIiB86BCrGGO7lwHBI255tsP5AmFxvKv9atLdAzEPq9Q1wPobqPIpv5dmeIo0SHmrjLUlWNtWW9vNLFFpdvlBpxIgCLjSK8AsUZNlLCWD01EHsT0Nb/2CtX1bYJBYqWtvTxmRelpcXJKgombyHAnZydLjzwQcmGVB9r2RL9prroB6uCBxosKrTe1gZlapCTuiSGeSy2p92fUwERI4NXDMbwjPeZg760jb4OxFfmcGSp8R9ZX/2dMrW39UaQfvNnvXLun0oCyFfk1Z4tINjEWjcmGtsYX/UXjnKz6Ww9aD15Vu36THiotk5I+3R6UqBMsfjOm1po/GdlZqZ9lodjQwgkLDNFbeV2wYxaTrWGe6HjqLngBbJ9IJXFJctiBASBi/eHXEjFpZfsKpCpaOZ86Op/i7yuvChY3u9Oia1VXXwYVO/fu4f3sGdLkwEsAZr/WqwsZ7Tot2OSGcQkljckuuygb/vvLkdk5cwuXRvZcoQpLnM0kMwTBMKjvnZQFiNP5sBASHtKfHOztsjnQ/wZ4sT2ne3/mD6jK8KaJgmphz0t5BhMO+cGErUHuK3lt34hx2W1loCpHS2RzQE3yfOpUBDsB99ckHOVQX0Uog8H/8SmSabBDV2wOWOvaKBHV2wOe22ni105fUq+mBx8Iz4Gia00RprVAO4+cHj5QrFXFLQw9OUD8dKrhUzsxKSzW4lTwgDpozCn7Xf0c2PIU9OXQEfGmhwu1PXw/0miqUolQU9k+8ER8KklVKjWSiX0SMDYjOwm+XAdoxjRsK1mgcOK1v8vIb4lU6tUlOD9fpB5DADTz9uMW5PjFVc4dv2YMvMtV7GbhmD4mb7tQz1C/Ez5WSOcuuLYs0kdq9KrHgzfJHkG0aRXbHMpvCQO2x0DN8TlzPjI+mA5EqgxTtfx1xrXBMCBjiXzAqTvkPpmL/Tk18uGwOUAj+hk7i4EDZOoMaXPQGjo/1+qNFRkcfj6SwU5Klt3bPoS2NrGW11D+MtXEzzzDTwqdh7lzDqP/NSji/vCu+6gnK/NC27dXIgfHVeU5BiuJV8JRifO6uBz8c82FsKKGIqhlrhpR7CZwntrOAW/JwYKJQIK7K0vlIW7a6eysEqPkf/rRHbBjX2IJoEjuS1ZomofANiQFrkFCbttUdVCvodngfOVwDJD3Nf4A6qC/NwAfdwfm4wPWmh/lwYDzgv3hw1QOq+BB9Xo16mG+FtFH9pMKWR3snOCFOuEMIbb5OIDGyJpiIYgs08ddGuZUIuc+YmOGvqkw/QJmJIaxEaf8Gt9rFK8vh+MwTWHT8nyPpP9mEaBz3G0NoDk50npeoEg/jIWeYIgzFObw2UO1x6GDFRtgpACQHuInMNWP4fOYdMQMt0GpJBQTm8p0QDqIq3w2OZQCnXt9vuXIjeeL/V5PNTbaeby/9OQDICzqqf5Md2PHrDQ2XYECM6QoKIH7K90yr0FQU237Qzz8ffcW5sKZ74NJuCztX8YRNZaNc6f/E+mzpEy5RFjKZ6It4+yX2s2zsCZjnOxMwwZs4Myj+yfDbThrpTxPUC4D8J5YOgZWEwVVl/saG4bSH3DfTTEIGm98iABZ2qmLa6JeEeACO9QHcaoDFb6emZ9sHSPPTwT+x1c7070+jiMb+kyXpkvJ19l2TgKdJ/XyqMWET+bezotyfrKKiV92nIcj8SxIqNUAE4FQvm3Bv4Fnhxwi/8UA=", "" + import.meta.url).href;
var mobileScreen = "(max-width:900px), (pointer:coarse) and (max-height:540px) and (max-width:1000px)";
function createPartyPanel(mount, art, { opened = false, onStatus, onRead, onPortrait, onDetails, onVisibility } = {}) {
	mount.innerHTML = `<div class="viewport"><div class="drawer" data-open="false">
    <button id="grip" type="button" aria-controls="members"></button>
    <button type="button" class="party-shared-unread" hidden><span aria-hidden="true">✉</span><small></small></button>
    <div id="members"></div><section class="party-details" aria-label="Personinformation" inert></section>
  </div></div>`;
	const drawer = mount.querySelector(".drawer");
	const members = mount.querySelector("#members");
	const grip = mount.querySelector("#grip");
	const details = mount.querySelector(".party-details");
	const media = matchMedia(mobileScreen);
	let adventure = false, desktopAdventureOpened = false;
	const supportsFull = () => Boolean(onDetails && (media.matches || adventure));
	let state = 0, roster = [], selected, records = /* @__PURE__ */ new Map();
	const key = (person) => person.owner ?? person.name;
	const shared = drawer.querySelector(".party-shared-unread");
	function openPerson(person, intent, trigger) {
		if (supportsFull()) {
			select(person, intent);
			setState(2);
		} else {
			setState(1);
			onRead?.(person, trigger || records.get(key(person))?.frame || grip, intent);
		}
	}
	shared.onclick = () => {
		const person = roster.find((p) => key(p) === selected) || roster.find((p) => p.self) || roster[0];
		if (person) openPerson(person, { mode: "inbox" }, shared);
	};
	function setSharedUnread(n) {
		shared.hidden = !n;
		shared.querySelector("small").textContent = String(n);
		shared.setAttribute("aria-label", "Öppna inkorgen · " + n + " olästa grupp- och systembrev");
	}
	function positionWaitingLetter() {
		if (state !== 0 || !supportsFull()) return;
		const waiting = roster.find((person) => person.unread > 0);
		const row = waiting && records.get(key(waiting))?.row;
		const shift = row ? Math.max(0, row.offsetTop + row.offsetHeight + 6 - drawer.clientHeight) : 0;
		members.style.setProperty("--peek-shift", -shift + "px");
	}
	function select(person, messages = false) {
		selected = key(person);
		for (const [id, entry] of records) entry.frame.setAttribute("aria-pressed", String(id === selected));
		onDetails?.(details, person, messages);
	}
	function setState(value) {
		const next = Math.max(0, Math.min(value, supportsFull() ? 2 : 1));
		if (next === 2 && selected === void 0 && roster.length) select(roster.find((p) => p.character) || roster[0]);
		state = next;
		drawer.dataset.state = String(state);
		drawer.dataset.open = String(state > 0);
		grip.setAttribute("aria-expanded", String(state > 0));
		grip.setAttribute("aria-label", state === 2 ? "Till porträtten" : state === 1 ? "Fäll in spelarlistan" : "Öppna spelarlistan");
		for (const entry of records.values()) entry.row.querySelector(".portrait").inert = state === 0;
		details.inert = state !== 2;
		if (state === 0) positionWaitingLetter();
		onVisibility?.(state === 2);
	}
	grip.onclick = () => setState(state === 0 ? 1 : state - 1);
	drawer.addEventListener("keydown", (event) => {
		if (event.key === "Escape" && state > 0 || event.target === grip && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
			event.preventDefault();
			event.stopPropagation();
			setState(state + (event.key === "ArrowLeft" ? 1 : -1));
			grip.focus({ preventScroll: true });
		}
	});
	function createRow(person) {
		const row = element("div", "member");
		const portrait = element("div", "portrait");
		const frame = element(onDetails || person.character && onPortrait ? "button" : "span", "face");
		if (frame.tagName === "BUTTON") {
			frame.type = "button";
			frame.setAttribute("aria-label", "Visa " + person.name);
			frame.onclick = () => {
				const messages = Boolean(person.unread);
				if (supportsFull()) {
					select(person, messages);
					setState(2);
				} else if (messages) onRead?.(person, frame);
				else onPortrait?.(person, frame);
			};
		} else {
			frame.setAttribute("role", "img");
			frame.setAttribute("aria-label", person.name);
		}
		const photo = picture(person.portrait || neutralPortrait);
		if (person.portrait) photo.addEventListener("error", () => {
			photo.src = neutralPortrait;
		}, { once: true });
		frame.append(photo);
		const lamp = element(onStatus ? "button" : "span", "lamp");
		if (onStatus) lamp.type = "button";
		else lamp.setAttribute("role", "img");
		lamp.append(picture(art.LAMP_GREEN));
		portrait.append(frame);
		portrait.append(lamp);
		const mail = element("button", "mail");
		mail.type = "button";
		const letter = picture(art.ENVELOPE);
		const count = element("span", "count");
		mail.append(letter, count);
		let lastUnread;
		function refresh() {
			lamp.firstChild.src = art["LAMP_" + (person.colour || "GREEN")];
			lamp.classList.toggle("unknown", !person.colour);
			lamp.setAttribute("aria-label", person.name + " · " + person.statusLabel);
			const unread = person.unread || 0;
			mail.hidden = !unread;
			count.hidden = !unread;
			count.textContent = unread > 99 ? "99+" : unread;
			mail.setAttribute("aria-label", person.name + ", " + unread + " olästa brev");
			if (unread !== lastUnread) {
				lastUnread = unread;
				positionWaitingLetter();
			}
		}
		if (onStatus) lamp.onclick = () => {
			onStatus(person);
			refresh();
		};
		mail.onclick = () => openPerson(person, true, mail);
		row.append(portrait, mail);
		refresh();
		return {
			row,
			frame,
			refresh,
			update(next) {
				person = next;
				frame.setAttribute("aria-label", "Visa " + person.name);
				const src = person.portrait || neutralPortrait;
				if (photo.getAttribute("src") !== src) photo.src = src;
				refresh();
			}
		};
	}
	function setPeople(people) {
		const next = /* @__PURE__ */ new Map();
		people.forEach((person, index) => {
			const id = key(person);
			const entry = records.get(id) || createRow(person);
			entry.update(person);
			next.set(id, entry);
			if (members.children[index] !== entry.row) members.insertBefore(entry.row, members.children[index] || null);
		});
		for (const [id, entry] of records) if (!next.has(id)) entry.row.remove();
		const previous = roster.find((p) => key(p) === selected);
		records = next;
		roster = people;
		const current = people.find((p) => key(p) === selected);
		if (!current) selected = void 0;
		else if (current.character !== previous?.character && state === 2) select(current, { refreshPerson: true });
		setState(state);
		return [...records.values()];
	}
	let drag;
	let suppressClick = false;
	drawer.addEventListener("click", (event) => {
		if (suppressClick && event.detail) {
			event.preventDefault();
			event.stopImmediatePropagation();
			suppressClick = false;
		}
	}, true);
	drawer.onpointerdown = (event) => {
		if (!event.isPrimary || event.button !== 0 || event.target.closest("textarea,input,select,[contenteditable=true]")) return;
		suppressClick = false;
		const style = getComputedStyle(drawer);
		const travel = drawer.offsetWidth - parseFloat(style.borderLeftWidth);
		const offset = new DOMMatrixReadOnly(style.transform).m41;
		const captor = event.target;
		drag = {
			id: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			offset,
			travel,
			captor,
			state
		};
	};
	drawer.onpointermove = (event) => {
		if (drag?.id !== event.pointerId) return;
		const dx = event.clientX - drag.startX;
		if (!suppressClick) {
			const dy = event.clientY - drag.startY;
			if (Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx)) {
				drag = null;
				return;
			}
			if (Math.abs(dx) < 5) return;
			drag.captor.setPointerCapture(event.pointerId);
			drawer.classList.add("dragging");
			suppressClick = true;
		}
		const offset = Math.min(drag.travel, Math.max(0, drag.offset + dx));
		drawer.style.setProperty("--offset", offset + "px");
		const firstTravel = members.offsetWidth + 2 * parseFloat(getComputedStyle(drawer).paddingLeft) + 1;
		drawer.style.setProperty("--opening", String(Math.min(1, (drag.travel - offset) / firstTravel)));
	};
	function finish(event, cancel) {
		if (drag?.id !== event.pointerId) return;
		if (suppressClick && !cancel) {
			const dx = event.clientX - drag.startX;
			if (Math.abs(dx) >= 22) setState(drag.state + (dx < 0 ? 1 : -1));
		}
		const captor = drag.captor;
		drag = null;
		drawer.classList.remove("dragging");
		drawer.style.removeProperty("--opening");
		drawer.style.removeProperty("--offset");
		if (captor.hasPointerCapture(event.pointerId)) captor.releasePointerCapture(event.pointerId);
		if (cancel) suppressClick = false;
	}
	drawer.onpointerup = (event) => finish(event, false);
	drawer.onpointercancel = (event) => finish(event, true);
	drawer.onlostpointercapture = (event) => finish(event, true);
	function resize() {
		drawer.classList.toggle("three-states", supportsFull());
		if (adventure && !media.matches && !desktopAdventureOpened) {
			desktopAdventureOpened = true;
			setState(Math.max(1, state));
		} else setState(state);
	}
	function setAdventure(value) {
		if (adventure === value) return;
		adventure = value;
		resize();
	}
	media.addEventListener("change", resize);
	const observer = new ResizeObserver(positionWaitingLetter);
	observer.observe(drawer);
	drawer.classList.toggle("three-states", supportsFull());
	setState(opened ? 1 : 0);
	return {
		setAdventure,
		setPeople,
		setState,
		openPerson,
		setSharedUnread,
		setOpen: (open) => setState(open ? 1 : 0),
		destroy() {
			observer.disconnect();
			media.removeEventListener("change", resize);
		}
	};
}
//#endregion
//#region features/honors/honor-art.css?inline
var honor_art_default = ".arcane-award-mount { position:relative; isolation:isolate; aspect-ratio:1; }\n.arcane-award-mount > img, .arcane-award-mount > span { position:absolute; pointer-events:none; object-fit:contain; }\n.arcane-award-mount > .arcane-award-motif, .arcane-award-mount > .arcane-award-label {\n  inset:10%; width:80%; height:80%; z-index:1;\n}\n.arcane-award-label { display:grid; place-items:center; text-align:center; }\n.arcane-award-crown-background {\n  left:42.9%; top:77.5%; width:15%; height:15%; z-index:2; border-radius:50%;\n  background:radial-gradient(circle at 30% 24%,#ffffff9c 0%,transparent 34%),linear-gradient(145deg,#ffffff45,var(--award-accent) 48%,#000000a6);\n  box-shadow:inset 0 0 3px #000a;\n}\n.arcane-award-mount > .arcane-award-gem { inset:auto; transform:translate(-50%,-50%); z-index:2; }\n.arcane-award-gem[data-gem-position=\"crown\"] { z-index:3; }\n.arcane-award-mount > .arcane-award-frame { inset:0; width:100%; height:100%; z-index:4; }\n.arcane-badge-stars { display:inline-flex; justify-content:center; align-items:center; gap:.12em; }\n.arcane-badge-stars[hidden] { display:none; }\n.arcane-badge-stars[role=\"img\"] > img { display:block; position:static; width:auto; height:1em; max-width:none; object-fit:contain; }\n";
//#endregion
//#region features/party/panel.css?inline
var panel_default = ".viewport {\n  --face: 52px;\n  --rim: 3px;\n  --pad: 6px;\n  --letter: 23px;\n  position: absolute;\n  inset: 0;\n  overflow: hidden auto;\n  scrollbar-width: none;\n  overscroll-behavior: contain;\n  pointer-events: none;\n}\n.viewport *, .viewport *::after { box-sizing: border-box; }\n.drawer {\n  --opening: 1;\n  position: relative;\n  isolation: isolate;\n  width: max-content;\n  margin: 5px 0 5px auto;\n  padding: var(--pad);\n  border: 1px solid #503e30;\n  border-left: var(--rim) ridge #745f47;\n  border-radius: 2px 0 0 2px;\n  background: linear-gradient(90deg,#100d0b80,#15110fd1), var(--panel-background) center / 120px 74px repeat, #201a15;\n  box-shadow: inset 0 0 0 1px #8c75522e, inset 0 0 8px #09070699;\n  transform: translateX(calc((1 - var(--opening)) * (100% - var(--rim))));\n  transition: transform .24s ease-out;\n  touch-action: pan-y pinch-zoom;\n  pointer-events: auto;\n  user-select: none;\n}\n.drawer[data-open=false] { --opening: 0; }\n#members { display: grid; gap: 5px; }\n.member, .portrait { position: relative; width: var(--face); height: var(--face); }\n.viewport button { margin: 0; padding: 0; border: 0; background: none; cursor: pointer; }\n.viewport button:focus-visible { outline: 2px solid #e0c390; outline-offset: 1px; }\n.viewport .face {\n  display: block;\n  width: 100%;\n  height: 100%;\n  padding: 2px;\n  border-radius: 50%;\n  background: linear-gradient(140deg,#a08a68,#776148 27%,#43352b 62%,#816c51 90%);\n  box-shadow: 0 1px 2px #070605b3;\n}\n.face img {\n  display: block;\n  width: 100%;\n  height: 100%;\n  border-radius: inherit;\n  object-fit: cover;\n  background: #241e18;\n}\n/* The centers sit on the circular rim at seven and five o'clock. */\n.lamp, .mail {\n  position: absolute;\n  top: 93.3%;\n  transform: translate(-50%, -50%);\n  display: grid;\n  place-items: center;\n}\n.lamp { left: 25%; width: 20px; height: 18px; }\n.lamp img { display: block; width: 13px; height: 13px; }\n.lamp.unknown img { filter: grayscale(1); }\n.mail {\n  z-index: 2;\n  /* Same envelope throughout: tuck its right edge behind the frame when closed. */\n  left: calc(-1 * (var(--pad) + var(--rim) + 5px) + var(--opening) * (75% + var(--pad) + var(--rim) + 5px));\n  width: var(--letter);\n  height: 24px;\n  transition: left .24s ease-out;\n}\n.mail img { display: block; width: 100%; transform: rotate(-9deg); }\n.count {\n  position: absolute; right: -2px; top: -1px; min-width: 11px; height: 11px;\n  border: 1px solid #786448; border-radius: 7px; background: #32291e; color: #fbefd8;\n  font: 600 8px/9px system-ui,sans-serif;\n}\n.mail[hidden], .count[hidden], .drawer[data-open=false] .count { display: none; }\n#grip {\n  position: absolute; z-index: 1; inset: -1px auto -1px calc(-18px - var(--rim));\n  width: calc(18px + var(--rim) + 2px); cursor: ew-resize; touch-action: pan-y;\n}\n.drawer.dragging, .drawer.dragging .mail { transition: none; }\n@media (max-width:900px), (pointer:coarse) and (max-height:540px) and (max-width:1000px) {\n  .viewport { --face: 44px; --pad: 5px; --letter: 21px; }\n  .lamp img { width: 11px; height: 11px; }\n}\n.drawer[data-open=false] .member:has(.mail:not([hidden])) ~ .member .mail { display:none; }\n@media (prefers-reduced-motion:reduce) {\n  .drawer, .mail { transition: none; }\n}\n\n.drawer { transform: translateX(var(--offset,calc((1 - var(--opening)) * (100% - var(--rim))))); }\n.party-details { display:none; }\n.three-states {\n  --column: calc(var(--rim) + 2 * var(--pad) + var(--face) + 1px);\n  --shown: var(--rim);\n  width:min(calc(100% - 10px - env(safe-area-inset-left)),680px);\n  max-height:calc(100% - 10px);\n  display: grid;\n  grid-template-columns: var(--face) minmax(0,1fr);\n  column-gap: calc(var(--pad) * 2);\n  transform: translateX(var(--offset,calc(100% - var(--shown))));\n}\n.three-states[data-state=\"1\"] { --shown:var(--column); }\n.three-states[data-state=\"2\"] {\n  --shown:100%; height:calc(100% - 10px);\n  padding-bottom:max(var(--pad),env(safe-area-inset-bottom));\n}\n.three-states #members { align-content:start; min-height:0; }\n.three-states[data-state=\"2\"] #members {\n  overflow:hidden auto; overscroll-behavior:contain; scrollbar-width:none;\n  margin:0 -4px; padding:0 4px 5px;\n}\n.three-states .party-details {\n  display:flex; flex-direction:column; min-width:0; min-height:0;\n  overflow:hidden; color:#ede1ce; user-select:text;\n}\n.three-states:not([data-state=\"2\"]) .party-details { height:0; visibility:hidden; }\n.three-states[data-state=\"2\"] .face[aria-pressed=\"true\"] { box-shadow:0 0 0 2px #aa9167; }\n.three-states[data-state=\"2\"] .party-details { padding-right:env(safe-area-inset-right); }\n.viewport:has(.three-states) { overflow:clip; }\n.three-states[data-state=\"0\"] #members { position:relative; z-index:2; pointer-events:none; transform:translateY(var(--peek-shift,0px)); }\n.three-states[data-state=\"0\"] .mail { pointer-events:auto; }\n.three-states[data-state=\"1\"] #members { overflow:hidden auto; scrollbar-width:none; overscroll-behavior:contain; }\n/* The keyboard focus indicator belongs to the bronze rim, never the wider touch target. */\n.viewport #grip:focus-visible { outline:none; }\n.drawer:has(#grip:focus-visible) { border-left-color:#b39b78; }\n.viewport .party-shared-unread {\n  position:absolute; z-index:3; top:2px; left:3px; height:19px; min-width:30px;\n  display:flex; align-items:center; justify-content:center; gap:3px;\n  padding:1px 5px; border:1px solid #806744; border-radius:3px;\n  background:#292019; color:#efddbc; font:12px/1 system-ui,sans-serif;\n}\n.viewport .party-shared-unread[hidden]{display:none}\n.drawer.three-states #members{padding-top:18px}\n.drawer[data-state=\"0\"] .party-shared-unread{left:auto;right:calc(100% - 1px)}\n";
//#endregion
//#region features/party/inbox.js
var date = new Intl.DateTimeFormat("sv-SE", {
	day: "numeric",
	month: "long",
	year: "numeric",
	timeZone: "UTC"
});
var time = new Intl.DateTimeFormat("sv-SE", {
	hour: "2-digit",
	minute: "2-digit"
});
function periodTitle(row) {
	if (row.period === "before") return "Före första spelmötet";
	if (row.period === "after") return row.has_next ? "Mellan spelmöte " + row.meeting_number + " och " + (Number(row.meeting_number) + 1) : "Efter spelmöte " + row.meeting_number;
	if (row.period !== "meeting") return "Tidigare kommunikation";
	const title = row.meeting_title && row.meeting_title !== "Spelmöte" ? row.meeting_title : "Spelmöte " + row.meeting_number;
	return row.session_date ? title + " · " + date.format(/* @__PURE__ */ new Date(row.session_date + "T12:00:00Z")) : title;
}
var sectionKey = (row) => [row.period, row.period_session || ""].join("/");
function correspondent(inbox, id) {
	return inbox.identity?.(id) || {
		owner: id,
		name: id === "GROUP" ? "Följet" : id === "SYSTEM" ? "System" : "Tidigare deltagare",
		channel: ["GROUP", "SYSTEM"].includes(id) ? id : void 0
	};
}
function openInbox({ page, inbox, state, onSection, isActive }) {
	let alive = true, loading = false, again = false, hasMore = false, failed = false;
	let count = state.count || 35;
	const more = document.createElement("button");
	more.type = "button";
	more.className = "party-more";
	more.textContent = "Visa äldre avsnitt";
	more.onclick = () => {
		if (!loading) {
			if (!failed) count += 35;
			refresh();
		}
	};
	const rowId = (row) => row.room + "/" + sectionKey(row);
	function draw(rows) {
		const top = page.scrollTop, box = page.getBoundingClientRect();
		const first = [...page.querySelectorAll("[data-section]")].find((n) => n.getBoundingClientRect().bottom > box.top);
		const oldAnchor = first && {
			id: first.dataset.section,
			offset: first.getBoundingClientRect().top - box.top
		};
		const fragment = document.createDocumentFragment();
		let period;
		for (const row of rows) {
			const key = sectionKey(row);
			if (period !== key) {
				const heading = document.createElement("h3");
				heading.className = "party-period";
				heading.textContent = periodTitle(row);
				fragment.append(heading);
				period = key;
			}
			const peer = correspondent(inbox, row.kind === "DM" ? row.peer : row.kind);
			const button = document.createElement("button");
			button.className = "party-section";
			button.type = "button";
			button.dataset.section = rowId(row);
			const img = document.createElement("img");
			img.src = peer.portrait || neutralPortrait;
			img.alt = "";
			const name = document.createElement("b");
			name.textContent = peer.name;
			const preview = document.createElement("span");
			preview.className = "party-excerpt";
			preview.textContent = row.preview;
			const when = document.createElement("time");
			when.dateTime = row.last_time;
			when.textContent = time.format(new Date(row.last_time));
			when.title = new Date(row.last_time).toLocaleString("sv-SE");
			const total = document.createElement("small");
			total.textContent = row.letters === 1 ? "1 brev" : row.letters + " brev";
			button.append(img, name, when, preview, total);
			if (row.unread) {
				button.classList.add("unread");
				const badge = document.createElement("span");
				badge.className = "party-badge";
				badge.textContent = row.unread;
				badge.setAttribute("aria-label", row.unread + " olästa");
				button.append(badge);
			}
			button.onclick = () => {
				state.top = page.scrollTop;
				state.count = count;
				onSection(peer, row);
			};
			fragment.append(button);
		}
		if (!rows.length) {
			const empty = document.createElement("p");
			empty.textContent = "Inga brev i kampanjen ännu.";
			fragment.append(empty);
		}
		if (hasMore) fragment.append(more);
		page.replaceChildren(fragment);
		if (state.restore) {
			page.scrollTop = state.top || 0;
			state.restore = false;
		} else if (oldAnchor && top > 0) {
			const anchor = [...page.querySelectorAll("[data-section]")].find((n) => n.dataset.section === oldAnchor.id);
			page.scrollTop = anchor ? page.scrollTop + anchor.getBoundingClientRect().top - box.top - oldAnchor.offset : top;
		}
	}
	async function refresh() {
		if (!alive || !isActive() || document.hidden) return;
		if (loading) {
			again = true;
			return;
		}
		loading = true;
		try {
			const list = [];
			while (list.length < count + 1) {
				const take = Math.min(100, count + 1 - list.length);
				const chunk = await inbox.sections(list.length, take);
				if (!alive || !isActive()) return;
				list.push(...chunk);
				if (chunk.length < take) break;
			}
			failed = false;
			more.textContent = "Visa äldre avsnitt";
			hasMore = list.length > count;
			draw(list.slice(0, count));
		} catch {
			if (alive) {
				failed = true;
				more.textContent = "Hämta inkorgen igen";
				page.replaceChildren(more);
			}
		} finally {
			loading = false;
			if (again && alive) {
				again = false;
				refresh();
			}
		}
	}
	const off = inbox.listen(refresh);
	document.addEventListener("visibilitychange", refresh);
	refresh();
	return {
		refresh,
		close() {
			alive = false;
			off();
			document.removeEventListener("visibilitychange", refresh);
		}
	};
}
//#endregion
//#region features/party/conversation.js
var dates = new Intl.DateTimeFormat("sv-SE", { dateStyle: "long" });
var times = new Intl.DateTimeFormat("sv-SE", {
	hour: "2-digit",
	minute: "2-digit"
});
function node(tag, cls, text) {
	const el = document.createElement(tag);
	el.className = cls;
	if (text != null) el.textContent = text;
	return el;
}
function status(m) {
	if (m.recipients && m.seen === m.recipients) return "Läst";
	if (m.recipients && m.delivered === m.recipients && !m.seen) return "Levererat";
	if (m.recipients > 1 && (m.delivered || m.seen)) return "Levererat " + m.delivered + "/" + m.recipients + " · Läst " + m.seen + "/" + m.recipients;
	return "Skickat och lagrat";
}
function openConversation({ page, notice, feedback, peer, inbox, isActive, section }) {
	let alive = true, busy = false, pending = null, initial = true, older = true, firstUnread, latest = 0, latestOnOpen = 0, timer, readBusy = false;
	const messages = /* @__PURE__ */ new Map(), rows = /* @__PURE__ */ new Map(), confirmed = /* @__PURE__ */ new Set();
	page.replaceChildren();
	const visible = () => alive && isActive() && !document.hidden && page.isConnected && !page.closest("[inert]");
	const bottom = () => page.scrollHeight - page.scrollTop - page.clientHeight < 24;
	const bounds = () => [...messages.keys()].sort((a, b) => a - b);
	const merge = (list) => {
		for (const m of list) messages.set(m.seq, m);
	};
	function makeRow(m) {
		const mine = m.sender_id === inbox.user;
		const el = node("article", "party-letter" + (mine ? " outgoing" : ""));
		const by = inbox.identity?.(m.sender_id);
		if (peer.channel === "GROUP") {
			const header = node("div", "party-author");
			const img = node("img", "");
			img.src = by?.portrait || neutralPortrait;
			img.alt = "";
			header.append(img);
			header.append(node("b", "", by?.name || (mine ? "Du" : "Deltagare")));
			el.append(header);
		}
		if (m.event_type === "honor-granted" && m.destination === "trophy-room" && !m.sender_id) {
			const art = node("div", "party-honor-art");
			art.hidden = true;
			el.append(art);
			window.ArcaneAwardRenderer?.mountGrantedMessage(art, m.event_ref).catch(() => {});
		}
		if (m.title) el.append(node("strong", "party-event-title", (m.icon_key === "award" ? "✦ " : "") + m.title));
		el.append(node("p", "", m.body));
		if (m.destination === "trophy-room") {
			const button = node("button", "party-manage", "Till Troférummet");
			button.type = "button";
			button.onclick = () => {
				window.aleaPartyCharacters?.closeParty();
				window.aleaPartyRail?.fold?.();
				window.openTrophyRoom?.();
			};
			el.append(button);
		}
		const meta = node("div", "party-letter-meta");
		const stamp = node("time", "", times.format(new Date(m.created_at)));
		stamp.dateTime = m.created_at;
		meta.append(stamp);
		if (mine) meta.append(node("span", "receipt", status(m)));
		el.append(meta);
		return el;
	}
	function render({ target, stick = false } = {}) {
		const viewport = page.getBoundingClientRect();
		const prior = [...rows].find(([, el]) => {
			const box = el.getBoundingClientRect();
			return box.bottom > viewport.top && box.top < viewport.bottom;
		});
		const offset = prior?.[1].getBoundingClientRect().top;
		const frag = document.createDocumentFragment();
		let day = "", period;
		for (const id of bounds()) {
			const m = messages.get(id), label = dates.format(new Date(m.created_at));
			const group = sectionKey(m), newPeriod = group !== period;
			if (newPeriod) {
				frag.append(node("div", "party-period", periodTitle(m)));
				period = group;
			}
			const sameDate = newPeriod && m.period === "meeting" && m.session_date && dates.format(/* @__PURE__ */ new Date(m.session_date + "T12:00:00")) === label;
			if (day !== label && !sameDate) frag.append(node("div", "party-date", label));
			day = label;
			if (id === firstUnread) frag.append(node("div", "party-unread", "Första olästa"));
			const el = rows.get(id) || makeRow(m);
			const receipt = el.querySelector(".receipt");
			if (receipt) receipt.textContent = status(m);
			rows.set(id, el);
			frag.append(el);
		}
		if (!rows.size) frag.append(node("p", "party-empty", peer.channel === "SYSTEM" ? "Här visas dina systemmeddelanden." : "Inga brev ännu."));
		page.replaceChildren(frag);
		const dest = rows.get(target);
		if (dest) page.scrollTop += dest.getBoundingClientRect().top - page.getBoundingClientRect().top - (target === firstUnread ? 24 : 0);
		else if (stick) page.scrollTop = page.scrollHeight;
		else if (prior) page.scrollTop += prior[1].getBoundingClientRect().top - offset;
		queueReads();
	}
	async function acknowledge() {
		if (!visible() || readBusy) return;
		const animations = page.closest(".drawer")?.getAnimations() || [];
		await Promise.all(animations.map((a) => a.finished.catch(() => {})));
		if (!visible() || readBusy) return;
		const box = page.getBoundingClientRect(), vv = window.visualViewport;
		const top = Math.max(vv?.offsetTop || 0, box.top), floor = Math.min((vv?.offsetTop || 0) + (vv?.height || innerHeight), box.bottom);
		const ids = [];
		for (const [id, el] of rows) {
			if (!messages.get(id).unread || confirmed.has(id)) continue;
			const b = el.getBoundingClientRect();
			const y1 = Math.max(top, b.top), y2 = Math.min(floor, b.bottom);
			if (!b.width || !b.height || y2 - y1 < Math.min(32, b.height * .75)) continue;
			const x = b.left + b.width / 2, y = (y1 + y2) / 2, root = el.getRootNode();
			if (root.host && document.elementFromPoint(x, y) !== root.host) continue;
			if (el.contains(root.elementFromPoint(x, y))) ids.push(id);
			if (ids.length >= 100) break;
		}
		if (!ids.length) return;
		readBusy = true;
		try {
			await inbox.mark(peer, ids);
			for (const id of ids) confirmed.add(id);
		} catch {
			if (alive) feedback.textContent = "Läskvittot väntar på anslutning.";
		} finally {
			readBusy = false;
		}
	}
	function queueReads() {
		clearTimeout(timer);
		if (visible()) timer = setTimeout(acknowledge, 120);
	}
	async function load(action = "refresh") {
		if (!visible()) return;
		if (busy) {
			if (action === "jump" || !pending) pending = action;
			return;
		}
		busy = true;
		try {
			await inbox.ready();
			if (!visible()) return;
			const info = inbox.info(peer);
			const ids = bounds(), last = ids.at(-1), wasBottom = bottom();
			const newest = info?.latest || 0;
			if (initial || action === "jump") {
				if (initial) latestOnOpen = newest;
				const anchor = initial ? section?.first_unread || section?.first_seq || info?.first_unread : null;
				const [prefix, batch] = await Promise.all([anchor ? inbox.history(peer, { before: anchor }) : [], inbox.history(peer, anchor ? { from: anchor } : {})]);
				if (!visible()) return;
				messages.clear();
				rows.clear();
				merge(prefix);
				merge(batch);
				firstUnread = initial ? section ? section.first_unread : info?.first_unread : firstUnread;
				initial = false;
				older = (anchor ? prefix : batch).length >= 35;
				render({
					target: anchor,
					stick: !anchor
				});
			} else if (action === "older" && older && ids.length) {
				const batch = await inbox.history(peer, { before: ids[0] });
				if (!visible()) return;
				older = batch.length >= 35;
				merge(batch);
				render();
			} else if (newest && (!last || newest > last && wasBottom)) {
				const batch = await inbox.history(peer, last ? { after: last } : {});
				if (!visible()) return;
				merge(batch);
				render({ stick: wasBottom && last === latest });
			} else if (last && action === "refresh") {
				const box = page.getBoundingClientRect();
				const displayed = ids.filter((id) => {
					const r = rows.get(id).getBoundingClientRect();
					return r.bottom >= box.top && r.top <= box.bottom;
				});
				if (displayed.length) {
					const batch = await inbox.history(peer, {
						from: displayed[0],
						until: displayed.at(-1),
						limit: Math.min(200, ids.length)
					});
					if (!visible()) return;
					const relabel = batch.some((m) => periodTitle(m) !== periodTitle(messages.get(m.seq) || {}));
					merge(batch);
					if (relabel) render();
					for (const m of batch) {
						const receipt = rows.get(m.seq)?.querySelector(".receipt");
						if (receipt) receipt.textContent = status(m);
					}
				}
			}
			latest = newest;
			notice.hidden = !(latest > (bounds().at(-1) || 0));
			notice.textContent = section && latest <= latestOnOpen ? "Till senaste brevet ↓" : "Nya meddelanden ↓";
			queueReads();
		} catch {
			if (alive) feedback.textContent = "Breven kunde inte hämtas. Försök igen.";
		} finally {
			busy = false;
			if (pending && alive) {
				const action = pending;
				pending = null;
				load(action);
			}
		}
	}
	function scroll() {
		queueReads();
		if (!busy && page.scrollTop < 20 && page.scrollHeight > page.clientHeight + 1 && older) load("older");
		else if (!busy && bottom() && latest > (bounds().at(-1) || 0)) load("newer");
	}
	const refresh = () => load();
	notice.onclick = () => load("jump");
	page.addEventListener("scroll", scroll, { passive: true });
	document.addEventListener("visibilitychange", refresh);
	const resize = new ResizeObserver(queueReads);
	resize.observe(page);
	const off = inbox.listen(refresh);
	refresh();
	return {
		refresh,
		showLatest: () => load("jump"),
		close() {
			alive = false;
			off();
			resize.disconnect();
			clearTimeout(timer);
			notice.hidden = true;
			notice.onclick = null;
			page.removeEventListener("scroll", scroll);
			document.removeEventListener("visibilitychange", refresh);
		}
	};
}
//#endregion
//#region features/party/person-details.js
var modes = {
	inbox: "Inkorg",
	private: "Privat",
	GROUP: "Följet",
	SYSTEM: "System"
};
function createPersonDetails(container, { sheet, inbox, onManage, onTab, onPeer } = {}) {
	container.innerHTML = `<div class="party-person"></div><nav class="party-tabs" aria-label="Personsidor" role="tablist"></nav>
    <nav class="party-channels" aria-label="Meddelandevyer" hidden></nav>
    <button class="party-back" type="button" hidden>‹ Till inkorgen</button>
    <div class="party-page" role="tabpanel" tabindex="0"></div>
    <button type="button" class="party-new" hidden>Nya meddelanden ↓</button>
    <form class="party-compose" hidden><input aria-label="Meddelande" placeholder="Skriv ett brev …" maxlength="2000" required><button type="submit">Skicka</button></form>
    <div class="party-feedback" role="status"></div>`;
	const title = container.querySelector(".party-person"), tabs = container.querySelector(".party-tabs");
	const page = container.querySelector(".party-page"), form = container.querySelector("form");
	const field = form.querySelector("input"), feedback = container.querySelector(".party-feedback");
	const notice = container.querySelector(".party-new"), channels = container.querySelector(".party-channels"), back = container.querySelector(".party-back");
	const drafts = /* @__PURE__ */ new Map(), retries = /* @__PURE__ */ new Map(), sending = /* @__PURE__ */ new Set(), listState = {};
	let person, active = 0, mode = "inbox", visible = false, view, section;
	const model = () => sheet?.();
	function available() {
		const pages = person?.character ? [...model()?.labels || []] : [];
		if (person) pages.push("Meddelanden");
		return pages;
	}
	const showingMail = () => available()[active] === "Meddelanden";
	const target = () => mode === "private" ? person : correspondent(inbox, mode);
	const writable = () => showingMail() && (mode === "GROUP" || mode === "private" && !person.self);
	function counters() {
		if (!inbox || !person || !showingMail()) return;
		for (const b of channels.children) {
			const key = b.dataset.mode;
			const unread = key === "inbox" ? inbox.totalUnread() : inbox.info(key === "private" ? person : { owner: key })?.unread;
			const badge = b.querySelector("small");
			badge.hidden = !unread;
			badge.textContent = unread || "";
			b.setAttribute("aria-label", modes[key] + (unread ? " · " + unread + " olästa" : ""));
			b.setAttribute("aria-pressed", String(key === mode));
			b.disabled = key === "private" && person.self === true;
		}
	}
	for (const [key, label] of Object.entries(modes)) {
		const b = document.createElement("button");
		b.type = "button";
		b.dataset.mode = key;
		b.textContent = label;
		const badge = document.createElement("small");
		badge.className = "party-badge";
		b.append(badge);
		b.onclick = () => {
			if (key !== mode) {
				section = null;
				mode = key;
				render();
			}
		};
		channels.append(b);
	}
	function openSection(peer, row) {
		const intent = {
			mode: row.kind === "DM" ? "private" : row.kind,
			section: row
		};
		if (row.kind === "DM" && onPeer) {
			onPeer(peer, intent);
			return;
		}
		select(row.kind === "DM" ? peer : person, intent);
	}
	back.onclick = () => {
		section = null;
		mode = "inbox";
		listState.restore = true;
		render();
	};
	function activate() {
		if (view || !visible || !inbox || !showingMail()) return;
		const isActive = () => visible && showingMail();
		view = mode === "inbox" ? openInbox({
			page,
			inbox,
			state: listState,
			onSection: openSection,
			isActive
		}) : openConversation({
			page,
			notice,
			feedback,
			inbox,
			peer: target(),
			section,
			isActive
		});
	}
	function render() {
		view?.close();
		view = null;
		page.replaceChildren();
		page.scrollTop = 0;
		feedback.textContent = "";
		const pages = available();
		title.textContent = person?.name || "";
		tabs.replaceChildren(...pages.map((name, i) => {
			const tab = document.createElement("button");
			tab.type = "button";
			tab.textContent = name;
			tab.setAttribute("role", "tab");
			tab.setAttribute("aria-selected", String(i === active));
			tab.onclick = () => setPage(i);
			return tab;
		}));
		channels.hidden = !showingMail() || !inbox;
		back.hidden = !showingMail() || !section;
		form.hidden = !writable() || !inbox;
		if (showingMail()) if (inbox) {
			counters();
			if (writable()) {
				const key = target().owner;
				field.value = drafts.get(key) || "";
				form.querySelector("button").disabled = sending.has(key);
			}
			page.textContent = "Hämtar brev …";
			activate();
		} else page.textContent = "Inkorgen är ännu inte ansluten.";
		else if (person?.character && pages.length) {
			const c = person.character;
			page.innerHTML = model().renderPage(c, active);
			if (model().mayAct(c) && onManage) {
				const button = document.createElement("button");
				button.type = "button";
				button.className = "party-manage";
				button.textContent = active === 3 ? "Hantera utrustning" : "Öppna rollpersonsblad";
				button.onclick = () => {
					if (model().mayAct(c)) onManage(c, active);
				};
				page.append(button);
			}
		}
		onTab?.(active, pages);
	}
	function setPage(n) {
		const pages = available();
		if (!pages.length) return;
		const next = (n + pages.length) % pages.length;
		if (next !== active) {
			active = next;
			mode = "inbox";
			section = null;
			render();
		}
	}
	function select(next, intent = false) {
		const label = available()[active], previous = person;
		person = next;
		const pages = available(), preserved = pages.indexOf(label);
		if (intent?.refreshPerson && previous?.owner === next.owner) {
			active = Math.max(0, preserved);
			if (label === "Meddelanden" && showingMail()) {
				title.textContent = person.name;
				counters();
			} else render();
			return;
		}
		const index = intent ? pages.indexOf("Meddelanden") : Math.max(0, preserved);
		const nextMode = typeof intent === "object" ? intent.mode : person.self ? "inbox" : "private";
		if (!intent && previous === person && index === active && !showingMail()) return;
		active = index;
		mode = nextMode;
		section = intent?.section || null;
		render();
	}
	page.onclick = (e) => {
		const button = e.target.closest("[data-roll]");
		if (button && person?.character && model()?.mayAct(person.character)) model().roll(person.character, button.dataset.roll, Number(button.dataset.index));
	};
	field.oninput = () => {
		if (writable()) drafts.set(target().owner, field.value);
	};
	form.onsubmit = async (e) => {
		e.preventDefault();
		if (!inbox || !writable()) return;
		const peer = target(), key = peer.owner, text = field.value.trim();
		if (!text || sending.has(key)) return;
		const retry = retries.get(key), id = retry?.text === text ? retry.id : crypto.randomUUID();
		retries.set(key, {
			text,
			id
		});
		sending.add(key);
		form.querySelector("button").disabled = true;
		feedback.textContent = "Skickas …";
		const current = () => writable() && target().owner === key;
		try {
			await inbox.send(peer, text, id);
			retries.delete(key);
			if (drafts.get(key)?.trim() === text) drafts.delete(key);
			if (current()) {
				feedback.textContent = "";
				if (field.value.trim() === text) field.value = "";
				await view?.showLatest?.();
			}
		} catch {
			if (current()) feedback.textContent = "Kunde inte skickas. Tryck på Skicka för att försöka igen.";
		} finally {
			sending.delete(key);
			if (current()) form.querySelector("button").disabled = false;
		}
	};
	const off = inbox?.listen(counters);
	return {
		select,
		setPage,
		refreshMail: () => view?.refresh(),
		step: (direction) => setPage(active + direction),
		setVisible(value) {
			if (visible !== value) {
				visible = value;
				if (value) if (view) view.refresh();
				else activate();
			}
		},
		dispose() {
			visible = false;
			view?.close();
			off?.();
			drafts.clear();
			retries.clear();
		}
	};
}
//#endregion
//#region features/party/details.css?inline
var details_default = ".party-person { flex:none; color:#e6d4b4; padding:8px 4px; font:600 1.05rem Georgia,serif; }\n.party-tabs { flex:none; display:flex; flex-wrap:wrap; gap:2px 6px; padding:2px 3px 7px; border-bottom:1px solid #66513a; }\n.party-tabs button,.party-compose button,.party-manage { color:#d4c6ae; background:transparent; font:inherit; border:0; cursor:pointer; }\n.party-tabs button { font:500 .8rem/1.4 system-ui,sans-serif; padding:6px 4px; }\n.party-tabs [aria-selected=true] { color:#fff0cd; box-shadow:inset 0 -2px #a38760; }\n.party-page { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; touch-action:pan-y; padding:12px 5px; font:14px/1.45 system-ui,sans-serif; overflow-wrap:anywhere; }\n.party-details .arcane-drawer-roll { border:1px solid #80664a; background:#30261c; }\n.party-compose { display:flex; flex:none; gap:5px; padding:5px 2px; align-items:center; }\n.party-compose[hidden],.party-feedback:empty { display:none; }\n.party-compose input { min-width:0; width:0; flex:1; min-height:36px; font:16px system-ui,sans-serif; border:1px solid #69553e; border-radius:4px; background:#17130f; color:#f0e2c9; padding:4px 8px; }\n.party-compose button,.party-page .party-manage { padding:7px 8px; border:1px solid #786044; border-radius:4px; color:#efddbc; }\n.party-letter { margin-bottom:8px; padding:6px 9px; background:#332c24; border-left:2px solid #8e7554; border-radius:3px; }\n.party-letter.outgoing { margin-left:12px; background:#26221d; }\n.party-letter p { white-space:pre-wrap; margin:1px 0; }\n.party-letter b,.party-feedback { font:12px/1.4 system-ui,sans-serif; color:#d4c4ab; }\n.party-date,.party-unread { text-align:center; margin:9px auto; color:#c2b195; font-size:.76rem; }\n.party-unread { color:#e8cca0; border-bottom:1px solid #796043; }\n.party-letter { width:fit-content; max-width:90%; min-width:5em; margin-right:auto; }\n.party-letter.outgoing { margin-left:auto; margin-right:0; border:0; border-right:2px solid #846d51; background:#30302a; }\n.party-letter-meta,.party-author { display:flex; gap:7px; align-items:center; }\n.party-letter-meta { margin-top:4px; color:#c6b9a5; font-size:.7rem; }\n.party-author img { width:21px; height:21px; border-radius:50%; object-fit:cover; }\n.party-author,.party-event-title { color:#e6cca3; }\n.party-new:not([hidden]) { align-self:center; padding:4px 10px; background:#35291d; color:#f5dfc0; border:1px solid #745e44; border-radius:4px; }\n.party-new[hidden] { display:none; }\n.party-channels{display:flex;flex:none;gap:2px;flex-wrap:wrap;padding:5px 0}\n.party-channels[hidden],.party-back[hidden],.party-badge[hidden]{display:none}\n.party-channels button,.party-back,.party-more{border:0;background:none;color:#d3c3a9;cursor:pointer;font:13px/1.5 system-ui,sans-serif;padding:4px}\n.party-channels button[aria-pressed=true]{background:#34291e;color:#f8dfb5;border-radius:3px;box-shadow:inset 0 -1px #a38760}\n.party-channels button:disabled{opacity:.5}\n.party-back,.party-more{align-self:flex-start;text-decoration:underline;text-underline-offset:3px}\n.party-period{margin:12px 0 5px;color:#e6cda6;font:600 14px/1.4 Georgia,serif}\nbutton.party-section{display:grid;width:100%;grid-template-columns:28px minmax(0,1fr) auto;gap:2px 7px;align-items:center;text-align:left;padding:7px 3px;border:0;border-bottom:1px solid #493b2c;background:transparent;color:#dcceb6;cursor:pointer;font:13px/1.35 system-ui,sans-serif}\n.party-section img{grid-row:span 2;width:27px;height:27px;object-fit:cover;border-radius:50%}\n.party-section b,.party-section .party-excerpt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.party-section time,.party-section small{color:#b8a78f;font-size:11px}\n.party-section .party-excerpt{color:#c9baa2}\n.party-section.unread{background:#31271c;border-left:2px solid #a68959}\n.party-badge{font:600 10px/1.2 system-ui,sans-serif;color:#f5ddb3;margin-left:3px}\n.party-section .party-badge{grid-column:3;grid-row:2;justify-self:end}\n.party-section.unread small{grid-column:2;grid-row:3}\n\n.party-honor-art { width:min(6rem,100%); margin:0 auto .5rem; }\n";
//#endregion
//#region features/character/arcane-character-drawer.css?inline
var arcane_character_drawer_default = ".party-person { flex:none; color:#e6d4b4; padding:8px 4px; font:600 1.05rem Georgia,serif; }\n.party-tabs { flex:none; display:flex; flex-wrap:wrap; gap:2px 6px; padding:2px 3px 7px; border-bottom:1px solid #66513a; }\n.party-tabs button,.party-compose button,.party-manage { color:#d4c6ae; background:transparent; font:inherit; border:0; cursor:pointer; }\n.party-tabs button { font:500 .8rem/1.4 system-ui,sans-serif; padding:6px 4px; }\n.party-tabs [aria-selected=true] { color:#fff0cd; box-shadow:inset 0 -2px #a38760; }\n.party-page { flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; touch-action:pan-y; padding:12px 5px; font:14px/1.45 system-ui,sans-serif; overflow-wrap:anywhere; }\n.party-details .arcane-drawer-roll { border:1px solid #80664a; background:#30261c; }\n.party-compose { display:flex; flex:none; gap:5px; padding:5px 2px; align-items:center; }\n.party-compose[hidden],.party-feedback:empty { display:none; }\n.party-compose input { min-width:0; width:0; flex:1; min-height:36px; font:16px system-ui,sans-serif; border:1px solid #69553e; border-radius:4px; background:#17130f; color:#f0e2c9; padding:4px 8px; }\n.party-compose button,.party-page .party-manage { padding:7px 8px; border:1px solid #786044; border-radius:4px; color:#efddbc; }\n.party-letter { margin-bottom:8px; padding:6px 9px; background:#332c24; border-left:2px solid #8e7554; border-radius:3px; }\n.party-letter.outgoing { margin-left:12px; background:#26221d; }\n.party-letter p { white-space:pre-wrap; margin:1px 0; }\n.party-letter b,.party-feedback { font:12px/1.4 system-ui,sans-serif; color:#d4c4ab; }\n.party-date,.party-unread { text-align:center; margin:9px auto; color:#c2b195; font-size:.76rem; }\n.party-unread { color:#e8cca0; border-bottom:1px solid #796043; }\n.party-letter { width:fit-content; max-width:90%; min-width:5em; margin-right:auto; }\n.party-letter.outgoing { margin-left:auto; margin-right:0; border:0; border-right:2px solid #846d51; background:#30302a; }\n.party-letter-meta,.party-author { display:flex; gap:7px; align-items:center; }\n.party-letter-meta { margin-top:4px; color:#c6b9a5; font-size:.7rem; }\n.party-author img { width:21px; height:21px; border-radius:50%; object-fit:cover; }\n.party-author,.party-event-title { color:#e6cca3; }\n.party-new:not([hidden]) { align-self:center; padding:4px 10px; background:#35291d; color:#f5dfc0; border:1px solid #745e44; border-radius:4px; }\n.party-new[hidden] { display:none; }\n.party-channels{display:flex;flex:none;gap:2px;flex-wrap:wrap;padding:5px 0}\n.party-channels[hidden],.party-back[hidden],.party-badge[hidden]{display:none}\n.party-channels button,.party-back,.party-more{border:0;background:none;color:#d3c3a9;cursor:pointer;font:13px/1.5 system-ui,sans-serif;padding:4px}\n.party-channels button[aria-pressed=true]{background:#34291e;color:#f8dfb5;border-radius:3px;box-shadow:inset 0 -1px #a38760}\n.party-channels button:disabled{opacity:.5}\n.party-back,.party-more{align-self:flex-start;text-decoration:underline;text-underline-offset:3px}\n.party-period{margin:12px 0 5px;color:#e6cda6;font:600 14px/1.4 Georgia,serif}\nbutton.party-section{display:grid;width:100%;grid-template-columns:28px minmax(0,1fr) auto;gap:2px 7px;align-items:center;text-align:left;padding:7px 3px;border:0;border-bottom:1px solid #493b2c;background:transparent;color:#dcceb6;cursor:pointer;font:13px/1.35 system-ui,sans-serif}\n.party-section img{grid-row:span 2;width:27px;height:27px;object-fit:cover;border-radius:50%}\n.party-section b,.party-section .party-excerpt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.party-section time,.party-section small{color:#b8a78f;font-size:11px}\n.party-section .party-excerpt{color:#c9baa2}\n.party-section.unread{background:#31271c;border-left:2px solid #a68959}\n.party-badge{font:600 10px/1.2 system-ui,sans-serif;color:#f5ddb3;margin-left:3px}\n.party-section .party-badge{grid-column:3;grid-row:2;justify-self:end}\n.party-section.unread small{grid-column:2;grid-row:3}\n\n.party-honor-art { width:min(6rem,100%); margin:0 auto .5rem; }\n:root{--arcane-drawer-z:120}\n.arcane-character-rail{position:fixed;z-index:var(--arcane-drawer-z);right:8px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:8px;max-height:min(76vh,720px);overflow:auto;padding:8px 6px;border:1px solid rgba(191,151,88,.36);border-radius:22px;background:rgba(18,18,21,.76);backdrop-filter:blur(12px);box-shadow:0 8px 28px #0008;scrollbar-width:thin}\nbody:has(> #partyRail) .arcane-character-rail,.arcane-character-rail[hidden],.arcane-character-drawer[hidden]{display:none}\n.arcane-character-portrait{width:48px;height:48px;flex:0 0 48px;padding:2px;border:1px solid rgba(228,220,199,.28);border-radius:50%;overflow:hidden;background:#171717;color:#e8dfcc;cursor:pointer;transition:border-color .18s,transform .18s,box-shadow .18s}\n.arcane-character-portrait:hover{transform:scale(1.06);border-color:#c99c5b}\n.arcane-character-portrait[aria-pressed=true]{border:2px solid #b88743;box-shadow:0 0 0 2px rgba(184,135,67,.2),0 0 14px #b8874355}\n.arcane-character-portrait img{width:100%;height:100%;object-fit:cover;border-radius:50%}\n.arcane-character-portrait-fallback{width:100%;height:100%;display:grid;place-items:center;font-size:22px}\n.arcane-character-drawer{position:fixed;z-index:calc(var(--arcane-drawer-z) + 1);right:0;top:0;height:100dvh;width:min(430px,calc(100vw - 76px));display:flex;flex-direction:column;color:#eee8db;background:linear-gradient(145deg,#211e1a,#121214 55%);border-left:1px solid #9d7849;box-shadow:-18px 0 46px #0009;transform:translateX(102%);transition:transform .25s cubic-bezier(.2,.7,.25,1);visibility:visible;pointer-events:none}\n.arcane-character-drawer.is-open{transform:translateX(0);pointer-events:auto}\n.arcane-character-drawer-head{display:grid;grid-template-columns:54px 1fr 38px;gap:12px;align-items:center;padding:18px 18px 14px;border-bottom:1px solid rgba(184,135,67,.3)}\n.arcane-character-drawer-head img,.arcane-drawer-head-fallback{width:54px;height:54px;border-radius:50%;object-fit:cover;border:1px solid #a98049;background:#171717}\n.arcane-drawer-head-fallback{display:grid;place-items:center;font-size:25px}\n.arcane-character-drawer-head h2{font:600 20px/1.2 Georgia,serif;margin:0;color:#eee5d4}\n.arcane-character-drawer-head p{margin:5px 0 0;color:#bcad92;font-size:12px}\n.arcane-character-drawer-close,.arcane-drawer-arrow{width:36px;height:36px;border:1px solid #66553d;border-radius:50%;background:#25211c;color:#eadcc4;font-size:23px;cursor:pointer}\n.arcane-drawer-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:10px 12px;border-bottom:1px solid #ffffff12}\n.arcane-drawer-tab{min-height:38px;border:1px solid transparent;border-radius:8px;background:transparent;color:#b9ad9b;font-size:12px;cursor:pointer}\n.arcane-drawer-tab[aria-selected=true]{border-color:#997345;background:linear-gradient(#47372188,#251e17);color:#f4e9d4}\n.arcane-drawer-content{flex:1;min-height:0;overflow:auto;padding:16px 18px 26px;overscroll-behavior:contain}\n.arcane-drawer-page{display:none}.arcane-drawer-page.is-active{display:block;animation:arcane-drawer-fade .16s ease-out}\n@keyframes arcane-drawer-fade{from{opacity:.65;transform:translateX(7px)}to{opacity:1;transform:translateX(0)}}\n.arcane-drawer-section{margin:0 0 18px}.arcane-drawer-section h3{margin:0 0 9px;padding-bottom:6px;border-bottom:1px solid #a6814d44;color:#c5a879;font:600 13px/1.3 Georgia,serif;letter-spacing:.04em}\n.arcane-drawer-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}\n.arcane-drawer-stat,.arcane-drawer-row{min-width:0;padding:9px 10px;border:1px solid #ffffff12;border-radius:8px;background:#ffffff06}\n.arcane-drawer-stat span,.arcane-drawer-row small{display:block;color:#ad9d86;font-size:11px}\n.arcane-drawer-stat b,.arcane-drawer-row strong{display:block;margin-top:3px;color:#eee7db;font-weight:600;overflow-wrap:anywhere}\n.arcane-drawer-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;margin:6px 0}\n.arcane-drawer-row .meta{margin-top:3px;color:#b8aa94;font-size:11px;line-height:1.4}\n.arcane-drawer-roll{flex:0 0 auto;width:34px;height:34px;border:1px solid #927044;border-radius:9px;background:#292116;color:#eed6a9;font-size:17px;cursor:pointer}\n.arcane-drawer-roll:disabled{opacity:.36;cursor:not-allowed}\n.arcane-drawer-empty{padding:12px;color:#a99c88;font-size:13px;text-align:center}\n.arcane-drawer-page-nav{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 16px;border-top:1px solid #ffffff12}\n.arcane-drawer-page-count{color:#a99c88;font-size:12px}\n.arcane-drawer-overlay{position:fixed;z-index:calc(var(--arcane-drawer-z) - 1);inset:0;background:transparent;pointer-events:none}\n@media(max-width:900px){.arcane-character-rail,.arcane-character-drawer,.arcane-drawer-overlay{display:none!important}}\n@media(prefers-reduced-motion:reduce){.arcane-character-drawer,.arcane-drawer-page{transition:none;animation:none}}\n\n.party-person-open > .arcane-drawer-tabs,.party-person-open > .arcane-drawer-content,.desktop-party-details .party-person { display:none; }\n.desktop-party-details { display:flex; flex-direction:column; min-height:0; flex:1; padding:0 12px; }\n@media (min-width:901px) {\n  /* Keep the same portrait column reachable while switching conversations. */\n  body:has(> #partyRail) .arcane-character-drawer.party-person-open { right:68px; }\n}\n";
//#endregion
//#region features/party/login-panel.css?inline
var login_panel_default = ":host {\n  position: fixed;\n  z-index: 119;\n  inset: clamp(58px, 10dvh, 100px) 0 0 auto;\n  width: min(100vw, 100px);\n  pointer-events: none;\n}\n\n@media (max-width: 700px), (pointer: coarse) and (max-height: 540px) and (max-width: 1000px) {\n  :host { top: var(--alea-header-bottom, 72px); }\n}\n\n@media (max-width:900px), (pointer:coarse) and (max-height:540px) and (max-width:1000px) {\n  :host { width:100%; top:var(--alea-header-bottom,72px); }\n  :host(.party-full) {\n    z-index:6700; /* Keep the composer above the fixed audio controls. */\n    --party-top:max(env(safe-area-inset-top),var(--party-vtop,0px),min(var(--alea-header-bottom,72px),calc(var(--party-vbottom,100dvh) - 240px)));\n    top:var(--party-top); bottom:auto;\n    height:calc(var(--party-vbottom,100dvh) - var(--party-top));\n  }\n}\n\n@media (min-width:901px) and (pointer:fine), (min-width:901px) and (min-height:541px), (min-width:1001px) {\n  :host(.party-adventure) {\n    width:min(100%,700px);\n    top:var(--alea-header-bottom,72px);\n  }\n  :host(.party-adventure.party-full) { z-index:6700; }\n}\n";
//#endregion
//#region features/party/sl.webp
var sl_default = "" + new URL("sl-CwIVyRDv.webp", import.meta.url).href;
//#endregion
//#region features/party/presence.js
function connectPartyPresence(campaign, self, ids, changed, mailboxChanged) {
	const socket = new RealtimeClient(SUPABASE_URL.replace(/^https:/, "wss:") + "/realtime/v1", {
		params: { apikey: SUPABASE_KEY },
		accessToken: async () => supabaseSession?.access_token || null
	});
	const pages = /* @__PURE__ */ new Map();
	let active = true;
	let ownChannel;
	let page = "";
	function track() {
		if (ownChannel && page) ownChannel.track({ page });
	}
	socket.setAuth().then(() => {
		if (!active) return;
		for (const id of ids) {
			const channel = socket.channel("party:" + campaign + ":" + id, { config: { private: true } });
			channel.on("presence", { event: "sync" }, () => {
				if (!active) return;
				pages.set(id, Object.values(channel.presenceState()).flat().map((entry) => entry.page));
				changed();
			}).subscribe((status) => {
				if (!active) return;
				if (status === "SUBSCRIBED") {
					if (id === self) {
						ownChannel = channel;
						track();
					}
				} else {
					if (id === self) ownChannel = null;
					pages.delete(id);
					changed();
				}
			});
		}
		if (mailboxChanged) socket.channel("mailbox:" + campaign + ":" + self).on("postgres_changes", {
			event: "*",
			schema: "public",
			table: "messenger_signals",
			filter: "user_id=eq." + self
		}, (event) => {
			if (active && event.new?.campaign_id === campaign) mailboxChanged();
		}).subscribe((status) => {
			if (active && status === "SUBSCRIBED") mailboxChanged();
		});
	});
	return {
		pages,
		move(next) {
			if (next && page !== next) {
				page = next;
				track();
			}
		},
		refreshToken() {
			socket.setAuth().catch(() => {});
		},
		close() {
			active = false;
			socket.removeAllChannels().finally(() => socket.disconnect());
		}
	};
}
//#endregion
//#region features/party/login-panel.js
function start() {
	const login = document.getElementById("loginScreen");
	const main = document.querySelector("main");
	let host, panel, detailView, syncViewport, scope, live, loadedAt = 0, loading = false, roster = [], people = [], rows = [];
	let inbox;
	const channelPeers = Object.fromEntries(["GROUP", "SYSTEM"].map((id) => [id, {
		owner: id,
		channel: id,
		name: id === "GROUP" ? "Följet" : "System",
		portrait: verifiedHonorImageUrl(components_default.find((c) => c.key === "ARCANE_MESSENGER_" + id + "_PORTRAIT"))
	}]));
	let lastToken, lastPage = "", retryAfter = 0, suspended = false;
	function mount() {
		host = document.createElement("aside");
		host.id = "partyRail";
		host.setAttribute("aria-label", "Spelarlista");
		const shadow = host.attachShadow({ mode: "open" });
		const sheet = document.createElement("style");
		sheet.textContent = honor_art_default + "\n" + arcane_character_drawer_default + "\n" + panel_default + "\n" + details_default + "\n" + login_panel_default;
		const mountPoint = document.createElement("div");
		shadow.append(sheet, mountPoint);
		function details(container, onTab) {
			return createPersonDetails(container, {
				sheet: () => window.aleaPartyCharacters,
				onTab,
				inbox,
				onPeer: (p, intent) => panel.openPerson(p, intent),
				onManage(c, page) {
					window.aleaPartyCharacters.closeParty();
					panel.setState(1);
					window.aleaPartyCharacters.manage(c, page);
				}
			});
		}
		function desktop(person, trigger, messages) {
			window.aleaPartyCharacters?.showParty(person, trigger, messages, details);
		}
		panel = createPartyPanel(mountPoint, loadArt(components_default.map((record) => ({
			...record,
			url: verifiedHonorImageUrl(record)
		})), host), {
			onPortrait: (person, trigger) => desktop(person, trigger, false),
			onRead: (person, trigger, intent = true) => desktop(person, trigger, intent),
			onDetails(container, person, messages) {
				detailView ??= details(container);
				detailView.select(person, messages);
			},
			onVisibility(full) {
				host.classList.toggle("party-full", full);
				syncViewport?.();
				detailView?.setVisible(full);
			}
		});
		syncViewport = () => {
			const vv = window.visualViewport;
			if (!vv || !host) return;
			host.style.setProperty("--party-vbottom", vv.offsetTop + vv.height + "px");
			host.style.setProperty("--party-vtop", vv.offsetTop + "px");
		};
		window.visualViewport?.addEventListener("resize", syncViewport);
		window.visualViewport?.addEventListener("scroll", syncViewport);
		syncViewport();
		document.body.append(host);
	}
	function reset() {
		inbox?.close();
		inbox = null;
		scope = null;
		loadedAt = retryAfter = 0;
		loading = false;
		roster = [];
		people = [];
		rows = [];
		lastPage = "";
		live?.close();
		live = null;
		window.aleaPartyCharacters?.closeParty();
		if (syncViewport) {
			window.visualViewport?.removeEventListener("resize", syncViewport);
			window.visualViewport?.removeEventListener("scroll", syncViewport);
		}
		detailView?.dispose();
		panel?.destroy();
		syncViewport = detailView = null;
		host?.remove();
		host = panel = null;
	}
	function paint() {
		const page = window.aleaRefreshLocation?.activePage() || "landing";
		const adventure = page === "mapPage";
		host.classList.toggle("party-adventure", adventure);
		panel.setAdventure(adventure);
		live?.move(page);
		lastPage = page;
		panel?.setSharedUnread(["GROUP", "SYSTEM"].reduce((n, owner) => n + Number(inbox?.info({ owner })?.unread || 0), 0));
		people.forEach((p, i) => {
			const unread = inbox?.info(p)?.unread || 0;
			if (p.unread !== unread) {
				p.unread = unread;
				rows[i].refresh();
			}
			const locations = live?.pages.get(p.owner);
			let colour = null, label = "Hämtar närvaro";
			if (!navigator.onLine) label = "Anslutning saknas";
			else if (p.owner === scope.user) {
				colour = "GREEN";
				label = "Du är inloggad";
			} else if (locations) {
				colour = locations.includes(page) ? "GREEN" : locations.length ? "YELLOW" : "RED";
				label = {
					GREEN: "På samma sida",
					YELLOW: "På en annan sida",
					RED: "Ej ansluten"
				}[colour];
			}
			if (p.colour !== colour || p.statusLabel !== label) {
				p.colour = colour;
				p.statusLabel = label;
				rows[i].refresh();
			}
		});
	}
	function rebuild() {
		const known = scope.campaign && centralReady;
		const profiles = known ? campaignPlayerProfiles : [];
		const characters = known ? window.aleaPartyCharacters?.list() || [] : [];
		const members = roster.slice().sort((a, b) => Number(b.role === "gm") - Number(a.role === "gm"));
		if (!members.some((m) => m.user_id === scope.user)) members.push({ user_id: scope.user });
		const next = members.map(({ user_id, role }) => {
			if (role === "gm") return {
				owner: user_id,
				self: user_id === scope.user,
				name: "SL",
				portrait: sl_default
			};
			const character = characters.find((c) => c.ownerId === user_id);
			const profileName = profiles.find((p) => p.id === user_id)?.display_name || (user_id === scope.user ? supabaseProfile?.display_name : "");
			const name = character ? partyFirstName(window.aleaPartyCharacters.name(character)) : partyProfileName(profileName, user_id === scope.user ? "Du" : "Spelare");
			return {
				owner: user_id,
				self: user_id === scope.user,
				character,
				name,
				portrait: character ? window.aleaPartyCharacters.portrait(character) : ""
			};
		});
		if (next.length !== people.length || next.some((p, i) => [
			"name",
			"portrait",
			"owner",
			"character"
		].some((k) => people[i][k] !== p[k]))) {
			people = next;
			rows = panel.setPeople(people);
		}
		paint();
	}
	async function fetchMembers(current) {
		loading = true;
		try {
			const result = await dbJson("campaign_members?campaign_id=eq." + encodeURIComponent(current.campaign) + "&select=user_id,role&order=user_id");
			if (scope !== current) return;
			const changed = roster.length !== result.length || result.some((m, i) => m.user_id !== roster[i].user_id || m.role !== roster[i].role);
			roster = result;
			loadedAt = Date.now();
			retryAfter = 0;
			if (changed || !live) {
				live?.close();
				live = roster.length && navigator.onLine ? connectPartyPresence(current.campaign, current.user, roster.map((m) => m.user_id), paint, () => inbox?.schedule()) : null;
			}
			rebuild();
		} catch {
			if (scope === current) retryAfter = Date.now() + 15e3;
		} finally {
			if (scope === current) loading = false;
		}
	}
	function refresh() {
		const session = typeof supabaseSession === "undefined" ? null : supabaseSession;
		const user = session?.user?.id;
		if (suspended || !user || !login.classList.contains("hidden") || main.classList.contains("hidden")) {
			if (scope) reset();
			return;
		}
		const campaign = typeof centralCampaignId === "undefined" ? null : centralCampaignId;
		if (!scope || user !== scope.user || campaign !== scope.campaign) {
			if (!scope || scope.user !== user) {
				reset();
				mount();
			} else {
				inbox?.close();
				inbox = null;
				live?.close();
				live = null;
				roster = [];
				people = [];
				rows = [];
				loadedAt = retryAfter = 0;
				loading = false;
				window.aleaPartyCharacters?.closeParty();
				detailView?.dispose();
				detailView = null;
				if (scope.campaign) panel.setState(0);
				panel.setPeople([]);
				host.shadowRoot.querySelector(".party-details").replaceChildren();
			}
			scope = {
				user,
				campaign
			};
			if (campaign) {
				const binding = scope;
				inbox = createMessenger(campaign, user, {
					changed: () => {
						if (scope === binding) paint();
					},
					request: (path, opts) => {
						if (scope !== binding || supabaseSession?.user?.id !== user) throw Error("Kontot har växlat.");
						return dbJson(path, opts);
					},
					identity: (id) => channelPeers[id] || people.find((p) => p.owner === id)
				});
				inbox.schedule(0);
			}
		}
		if (lastToken !== session.access_token) {
			lastToken = session.access_token;
			live?.refreshToken();
		}
		rebuild();
		if (campaign && navigator.onLine && !loading && Date.now() >= retryAfter && Date.now() - loadedAt > 6e4) fetchMembers(scope);
	}
	const observer = new MutationObserver(() => {
		if (!host || login.classList.contains("hidden") === false || main.classList.contains("hidden")) refresh();
		else if (lastPage !== window.aleaRefreshLocation?.activePage()) paint();
	});
	const attrs = {
		attributes: true,
		attributeFilter: ["class"]
	};
	for (const section of main.querySelectorAll(":scope > section[id]")) observer.observe(section, attrs);
	const authObserver = new MutationObserver(refresh);
	authObserver.observe(login, attrs);
	authObserver.observe(main, attrs);
	window.aleaPartyRail = {
		refresh,
		fold: () => panel?.setState(0)
	};
	window.addEventListener("pagehide", () => {
		suspended = true;
		reset();
	});
	window.addEventListener("pageshow", () => {
		suspended = false;
		refresh();
	});
	window.addEventListener("offline", () => {
		live?.close();
		live = null;
		loadedAt = 0;
		if (scope) paint();
	});
	window.addEventListener("online", () => {
		refresh();
		inbox?.schedule();
	});
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) {
			refresh();
			inbox?.schedule();
		}
	});
	setInterval(() => {
		if (!document.hidden && scope) refresh();
	}, 15e3);
	refresh();
}
if (["development", "live"].includes(window.ALEA_SUPABASE_CONFIG?.name) && window.parent === window) start();
//#endregion
//#region features/material/realtime.js?v=0.34.94
function galadrielSocketUrl(base, key) {
	if (!/^https:\/\//.test(String(base || "")) || !key) throw Error("Säker Supabase-adress krävs.");
	return base.replace(/^https:/, "wss:").replace(/\/+$/, "") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(key) + "&vsn=1.0.0";
}
//#endregion
//#region features/map/realtime.js?v=0.34.95
var MAP_SIGNAL_TABLE = "campaign_map_signals";
var UUID$3 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function mapSignalConfig(campaign) {
	if (!UUID$3.test(String(campaign || ""))) throw Error("Ogiltigt kampanj-ID.");
	return {
		event: "*",
		schema: "public",
		table: MAP_SIGNAL_TABLE,
		filter: "campaign_id=eq." + campaign
	};
}
function createMapRealtime({ getCampaign, getToken, isAuthenticated, supabaseUrl, publishableKey, onRefresh = () => {}, onStatus = () => {}, makeSocket = (url) => new WebSocket(url), clock = () => Date.now(), timers = {
	setInterval: (...args) => globalThis.setInterval(...args),
	clearInterval: (id) => globalThis.clearInterval(id)
} }) {
	const state = {
		started: false,
		connected: false,
		connecting: false,
		scope: "",
		socket: null,
		serial: 0,
		ref: 0,
		joinRef: null,
		sessionToken: "",
		revision: -1,
		retryMs: 1e3,
		nextAttempt: 0,
		joinStarted: 0,
		heartbeat: null,
		lifecycle: null,
		lastReconcile: 0,
		lastFallback: 0,
		status: "Vilande"
	};
	const scope = () => String(getCampaign() || "");
	const authorized = () => Boolean(isAuthenticated() && scope() && getToken());
	const topic = (campaign) => "realtime:map-sync:" + campaign;
	function emitStatus(label) {
		state.status = label;
		try {
			onStatus(label, state.connected);
		} catch (_) {}
	}
	function requestRefresh() {
		if (!authorized()) return;
		state.lastReconcile = clock();
		try {
			const result = onRefresh();
			if (result?.catch) result.catch((error) => console.warn("Kartsynk misslyckades", error));
		} catch (error) {
			console.warn("Kartsynk misslyckades", error);
		}
	}
	function send(name, event, payload = {}, joinRef = null) {
		if (!state.socket || state.socket.readyState !== 1) return null;
		const ref = String(++state.ref);
		state.socket.send(JSON.stringify({
			topic: name,
			event,
			payload,
			ref,
			join_ref: joinRef
		}));
		return ref;
	}
	function closeSocket() {
		state.serial++;
		state.connected = false;
		state.connecting = false;
		if (state.heartbeat) {
			timers.clearInterval(state.heartbeat);
			state.heartbeat = null;
		}
		const ws = state.socket;
		state.socket = null;
		if (ws) {
			ws.onopen = null;
			ws.onmessage = null;
			ws.onerror = null;
			ws.onclose = null;
			try {
				ws.close(1e3, "Map sync reset");
			} catch (_) {}
		}
		state.joinRef = null;
		state.joinStarted = 0;
		state.sessionToken = "";
	}
	function reset() {
		closeSocket();
		state.scope = "";
		state.revision = -1;
		state.retryMs = 1e3;
		state.nextAttempt = 0;
		state.lastReconcile = 0;
		state.lastFallback = 0;
		emitStatus("Vilande");
	}
	function reconnect() {
		closeSocket();
		if (!authorized()) {
			emitStatus("Vilande");
			return;
		}
		state.nextAttempt = clock() + state.retryMs;
		state.retryMs = Math.min(3e4, state.retryMs * 2);
		emitStatus("Reservsynk · återansluter");
	}
	function applySignal(row) {
		if (!state.connected || !authorized() || state.scope !== scope() || row?.campaign_id !== state.scope) return false;
		const rev = Number(row.revision);
		if (!Number.isSafeInteger(rev) || rev < 0) return false;
		if (rev > state.revision) {
			state.revision = rev;
			requestRefresh();
		}
		return true;
	}
	function onFrame(event, serial) {
		if (serial !== state.serial || !authorized() || state.scope !== scope()) return;
		let frame;
		try {
			frame = JSON.parse(event.data);
		} catch (_) {
			return;
		}
		if (!frame || Array.isArray(frame) || typeof frame !== "object") return;
		if (frame.topic === topic(state.scope) && frame.event === "phx_reply" && frame.ref === state.joinRef) {
			if (frame.payload?.status === "ok" && Array.isArray(frame.payload?.response?.postgres_changes) && frame.payload.response.postgres_changes.length) {
				state.connected = true;
				state.connecting = false;
				state.retryMs = 1e3;
				state.revision = -1;
				emitStatus("Ansluten · realtid");
				requestRefresh();
			} else reconnect();
			return;
		}
		if (frame.topic === topic(state.scope) && frame.event === "postgres_changes") {
			const data = frame.payload?.data;
			if (data?.schema === "public" && data?.table === "campaign_map_signals" && (data.type === "INSERT" || data.type === "UPDATE")) applySignal(data.record);
		} else if (frame.topic === topic(state.scope) && (frame.event === "phx_error" || frame.event === "phx_close")) reconnect();
	}
	function connect() {
		if (!state.started || !authorized() || state.socket || state.connecting) return false;
		const campaign = scope(), token = getToken();
		let url, config;
		try {
			url = galadrielSocketUrl(supabaseUrl, publishableKey);
			config = mapSignalConfig(campaign);
		} catch (_) {
			emitStatus("Reservsynk · Realtime saknas");
			return false;
		}
		let ws;
		try {
			ws = makeSocket(url);
		} catch (_) {
			reconnect();
			return false;
		}
		state.socket = ws;
		state.scope = campaign;
		state.sessionToken = token;
		state.connected = false;
		state.connecting = true;
		state.joinStarted = clock();
		state.lastFallback = clock();
		const serial = ++state.serial;
		emitStatus("Ansluter kartsynk…");
		ws.onopen = () => {
			if (serial !== state.serial || !authorized() || state.scope !== scope()) return;
			state.joinRef = send(topic(campaign), "phx_join", {
				config: {
					broadcast: {
						ack: false,
						self: false
					},
					presence: { enabled: false },
					postgres_changes: [config],
					private: false
				},
				access_token: token
			});
			if (state.heartbeat) timers.clearInterval(state.heartbeat);
			state.heartbeat = timers.setInterval(() => {
				if (serial !== state.serial || !authorized()) {
					reconnect();
					return;
				}
				const latest = getToken();
				if (latest && latest !== state.sessionToken) {
					state.sessionToken = latest;
					send(topic(campaign), "access_token", { access_token: latest }, state.joinRef);
				}
				send("phoenix", "heartbeat", {}, null);
			}, 2e4);
		};
		ws.onmessage = (event) => onFrame(event, serial);
		ws.onerror = () => {
			if (serial === state.serial) emitStatus("Nätverksfel · reservsynk");
		};
		ws.onclose = () => {
			if (serial === state.serial) reconnect();
		};
		return true;
	}
	function tick() {
		if (!state.started) return;
		if (!authorized()) {
			if (state.scope || state.socket || state.connected) reset();
			return;
		}
		if (state.scope && state.scope !== scope()) reset();
		if (state.connecting && state.joinStarted && clock() - state.joinStarted >= 15e3) reconnect();
		if (!state.socket && clock() >= state.nextAttempt) connect();
		const now = clock();
		if (!state.connected) {
			if (now - state.lastFallback >= 15e3) {
				state.lastFallback = now;
				requestRefresh();
			}
		} else if (now - state.lastReconcile >= 6e4) requestRefresh();
	}
	function start() {
		if (state.started) return;
		state.started = true;
		tick();
		state.lifecycle = timers.setInterval(tick, 5e3);
	}
	function stop() {
		state.started = false;
		if (state.lifecycle) {
			timers.clearInterval(state.lifecycle);
			state.lifecycle = null;
		}
		reset();
	}
	return {
		state,
		start,
		stop,
		tick,
		reconcile: requestRefresh,
		applySignal,
		connected: () => state.connected,
		status: () => state.status
	};
}
//#endregion
//#region features/map/sync-ui.js?v=0.35.239
var syncing = null, queued$1 = false;
function mapPanelOpen() {
	return !!document.getElementById("mapPage") && !document.getElementById("mapPage").classList.contains("hidden");
}
async function refreshMapOnce() {
	const campaign = String(centralCampaignId || "");
	if (adventureLoading || !campaign || !supabaseSession?.access_token || !mapPanelOpen()) return;
	const version = adventureReadVersion;
	const priorMap = activeCampaignMap?.id || null;
	await loadCampaignMaps(false);
	if (version !== adventureReadVersion || campaign !== String(centralCampaignId || "") || !mapPanelOpen()) return;
	const isGM = adventureCanManage();
	const available = campaignMaps.filter((m) => isGM || m.player_visible);
	const current = available.find((m) => m.id === campaignActiveMapId);
	const previous = available.find((m) => m.id === priorMap);
	const desired = requestedAdventureMap(available) || (!isGM ? current : previous || current || available[0]) || null;
	if (adventurePlayerPreview && !priorMap && !requestedAdventureMap(available)) return;
	if (desired?.id !== priorMap) {
		if (desired) await viewCampaignMap(desired.id, false);
		else {
			closeMapLocationInfo();
			setCampaignMapData(null, []);
		}
		return;
	}
	if (!desired) {
		renderMapLibraryControls();
		return;
	}
	if (!isGM) {
		await viewCampaignMap(desired.id, false);
		await window.aleaAdventureFigures?.refresh();
		return;
	}
	const areas = await loadCampaignMapAreas(desired.id);
	if (version !== adventureReadVersion || campaign !== String(centralCampaignId || "") || !mapPanelOpen() || activeCampaignMap?.id !== desired.id) return;
	const existingUrl = activeCampaignMap.image_url || activeCampaignMap.imageUrl || "";
	activeCampaignMap = {
		...desired,
		image_url: existingUrl
	};
	campaignMapAreas = areas;
	if (mapSelectedAreaId) {
		const selected = areas.find((a) => a.id === mapSelectedAreaId);
		if (!selected || !isGM && selected.status === "unknown") closeMapLocationInfo();
		else openMapLocationInfoByArea(mapSelectedAreaId, true);
	}
	renderMapPanel();
	await Promise.all([
		window.aleaKartakademin?.syncCampaign(activeCampaignMap, areas, true),
		window.syncArcaneMapObjects?.(desired.id, true),
		window.aleaAdventureFigures?.refresh()
	]);
}
async function reconcileCampaignMap() {
	if (!mapPanelOpen()) return;
	if (syncing) {
		queued$1 = true;
		return syncing;
	}
	syncing = (async () => {
		do {
			queued$1 = false;
			try {
				await refreshMapOnce();
			} catch (error) {
				console.warn("Kunde inte synkronisera kampanjkartan", error);
			}
		} while (queued$1);
	})().finally(() => {
		syncing = null;
	});
	return syncing;
}
var mapSync = createMapRealtime({
	getCampaign: () => String(centralCampaignId || ""),
	getToken: () => String(supabaseSession?.access_token || ""),
	isAuthenticated: () => Boolean(activeUser() && supabaseSession?.access_token),
	supabaseUrl: SUPABASE_URL,
	publishableKey: SUPABASE_KEY,
	onRefresh: () => {
		window.aleaGather?.refresh();
		return reconcileCampaignMap();
	},
	onStatus: (label, connected) => {
		const page = document.getElementById("mapPage");
		const status = document.getElementById("mapStatusText");
		if (page) page.dataset.realtime = connected ? "connected" : "fallback";
		if (status) status.title = "Kartsynk: " + label;
	}
});
function mountMapRealtime() {
	mapSync.start();
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "visible") {
			mapSync.tick();
			reconcileCampaignMap();
		}
	});
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountMapRealtime, { once: true });
else mountMapRealtime();
window.aleaMapRealtime = Object.freeze({
	connected: mapSync.connected,
	refresh: reconcileCampaignMap,
	status: mapSync.status
});
//#endregion
//#region features/audio/realtime.js?v=0.35.23
var UUID$2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var AUDIO_STATE_TABLE = "campaign_audio_state";
var AUDIO_EVENTS_TABLE = "campaign_audio_events";
function audioRealtimeConfig(campaign) {
	if (!UUID$2.test(String(campaign || ""))) throw Error("Ogiltigt kampanj-ID.");
	return [AUDIO_STATE_TABLE, AUDIO_EVENTS_TABLE].map((table) => ({
		event: "*",
		schema: "public",
		table,
		filter: "campaign_id=eq." + campaign
	}));
}
function createAudioRealtime({ getCampaign, getToken, isAuthenticated, supabaseUrl, publishableKey, onState = () => {}, onEvent = () => {}, onConnected = () => {}, onStatus = () => {}, makeSocket = (url) => new WebSocket(url), clock = () => Date.now(), timers = {
	setInterval: (...args) => globalThis.setInterval(...args),
	clearInterval: (id) => globalThis.clearInterval(id)
} }) {
	const state = {
		started: false,
		connected: false,
		connecting: false,
		scope: "",
		socket: null,
		serial: 0,
		ref: 0,
		joinRef: null,
		token: "",
		heartbeat: null,
		lifecycle: null,
		retryMs: 1e3,
		nextAttempt: 0,
		joinStarted: 0,
		status: "Vilande"
	};
	const campaign = () => String(getCampaign() || "");
	const authorized = () => Boolean(isAuthenticated() && getToken() && UUID$2.test(campaign()));
	const topic = (id) => "realtime:alea-audio:" + id;
	const notify = (message) => {
		state.status = message;
		onStatus(message, state.connected);
	};
	function send(target, event, payload = {}, joinRef = null) {
		if (!state.socket || state.socket.readyState !== 1) return null;
		const ref = String(++state.ref);
		state.socket.send(JSON.stringify({
			topic: target,
			event,
			payload,
			ref,
			join_ref: joinRef
		}));
		return ref;
	}
	function close() {
		state.serial++;
		state.connected = false;
		state.connecting = false;
		if (state.heartbeat) {
			timers.clearInterval(state.heartbeat);
			state.heartbeat = null;
		}
		if (state.socket) {
			const socket = state.socket;
			state.socket = null;
			socket.onopen = null;
			socket.onmessage = null;
			socket.onerror = null;
			socket.onclose = null;
			try {
				socket.close(1e3, "Alea audio reset");
			} catch (_error) {}
		}
		state.joinRef = null;
		state.joinStarted = 0;
		state.token = "";
	}
	function reset() {
		close();
		state.scope = "";
		state.retryMs = 1e3;
		state.nextAttempt = 0;
		notify("Vilande");
	}
	function reconnect() {
		close();
		if (!authorized()) {
			notify("Frånkopplad");
			return;
		}
		state.nextAttempt = clock() + state.retryMs;
		state.retryMs = Math.min(3e4, state.retryMs * 2);
		notify("Reservsynk · återansluter");
	}
	function onFrame(event, serial) {
		if (serial !== state.serial || !authorized() || state.scope !== campaign()) return;
		let frame;
		try {
			frame = JSON.parse(event.data);
		} catch (_error) {
			return;
		}
		if (!frame || Array.isArray(frame) || typeof frame !== "object" || frame.topic !== topic(state.scope)) return;
		if (frame.event === "phx_reply" && frame.ref === state.joinRef) {
			if (frame.payload?.status === "ok" && Array.isArray(frame.payload?.response?.postgres_changes) && frame.payload.response.postgres_changes.length === 2) {
				state.connected = true;
				state.connecting = false;
				state.retryMs = 1e3;
				notify("Ljud synkat · realtid");
				onConnected();
			} else reconnect();
			return;
		}
		if (frame.event === "postgres_changes" && state.connected) {
			const data = frame.payload?.data, row = data?.record;
			if (data?.schema !== "public" || !row || row.campaign_id !== state.scope) return;
			if (data.table === "campaign_audio_state" && ["INSERT", "UPDATE"].includes(data.type)) onState(row);
			if (data.table === "campaign_audio_events" && data.type === "INSERT") onEvent(row);
		} else if (frame.event === "phx_close" || frame.event === "phx_error") reconnect();
	}
	function connect() {
		if (!state.started || !authorized() || state.socket || state.connecting) return;
		const scope = campaign(), token = getToken();
		let socket;
		try {
			socket = makeSocket(galadrielSocketUrl(supabaseUrl, publishableKey));
		} catch (_error) {
			reconnect();
			return;
		}
		state.scope = scope;
		state.socket = socket;
		state.connecting = true;
		state.joinStarted = clock();
		state.token = token;
		const serial = ++state.serial;
		notify("Ansluter ljud…");
		socket.onopen = () => {
			if (serial !== state.serial || !authorized() || scope !== campaign()) return;
			state.joinRef = send(topic(scope), "phx_join", {
				config: {
					broadcast: {
						ack: false,
						self: false
					},
					presence: { enabled: false },
					postgres_changes: audioRealtimeConfig(scope),
					private: false
				},
				access_token: token
			});
			state.heartbeat = timers.setInterval(() => {
				if (serial !== state.serial || !authorized()) {
					reconnect();
					return;
				}
				const fresh = getToken();
				if (fresh !== state.token) {
					state.token = fresh;
					send(topic(scope), "access_token", { access_token: fresh }, state.joinRef);
				}
				send("phoenix", "heartbeat", {}, null);
			}, 2e4);
		};
		socket.onmessage = (event) => onFrame(event, serial);
		socket.onerror = () => notify("Reservsynk · nätverksfel");
		socket.onclose = () => {
			if (serial === state.serial) reconnect();
		};
	}
	function tick() {
		if (!state.started) return;
		if (!authorized()) {
			if (state.scope || state.socket) reset();
			return;
		}
		if (state.scope && state.scope !== campaign()) reset();
		if (state.connecting && clock() - state.joinStarted >= 15e3) reconnect();
		if (!state.socket && clock() >= state.nextAttempt) connect();
	}
	function start() {
		if (state.started) return;
		state.started = true;
		tick();
		state.lifecycle = timers.setInterval(tick, 5e3);
	}
	function stop() {
		state.started = false;
		if (state.lifecycle) {
			timers.clearInterval(state.lifecycle);
			state.lifecycle = null;
		}
		reset();
	}
	return {
		state,
		start,
		stop,
		tick,
		connected: () => state.connected,
		status: () => state.status
	};
}
//#endregion
//#region features/audio/board.js?v=0.35.239&env=dev1
var AUDIO_URL = "https://wkiuyklzzroavclnsxna.supabase.co";
var AUDIO_KEY = "sb_publishable_LEWEgrZpK5hktEw6UPCAog_zB2R83et";
var AMBIENCES = [
	["ambience.rain", "🌧 Regn"],
	["ambience.wind", "🍃 Vind"],
	["ambience.cave", "🪨 Grotta"],
	["ambience.tavern", "🍺 Värdshus"],
	["ambience.forest", "🌲 Skog"],
	["ambience.water", "🌊 Vatten"],
	["ambience.ruins", "🏚 Ruiner"],
	["ambience.crypt", "🕯 Krypta"],
	["ambience.fire", "🔥 Brasa"],
	["ambience.night", "🌙 Nattvind"]
];
var EFFECTS = [
	["ambience.thunder", "⚡ Åska"],
	["ambience.door", "🚪 Dörr"],
	["ambience.ghost", "👻 Andar"],
	["ambience.battle", "⚔ Strid"],
	["magic.fire", "🔥 Eldmagi"],
	["magic.heal", "✨ Helning"]
];
var store = {
	campaign: "",
	revision: -1,
	ambience: null,
	received: 0,
	seen: /* @__PURE__ */ new Set(),
	since: "",
	ready: false,
	busy: false,
	lastPoll: 0,
	connected: false,
	lastStatus: "Startar…",
	sourceLocationId: null,
	locations: [],
	lastLocationLoad: 0
};
var user = () => {
	try {
		return typeof supabaseSession !== "undefined" ? supabaseSession?.user?.id : "";
	} catch (_) {
		return "";
	}
};
var token = () => {
	try {
		return typeof supabaseSession !== "undefined" ? supabaseSession?.access_token : "";
	} catch (_) {
		return "";
	}
};
var campaign$1 = () => {
	try {
		return typeof centralCampaignId !== "undefined" ? String(centralCampaignId || "") : "";
	} catch (_) {
		return "";
	}
};
var isGM = () => {
	try {
		return Boolean(activeUser()?.admin || centralCampaignRole === "gm");
	} catch (_) {
		return false;
	}
};
var authenticated = () => Boolean(user() && token() && campaign$1());
var audio = () => window.aleaAudio;
var notice = (message, isError = false) => {
	const el = document.getElementById("aleaSoundboardStatus");
	if (el) {
		el.textContent = message;
		el.classList.toggle("error", isError);
	}
};
function snapshot() {
	const el = document.getElementById("aleaSoundboard");
	if (!el) return;
	el.hidden = !authenticated() || !isGM();
	if (el.hidden) {
		document.getElementById("aleaSoundboardPanel").hidden = true;
		return;
	}
	el.querySelector("[data-board-toggle]").setAttribute("aria-expanded", String(!document.getElementById("aleaSoundboardPanel").hidden));
	for (const button of el.querySelectorAll("[data-ambience]")) {
		const selected = button.dataset.ambience === String(store.ambience || "");
		button.classList.toggle("active", selected);
		button.setAttribute("aria-pressed", String(selected));
		button.disabled = store.busy;
	}
	for (const b of el.querySelectorAll("[data-cue]")) b.disabled = store.busy;
	const label = AMBIENCES.find((x) => x[0] === store.ambience)?.[1] || "Ingen";
	const place = store.locations.find((x) => x.id === store.sourceLocationId);
	const active = el.querySelector("[data-active-ambience]");
	if (active) active.textContent = label + (place ? " · " + place.name : "");
	const sync = el.querySelector("[data-board-sync]");
	if (sync) sync.textContent = store.connected ? "Realtid ansluten" : "Reservsynk aktiv";
}
function markSeen(id) {
	if (!id || store.seen.has(id)) return false;
	store.seen.add(id);
	if (store.seen.size > 250) store.seen.delete(store.seen.values().next().value);
	return true;
}
function acceptEvent(row) {
	if (!row || row.campaign_id !== store.campaign || typeof row.id !== "string" || typeof row.cue_key !== "string" || !markSeen(row.id)) return false;
	if (row.created_at) {
		const timestamp = Date.parse(row.created_at);
		if (!Number.isFinite(timestamp) || timestamp < Date.parse(store.since) - 2e3 || Math.abs(Date.now() - timestamp) > 15e3) return false;
	}
	audio()?.play(row.cue_key);
	store.received++;
	return true;
}
function acceptState(row) {
	if (!row || row.campaign_id !== store.campaign) return false;
	const revision = Number(row.revision);
	if (!Number.isSafeInteger(revision) || revision < store.revision) return false;
	if (store.revision === revision && store.ambience === row.ambience_cue_key && store.sourceLocationId === (row.source_location_id || null)) return false;
	store.revision = revision;
	store.sourceLocationId = row.source_location_id || null;
	store.ambience = row.ambience_cue_key || null;
	audio()?.setAmbience(store.ambience);
	snapshot();
	return true;
}
async function getState() {
	if (!authenticated()) return;
	const id = store.campaign;
	const rows = await dbJson("campaign_audio_state?campaign_id=eq." + encodeURIComponent(id) + "&select=campaign_id,ambience_cue_key,source_location_id,revision,updated_at&limit=1");
	if (id !== store.campaign) return;
	if (Array.isArray(rows) && rows.length) acceptState(rows[0]);
	else if (store.revision === -1) {
		store.ambience = null;
		audio()?.setAmbience(null);
		snapshot();
	}
}
async function recentEvents() {
	if (!authenticated() || !store.campaign) return;
	const id = store.campaign;
	const url = "campaign_audio_events?campaign_id=eq." + encodeURIComponent(id) + "&created_at=gte." + encodeURIComponent(store.since) + "&select=id,campaign_id,cue_key,created_at&order=created_at.asc&limit=75";
	const rows = await dbJson(url);
	if (id !== store.campaign || !Array.isArray(rows)) return;
	rows.forEach(acceptEvent);
	if (rows.length) {
		const latest = Date.parse(rows[rows.length - 1].created_at);
		if (Number.isFinite(latest)) store.since = new Date(Math.max(Date.parse(store.since), latest - 1e3)).toISOString();
	}
}
var sync$1 = createAudioRealtime({
	getCampaign: campaign$1,
	getToken: token,
	isAuthenticated: authenticated,
	supabaseUrl: AUDIO_URL,
	publishableKey: AUDIO_KEY,
	onEvent: acceptEvent,
	onState: acceptState,
	onConnected: () => {
		store.connected = true;
		snapshot();
		getState().catch(() => {});
		recentEvents().catch(() => {});
	},
	onStatus: (label, connected) => {
		store.connected = connected;
		store.lastStatus = label;
		snapshot();
	}
});
async function loadLocations(force = false) {
	if (!authenticated() || !isGM()) return [];
	if (!force && store.lastLocationLoad && Date.now() - store.lastLocationLoad < 3e4) return store.locations;
	const scope = store.campaign;
	const rows = await dbJson("campaign_locations?campaign_id=eq." + encodeURIComponent(scope) + "&ambience_cue_key=not.is.null&select=id,name,location_key,ambience_cue_key&order=name.asc");
	if (scope !== store.campaign) return [];
	store.locations = Array.isArray(rows) ? rows : [];
	store.lastLocationLoad = Date.now();
	const select = document.getElementById("aleaLocationSoundSelect");
	if (select) {
		select.replaceChildren();
		select.add(new Option("Välj en plats med ljud…", ""));
		for (const row of store.locations) select.add(new Option(row.name + (row.location_key ? " (" + row.location_key + ")" : ""), row.id));
	}
	snapshot();
	return store.locations;
}
async function writeAmbience(key, locationId = null) {
	if (!isGM() || !authenticated()) return false;
	if (key !== null && !AMBIENCES.some((x) => x[0] === key)) return false;
	store.busy = true;
	snapshot();
	try {
		const id = store.campaign;
		if (locationId) {
			const place = await dbJson("campaign_locations?campaign_id=eq." + encodeURIComponent(id) + "&id=eq." + encodeURIComponent(locationId) + "&select=id,ambience_cue_key&limit=1");
			if (!place?.length || place[0].ambience_cue_key !== key) throw Error("Platsens ljudinställning har ändrats. Ladda om platser.");
		}
		const current = await dbJson("campaign_audio_state?campaign_id=eq." + encodeURIComponent(id) + "&select=campaign_id,revision&limit=1");
		if (id !== store.campaign) throw Error("Kampanjen ändrades under tiden.");
		const old = Array.isArray(current) && current[0], revision = Number(old?.revision) || 0;
		const body = {
			ambience_cue_key: key,
			source_location_id: locationId,
			updated_at: (/* @__PURE__ */ new Date()).toISOString(),
			revision: revision + 1
		};
		let saved;
		if (old) saved = await dbJson("campaign_audio_state?campaign_id=eq." + encodeURIComponent(id) + "&revision=eq." + revision + "&select=campaign_id,revision", {
			method: "PATCH",
			headers: { Prefer: "return=representation" },
			body: JSON.stringify(body)
		});
		else saved = await dbJson("campaign_audio_state?on_conflict=campaign_id&select=campaign_id,revision", {
			method: "POST",
			headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
			body: JSON.stringify({
				campaign_id: id,
				...body
			})
		});
		if (!Array.isArray(saved) || saved.length !== 1) throw Error("Ljudmiljön ändrades av en annan spelledare. Försök igen.");
		await getState();
		notice(key ? "Miljöljud synkroniserat med spelarna." : "Miljöljudet stoppat för spelarna.");
		return true;
	} catch (error) {
		notice("Kunde inte ändra ljudmiljö: " + error.message, true);
		return false;
	} finally {
		store.busy = false;
		snapshot();
	}
}
async function playLocation(locationId) {
	if (!isGM() || !authenticated() || !locationId) return false;
	try {
		const scope = store.campaign;
		const rows = await dbJson("campaign_locations?campaign_id=eq." + encodeURIComponent(scope) + "&id=eq." + encodeURIComponent(locationId) + "&select=id,name,ambience_cue_key&limit=1");
		if (scope !== store.campaign) throw Error("Kampanjen ändrades.");
		const place = rows?.[0];
		if (!place?.ambience_cue_key || !AMBIENCES.some((c) => c[0] === place.ambience_cue_key)) throw Error("Platsen saknar ett aktivt miljöljud. Välj ett under Admin → Platser.");
		const success = await writeAmbience(place.ambience_cue_key, place.id);
		if (success) notice("Nu hör spelarna ljudmiljön: " + place.name + ".");
		return success;
	} catch (error) {
		notice("Kunde inte aktivera platsljud: " + error.message, true);
		return false;
	}
}
async function broadcastCue(cueKey) {
	if (!authenticated() || !isGM() || !audio()?.cues().some((c) => c.cue_key === cueKey)) return false;
	const id = crypto.randomUUID(), scope = store.campaign;
	if (!scope) return false;
	markSeen(id);
	try {
		await dbJson("campaign_audio_events", {
			method: "POST",
			headers: { Prefer: "return=minimal" },
			body: JSON.stringify({
				id,
				campaign_id: scope,
				cue_key: cueKey,
				created_by: user()
			})
		});
		return true;
	} catch (error) {
		console.warn("Kunde inte dela automatiskt stridsljud", error);
		return false;
	}
}
async function sendCue(cueKey) {
	if (!isGM() || !authenticated() || !EFFECTS.some((x) => x[0] === cueKey)) return;
	store.busy = true;
	snapshot();
	const id = crypto.randomUUID(), scope = store.campaign;
	markSeen(id);
	try {
		await dbJson("campaign_audio_events", {
			method: "POST",
			headers: { Prefer: "return=minimal" },
			body: JSON.stringify({
				id,
				campaign_id: scope,
				cue_key: cueKey,
				created_by: user()
			})
		});
		if (scope === store.campaign) {
			audio()?.play(cueKey);
			notice("Ljudeffekt skickad till spelarna.");
		}
	} catch (error) {
		notice("Kunde inte dela ljudeffekten: " + error.message, true);
	} finally {
		store.busy = false;
		snapshot();
	}
}
function mount$1() {
	if (document.getElementById("aleaSoundboard")) return;
	const root = document.createElement("div");
	root.id = "aleaSoundboard";
	root.className = "alea-soundboard";
	root.hidden = true;
	root.innerHTML = "<button class=\"alea-soundboard-launch\" type=\"button\" data-board-toggle aria-controls=\"aleaSoundboardPanel\" aria-expanded=\"false\">♫ SL-ljud</button><div class=\"alea-soundboard-panel\" id=\"aleaSoundboardPanel\" hidden><div class=\"alea-soundboard-heading\"><b>SL – Ljudbord</b><span data-board-sync>Reservsynk aktiv</span></div><h3>Miljöljud · ett åt gången</h3><div class=\"alea-soundboard-grid\">" + AMBIENCES.map(([key, label]) => "<button type=\"button\" data-ambience=\"" + key + "\" aria-pressed=\"false\">" + label + "</button>").join("") + "</div><h3>Platsljud</h3><div class=\"alea-soundboard-location\"><select id=\"aleaLocationSoundSelect\" aria-label=\"Välj platsljud\"><option value=\"\">Välj en plats med ljud…</option></select><button type=\"button\" data-play-location>▶ Spela</button><button type=\"button\" data-refresh-locations title=\"Läs in platser igen\">↻</button></div><div class=\"alea-soundboard-active\">Spelas: <strong data-active-ambience>Ingen</strong><button type=\"button\" data-ambience=\"\">■ Stoppa</button></div><h3>Ljudeffekter · spelas en gång</h3><div class=\"alea-soundboard-grid\">" + EFFECTS.map(([key, label]) => "<button type=\"button\" data-cue=\"" + key + "\">" + label + "</button>").join("") + "</div><p id=\"aleaSoundboardStatus\" role=\"status\">Redo · välj ljud.</p><p class=\"alea-soundboard-help\">Ljud spelas hos varje deltagare. Ljudfiler kan laddas upp under Admin → Ljudregister.</p></div>";
	document.body.appendChild(root);
	root.querySelector("[data-board-toggle]").addEventListener("click", (event) => {
		const panel = root.querySelector("#aleaSoundboardPanel");
		panel.hidden = !panel.hidden;
		event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
		if (!panel.hidden) loadLocations(true).catch((error) => notice(error.message, true));
	});
	root.addEventListener("click", (event) => {
		const env = event.target.closest("[data-ambience]");
		if (env) {
			audio()?.unlock();
			writeAmbience(env.dataset.ambience || null);
			return;
		}
		if (event.target.closest("[data-refresh-locations]")) {
			loadLocations(true).catch((error) => notice(error.message, true));
			return;
		}
		if (event.target.closest("[data-play-location]")) {
			const id = document.getElementById("aleaLocationSoundSelect")?.value;
			if (id) {
				audio()?.unlock();
				playLocation(id);
			} else notice("Välj först en plats med tilldelat ljud.", true);
			return;
		}
		const cue = event.target.closest("[data-cue]");
		if (cue) sendCue(cue.dataset.cue);
	});
	snapshot();
}
var switching = false;
async function checkSession() {
	if (switching) return;
	const scope = authenticated() ? campaign$1() : "";
	if (scope !== store.campaign) {
		switching = true;
		store.campaign = scope;
		store.revision = -1;
		store.ambience = null;
		store.sourceLocationId = null;
		store.locations = [];
		store.lastLocationLoad = 0;
		store.seen.clear();
		store.since = (/* @__PURE__ */ new Date(Date.now() - 2e3)).toISOString();
		store.lastPoll = 0;
		store.connected = false;
		audio()?.setAmbience(null);
		snapshot();
		try {
			if (scope) {
				await audio()?.load();
				await getState();
			}
		} catch (error) {
			console.warn("Kunde inte läsa ljuddata", error);
		} finally {
			switching = false;
		}
	}
	sync$1.tick();
	if (!scope) return;
	const now = Date.now(), interval = sync$1.connected() ? 25e3 : 4e3;
	if (now - store.lastPoll >= interval) {
		store.lastPoll = now;
		const tasks = [getState()];
		if (!sync$1.connected()) tasks.push(recentEvents());
		await Promise.allSettled(tasks);
	}
	snapshot();
}
function init() {
	mount$1();
	sync$1.start();
	checkSession().catch(() => {});
	window.setInterval(() => checkSession().catch(() => {}), 3e3);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
else init();
window.aleaSoundboard = {
	writeAmbience,
	playLocation,
	loadLocations,
	sendCue,
	broadcastCue,
	acceptEvent,
	acceptState,
	status: () => sync$1.status(),
	snapshot: () => ({
		...store,
		seen: void 0
	})
};
//#endregion
//#region features/ui/arcane-paper-doll-assets.js
(function(root) {
	"use strict";
	const BUCKET = "alea-hermes-public";
	const COLUMNS = "id,asset_key,label,asset_path,app_sha256,app_bytes,width,height,alpha_preserved";
	function toWorkshop(rows, baseUrl) {
		const origin = new URL(baseUrl);
		if (origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("INVALID_SYSTEM_ASSET_ORIGIN");
		if (!Array.isArray(rows)) throw new Error("INVALID_SYSTEM_ASSET_ROWS");
		const assets = [], systemArt = {}, seen = /* @__PURE__ */ new Set(), seenIds = /* @__PURE__ */ new Set();
		for (const row of rows) {
			if (!row || typeof row.asset_key !== "string" || !/^arcane-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.asset_key) && row.asset_key !== "arcane-trophy-room-v2.2") continue;
			const key = row.asset_key;
			if (seen.has(key) || seenIds.has(row.id)) throw new Error("DUPLICATE_SYSTEM_ASSET");
			seen.add(key);
			seenIds.add(row.id);
			if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(row.id || "") || !Number.isInteger(row.width) || !Number.isInteger(row.height) || row.width < 1 || row.height < 1 || row.width > 4096 || row.height > 4096 || row.alpha_preserved !== (key !== "arcane-trophy-room-v2.2") || !/^[a-f0-9]{64}$/.test(row.app_sha256 || "") || !Number.isSafeInteger(row.app_bytes) || row.app_bytes < 1 || row.app_bytes > 5e5 || row.asset_path !== "hermes/system-asset/" + key + "/" + row.app_sha256 + ".webp") continue;
			assets.push(Object.freeze({
				id: row.id,
				status: "active",
				verified: true,
				bucket: BUCKET,
				path: row.asset_path,
				app_sha256: row.app_sha256,
				app_bytes: row.app_bytes,
				width: row.width,
				height: row.height,
				alpha_preserved: row.alpha_preserved,
				layouts: Object.freeze([]),
				src: origin.origin + "/storage/v1/object/public/alea-hermes-public/" + row.asset_path
			}));
			systemArt[key] = row.id;
		}
		return Object.freeze({
			assets: Object.freeze(assets),
			systemArt: Object.freeze(systemArt)
		});
	}
	async function load({ dbJson, baseUrl }) {
		if (typeof dbJson !== "function") throw new Error("SYSTEM_ASSET_READER_REQUIRED");
		return toWorkshop(await dbJson("arcane_system_assets?select=" + COLUMNS + "&order=asset_key.asc"), baseUrl);
	}
	root.aleaArcanePaperDollAssets = Object.freeze({
		toWorkshop,
		load
	});
})(globalThis);
//#endregion
//#region src/features/dice/dice3d.js?v=0.35.218
var box = null, ready = null;
var statusEl = () => document.getElementById("dice3dStatus");
window.alea3dStatus = (message, state = "", error = null) => {
	const el = statusEl();
	if (!el) return;
	el.textContent = message;
	el.classList.toggle("ready", state === "ready");
	el.classList.toggle("error", state === "error");
	if (error) el.title = String(error?.message || error);
	else el.removeAttribute("title");
};
var nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
async function waitForDiceHost() {
	const host = document.getElementById("dice3dHost");
	if (!host) throw new Error("3D-behållaren saknas.");
	for (let i = 0; i < 24; i++) {
		const r = host.getBoundingClientRect();
		if (r.width > 80 && r.height > 80 && host.offsetParent !== null) return host;
		await nextFrame();
	}
	throw new Error("3D-behållaren har ingen användbar storlek.");
}
async function ensureAleaDice3D() {
	if (box) return box;
	if (ready) return ready;
	ready = (async () => {
		window.alea3dStatus("3D-motor: startar…");
		await waitForDiceHost();
		const appPath = new URL(".", document.baseURI).pathname;
		const instance = new DiceBox({
			container: "#dice3dHost",
			id: "alea-dice-canvas",
			assetPath: appPath + "alea-dicebox-assets-v1.1.4/assets/dice-box/",
			origin: window.location.origin,
			theme: "default",
			themeColor: "#d8bd82",
			scale: 7.2,
			enableShadows: true,
			shadowTransparency: .72,
			lightIntensity: 1.15,
			spinForce: 7,
			throwForce: 5,
			gravity: 1,
			offscreen: false
		});
		await instance.init();
		box = instance;
		box.show();
		box.resizeWorld?.();
		await nextFrame();
		window.alea3dStatus("3D-motor: klar", "ready");
		return box;
	})().catch((e) => {
		ready = null;
		box = null;
		console.warn("3D dice unavailable; SVG fallback remains active", e);
		document.getElementById("dice3dHost")?.classList.add("unavailable");
		window.alea3dStatus("3D-motor: reservläge", "error", e);
		throw e;
	});
	return ready;
}
window.alea3dPrepare = async () => {
	try {
		document.getElementById("dice3dHost")?.classList.remove("unavailable");
		await ensureAleaDice3D();
	} catch (_) {}
};
window.alea3dRoll = async (notation) => {
	(await waitForDiceHost()).classList.remove("unavailable");
	const b = await ensureAleaDice3D();
	b.show();
	b.resizeWorld?.();
	await nextFrame();
	return await b.roll(notation, { newStartPoint: true });
};
window.alea3dClear = async () => {
	if (box) box.clear();
};
window.alea3dStatus("3D-motor: redo");
var innBox = null, innReady = null;
async function waitForDiceHostSelector(selector) {
	const host = document.querySelector(selector);
	if (!host) throw new Error("3D-behållaren saknas: " + selector);
	for (let i = 0; i < 24; i++) {
		const r = host.getBoundingClientRect();
		if (r.width > 80 && r.height > 80 && host.offsetParent !== null) return host;
		await nextFrame();
	}
	throw new Error("3D-behållaren har ingen användbar storlek: " + selector);
}
async function ensureInnDice3D() {
	if (innBox) return innBox;
	if (innReady) return innReady;
	innReady = (async () => {
		await waitForDiceHostSelector("#innGameDiceHost");
		const appPath = new URL(".", document.baseURI).pathname;
		const instance = new DiceBox({
			container: "#innGameDiceHost",
			id: "alea-inn-dice-canvas",
			assetPath: appPath + "alea-dicebox-assets-v1.1.4/assets/dice-box/",
			origin: window.location.origin,
			theme: "default",
			themeColor: "#d8bd82",
			scale: 5.6,
			enableShadows: true,
			shadowTransparency: .72,
			lightIntensity: 1.15,
			spinForce: 7,
			throwForce: 5,
			gravity: 1,
			offscreen: false
		});
		await instance.init();
		innBox = instance;
		innBox.show();
		innBox.resizeWorld?.();
		await nextFrame();
		return innBox;
	})().catch((error) => {
		innReady = null;
		innBox = null;
		console.warn("Inn DiceBox unavailable; fallback remains active", error);
		document.getElementById("innGameDiceHost")?.classList.add("unavailable");
		throw error;
	});
	return innReady;
}
window.alea3dInnPrepare = async () => {
	try {
		document.getElementById("innGameDiceHost")?.classList.remove("unavailable");
		await ensureInnDice3D();
	} catch (_) {}
};
window.alea3dInnRoll = async (notation) => {
	(await waitForDiceHostSelector("#innGameDiceHost")).classList.remove("unavailable");
	const b = await ensureInnDice3D();
	b.show();
	b.resizeWorld?.();
	await nextFrame();
	return b.roll(notation, { newStartPoint: true });
};
window.alea3dInnClear = async () => {
	if (innBox) await innBox.clear();
};
var combatBox = null, combatReady = null;
async function ensureCombatDice3D() {
	if (combatBox) return combatBox;
	if (combatReady) return combatReady;
	combatReady = (async () => {
		await waitForDiceHostSelector("#combatDiceHost");
		const appPath = new URL(".", document.baseURI).pathname;
		const instance = new DiceBox({
			container: "#combatDiceHost",
			id: "alea-combat-dice-canvas",
			assetPath: appPath + "alea-dicebox-assets-v1.1.4/assets/dice-box/",
			origin: window.location.origin,
			theme: "default",
			themeColor: "#d8bd82",
			scale: 4.3,
			enableShadows: true,
			shadowTransparency: .72,
			lightIntensity: 1.15,
			spinForce: 7,
			throwForce: 5,
			gravity: 1,
			offscreen: false
		});
		await instance.init();
		combatBox = instance;
		combatBox.show();
		await nextFrame();
		combatBox.resizeWorld?.();
		await nextFrame();
		return combatBox;
	})().catch((error) => {
		combatReady = null;
		combatBox = null;
		console.warn("Combat DiceBox unavailable; fallback remains active", error);
		document.getElementById("combatDiceHost")?.classList.add("unavailable");
		throw error;
	});
	return combatReady;
}
window.alea3dCombatPrepare = async () => {
	try {
		document.getElementById("combatDiceHost")?.classList.remove("unavailable");
		await ensureCombatDice3D();
	} catch (_) {}
};
window.alea3dCombatRoll = async (notation) => {
	(await waitForDiceHostSelector("#combatDiceHost")).classList.remove("unavailable");
	const b = await ensureCombatDice3D();
	b.show();
	await nextFrame();
	b.resizeWorld?.();
	await nextFrame();
	return b.roll(notation, { newStartPoint: true });
};
window.alea3dCombatClear = async () => {
	if (combatBox) await combatBox.clear();
};
//#endregion
//#region src/main.js?v=0.35.239
var TRANSPARENT_HIT_CAMERA = {
	head: {
		scale: 2.5,
		tx: -75,
		ty: 19
	},
	chest: {
		scale: 2.05,
		tx: -52.5,
		ty: -11.5
	},
	abdomen: {
		scale: 2,
		tx: -50,
		ty: -40
	},
	right_arm: {
		scale: 1.9,
		tx: -5,
		ty: -20
	},
	left_arm: {
		scale: 1.9,
		tx: -85,
		ty: -20
	},
	right_leg: {
		scale: 1.55,
		tx: -12,
		ty: -59
	},
	left_leg: {
		scale: 1.55,
		tx: -43,
		ty: -59
	}
};
var transparentHitMaskSeq = 0;
function transparentHitEscAttr(value) {
	return String(value ?? "").replace(/[&<>"']/g, (char) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;"
	})[char]);
}
function combatLegacyHitLocationFigureHtml(hitLocation) {
	const active = String(hitLocation?.key || "");
	const model = window.ALEA_HIT_BODY_MODEL?.src || "";
	const data = window.ALEA_HIT_BODY_ZONES || null;
	const zone = data?.zones?.[active];
	const outline = String(data?.outline || "");
	const viewBox = String(data?.viewBox || "0 0 1024 1536");
	const camera = TRANSPARENT_HIT_CAMERA[active] || {
		scale: 1,
		tx: 0,
		ty: 0
	};
	if (!model || !zone || !outline) return "<div class=\"combat-hit-model-stage\"><div class=\"combat-hit-model-missing\">Kroppsmodell eller träffzon saknas</div></div>";
	const clipId = "combatHitTransparent_" + ++transparentHitMaskSeq + "_clip";
	const zonePaths = (zone.paths || []).map((d) => "<path d=\"" + d + "\"/>").join("");
	return "<div class=\"combat-hit-model-stage\"><div class=\"combat-hit-camera\" style=\"" + ("--hit-scale:" + camera.scale + ";--hit-tx:" + camera.tx + "%;--hit-ty:" + camera.ty + "%") + "\"><svg class=\"combat-hit-model-overlay\" viewBox=\"" + transparentHitEscAttr(viewBox) + "\" preserveAspectRatio=\"xMidYMid meet\" role=\"img\" aria-label=\"Träffområde " + transparentHitEscAttr(hitLocation?.label || "") + "\"><defs><clipPath id=\"" + clipId + "\" clipPathUnits=\"userSpaceOnUse\"><path d=\"" + outline + "\"/></clipPath></defs><image class=\"combat-hit-model-image-svg\" href=\"" + model + "\" x=\"0\" y=\"0\" width=\"100%\" height=\"100%\" preserveAspectRatio=\"xMidYMid meet\" clip-path=\"url(#" + clipId + ")\" aria-hidden=\"true\"/><g class=\"combat-hit-zone-fill\" clip-path=\"url(#" + clipId + ")\">" + zonePaths + "</g></svg></div></div>";
}
window.combatHitLocationFigureHtml = function(hitLocation) {
	const legacy = combatLegacyHitLocationFigureHtml(hitLocation);
	const part = String(hitLocation?.key || "");
	if (![
		"head",
		"chest",
		"abdomen",
		"left_arm",
		"right_arm",
		"left_leg",
		"right_leg"
	].includes(part)) return legacy;
	const camera = TRANSPARENT_HIT_CAMERA[part] || {
		scale: 1,
		tx: 0,
		ty: 0
	};
	const cameraStyle = "--hit-scale:" + camera.scale + ";--hit-tx:" + camera.tx + "%;--hit-ty:" + camera.ty + "%";
	const race = String(hitLocation?.race || "Människa");
	const gender = String(hitLocation?.gender || "Man");
	return "<div class=\"combat-hit-image-switch\" style=\"" + cameraStyle + "\">" + legacy + "<img class=\"combat-hit-art-image\" data-hit-part=\"" + transparentHitEscAttr(part) + "\" data-hit-race=\"" + transparentHitEscAttr(race) + "\" data-hit-gender=\"" + transparentHitEscAttr(gender) + "\" alt=\"\" aria-hidden=\"true\" decoding=\"async\"></div>";
};
window.combatHitLocationResultHtml = function() {
	return "";
};
window.combatHitLocationCameraHtml = function(hitLocation) {
	if (!hitLocation?.label) return "";
	return "<aside class=\"combat-attack-hit-camera\" aria-label=\"Träffkamera\"><div class=\"combat-hit-figure-wrap\">" + window.combatHitLocationFigureHtml(hitLocation) + "</div><div class=\"combat-hit-location-label\">" + transparentHitEscAttr(hitLocation.label) + "</div></aside>";
};
window.combatHitLocationCameraHtml = function(hitLocation) {
	if (!hitLocation?.label) return "";
	return "<aside class=\"combat-attack-hit-camera\" aria-label=\"Träffkamera\"><div class=\"combat-hit-figure-wrap\">" + window.combatHitLocationFigureHtml(hitLocation) + "</div><div class=\"combat-hit-location-label\">" + transparentHitEscAttr(hitLocation.label) + "</div></aside>";
};
window.combatAttackResultHtml = function(action) {
	if (!action || action.action_type !== "attack" || !action.result?.outcome) return "";
	const result = action.result;
	const outcome = result.outcome;
	const full = result.full_damage === true;
	const meta = window.combatOutcomeMeta(outcome);
	const hasHit = !!result.hit_location?.label;
	return "<div class=\"combat-attack-result " + transparentHitEscAttr(outcome) + (hasHit ? " has-hit-camera" : "") + "\"><div class=\"combat-attack-result-main\"><div class=\"combat-attack-result-heading outcome-only\"><b><i class=\"combat-result-icon\" aria-hidden=\"true\">" + meta.icon + "</i>" + transparentHitEscAttr(meta.label) + "</b></div>" + (full ? "<div class=\"combat-full-damage-inline\">FULL SKADA</div>" : "") + "<div class=\"combat-attack-result-rolls\"><span>T20 <b>" + result.roll + "</b> mot FV <b>" + result.fv + "</b></span>" + (result.confirmation_roll != null ? "<span>Kontrollslag <b>" + result.confirmation_roll + "</b></span>" : "") + "</div>" + window.combatHitLocationResultHtml(result.hit_location) + (result.erf && (result.erf.awarded > 0 || !result.erf.locked) ? "<div class=\"combat-erf-result " + (result.erf.awarded > 0 ? "gained" : "locked") + "\">" + (result.erf.awarded > 0 ? "<b>+" + result.erf.awarded + " ERF</b>" + (result.erf.erf_roll != null ? " · 1T3 " + result.erf.erf_roll + " + 1" : "") : transparentHitEscAttr(result.erf.message || "Ingen ny ERF")) + "</div>" : "") + window.combatFumbleResultHtml(result) + window.combatParryResultHtml(result) + window.combatDamageResultHtml(result.damage) + "</div>" + window.combatHitLocationCameraHtml(result.hit_location) + "</div>";
};
var COMBAT_UNDO_CURRENT_KEY = "turn_undo_current";
var COMBAT_UNDO_LAST_KEY = "turn_undo_last";
var combatUndoCapturePromise = null;
var combatUndoTransitioning = false;
var combatUndoRestoring = false;
function combatUndoClone(value) {
	if (value == null) return value;
	try {
		return structuredClone(value);
	} catch (_error) {}
	return JSON.parse(JSON.stringify(value));
}
function combatUndoSettings() {
	return (typeof activeCombat !== "undefined" && activeCombat?.settings && typeof activeCombat.settings === "object" ? combatUndoClone(activeCombat.settings) : {}) || {};
}
function combatUndoCombatantSnapshot(row) {
	return {
		id: row.id,
		q: row.q,
		r: row.r,
		flying: row.flying,
		visible_to_players: row.visible_to_players,
		current_kp: row.current_kp,
		current_psy: row.current_psy,
		movement_remaining: row.movement_remaining,
		status: row.status,
		action_plan: combatUndoClone(row.action_plan || []),
		state: combatUndoClone(row.state || {})
	};
}
function combatUndoActionSnapshot(row) {
	return {
		id: row.id,
		combat_id: row.combat_id,
		campaign_id: row.campaign_id,
		combatant_id: row.combatant_id,
		round_number: row.round_number,
		phase: row.phase,
		action_type: row.action_type,
		slot_key: row.slot_key || "",
		source_data: combatUndoClone(row.source_data || {}),
		target_combatant_id: row.target_combatant_id || null,
		status: row.status,
		sequence: Number(row.sequence) || 0,
		result: combatUndoClone(row.result || {}),
		player_visible: row.player_visible !== false,
		created_by: row.created_by || null
	};
}
function combatUndoBuildSnapshot() {
	if (typeof activeCombat === "undefined" || !activeCombat?.id || !activeCombat.active_actor_id) return null;
	const actor = (typeof combatants !== "undefined" ? combatants : []).find((row) => String(row.id) === String(activeCombat.active_actor_id));
	const maxLogId = (Array.isArray(typeof combatLogRows !== "undefined" ? combatLogRows : null) ? combatLogRows : []).reduce((max, row) => Math.max(max, Number(row?.id) || 0), 0);
	return {
		version: 2,
		turn_start: true,
		captured_at: (/* @__PURE__ */ new Date()).toISOString(),
		combat_id: activeCombat.id,
		actor_id: activeCombat.active_actor_id,
		actor_name: actor?.name_snapshot || "Okänd",
		round_number: Number(activeCombat.round_number) || 1,
		phase: activeCombat.phase || "movement",
		active_actor_id: activeCombat.active_actor_id,
		active_responder_id: activeCombat.active_responder_id || null,
		initiative: combatUndoClone(activeCombat.initiative || {}),
		combatants: (Array.isArray(typeof combatants !== "undefined" ? combatants : null) ? combatants : []).map(combatUndoCombatantSnapshot),
		actions: (Array.isArray(typeof combatActions !== "undefined" ? combatActions : null) ? combatActions : []).map(combatUndoActionSnapshot),
		area_effects: (Array.isArray(typeof combatAreaEffects !== "undefined" ? combatAreaEffects : null) ? combatAreaEffects : []).map((row) => ({
			id: row.id,
			center_q: row.center_q,
			center_r: row.center_r,
			radius: row.radius,
			applied_round: row.applied_round,
			expires_round: row.expires_round,
			status: row.status,
			parameters: combatUndoClone(row.parameters || {}),
			source_combatant_id: row.source_combatant_id || null
		})),
		log_max_id: maxLogId
	};
}
async function combatUndoPersistSettings(patch) {
	if (typeof activeCombat === "undefined" || !activeCombat?.id) return null;
	const settings = {
		...combatUndoSettings(),
		...combatUndoClone(patch)
	};
	activeCombat.settings = settings;
	await dbJson("combat_instances?id=eq." + encodeURIComponent(activeCombat.id), {
		method: "PATCH",
		headers: { "Prefer": "return=minimal" },
		body: JSON.stringify({
			settings,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		})
	});
	return settings;
}
function combatUndoSnapshotMatchesActiveTurn(snapshot) {
	if (!snapshot || snapshot.turn_start !== true) return false;
	if (typeof activeCombat === "undefined" || !activeCombat?.id || !activeCombat.active_actor_id) return false;
	if (String(snapshot.combat_id) !== String(activeCombat.id)) return false;
	if (String(snapshot.actor_id) !== String(activeCombat.active_actor_id)) return false;
	if (Number(snapshot.round_number) !== Number(activeCombat.round_number)) return false;
	return true;
}
function combatUndoActiveTurnAlreadyStarted() {
	if (typeof activeCombat === "undefined" || !activeCombat?.active_actor_id) return false;
	const actorId = String(activeCombat.active_actor_id), round = Number(activeCombat.round_number) || 1;
	if ((Array.isArray(typeof combatActions !== "undefined" ? combatActions : null) ? combatActions : []).some((action) => String(action.combatant_id) === actorId && Number(action.round_number) === round && action.status !== "cancelled")) return true;
	const actor = (Array.isArray(typeof combatants !== "undefined" ? combatants : null) ? combatants : []).find((row) => String(row.id) === actorId);
	if (actor && typeof combatMovementMaximum === "function" && typeof combatMovementBudget === "function") {
		const max = Number(combatMovementMaximum(actor)) || 0;
		const left = Number(combatMovementBudget(actor)) || 0;
		if (max > 0 && left < max) return true;
	}
	return false;
}
async function combatUndoEnsureCurrentSnapshot() {
	if (combatUndoTransitioning || combatUndoRestoring) return null;
	if (typeof combatCanManage !== "function" || !combatCanManage()) return null;
	if (typeof activeCombat === "undefined" || !activeCombat?.id || activeCombat.status !== "active" || !activeCombat.active_actor_id) return null;
	const existing = combatUndoSettings()[COMBAT_UNDO_CURRENT_KEY];
	if (existing && combatUndoSnapshotMatchesActiveTurn(existing)) return existing;
	if (combatUndoActiveTurnAlreadyStarted()) return null;
	if (combatUndoCapturePromise) return combatUndoCapturePromise;
	const snapshot = combatUndoBuildSnapshot();
	if (!snapshot) return null;
	combatUndoCapturePromise = (async () => {
		const last = await dbJson("combat_area_events?combat_id=eq." + encodeURIComponent(snapshot.combat_id) + "&select=id&order=id.desc&limit=1");
		snapshot.area_event_max_id = Number(last?.[0]?.id) || 0;
		await combatUndoPersistSettings({ [COMBAT_UNDO_CURRENT_KEY]: snapshot });
		return snapshot;
	})().catch((error) => {
		console.warn("Kunde inte spara ångra-snapshot", error);
		return null;
	}).finally(() => {
		combatUndoCapturePromise = null;
		combatUndoInstallButton();
	});
	return combatUndoCapturePromise;
}
async function combatUndoPromoteCompleted(snapshot) {
	if (!snapshot || typeof activeCombat === "undefined" || !activeCombat?.id) return;
	await combatUndoPersistSettings({
		[COMBAT_UNDO_LAST_KEY]: snapshot,
		[COMBAT_UNDO_CURRENT_KEY]: null
	});
}
function combatUndoInstallButton() {
	const topbar = document.querySelector("#combatPage .combat-topbar");
	if (!topbar) return;
	topbar.querySelector(".combat-undo-row")?.remove();
	const button = topbar.querySelector(".combat-turn-undo-btn");
	if (!button) return;
	if (!(typeof combatCanManage === "function" && combatCanManage())) {
		button.hidden = true;
		return;
	}
	button.hidden = false;
	const last = typeof activeCombat !== "undefined" && activeCombat?.settings && typeof activeCombat.settings === "object" ? activeCombat.settings[COMBAT_UNDO_LAST_KEY] : null;
	const disabled = !last || combatUndoRestoring;
	const label = last?.actor_name ? "Ångra senaste drag · " + last.actor_name : "Ångra senaste drag";
	if (button.disabled !== disabled) button.disabled = disabled;
	if (button.title !== label) button.title = label;
	if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
}
window.combatUndoBeforeActorAction = async function() {
	return combatUndoEnsureCurrentSnapshot();
};
window.combatUndoAfterTurnAdvanced = async function(snapshot) {
	combatUndoTransitioning = true;
	try {
		if (snapshot && combatUndoSnapshotMatchesActiveTurn(snapshot) === false) {}
		if (snapshot) try {
			await combatUndoPromoteCompleted(snapshot);
		} catch (error) {
			console.warn("Kunde inte markera senaste drag för ångra", error);
		}
		else if (combatUndoSettings()[COMBAT_UNDO_CURRENT_KEY]) await combatUndoPersistSettings({ [COMBAT_UNDO_CURRENT_KEY]: null });
	} finally {
		combatUndoTransitioning = false;
	}
	await combatUndoEnsureCurrentSnapshot();
	combatUndoInstallButton();
};
window.undoLastCombatTurn = async function(event) {
	event?.stopPropagation?.();
	if (combatUndoRestoring || typeof combatCanManage !== "function" || !combatCanManage()) return;
	if (typeof activeCombat === "undefined" || !activeCombat?.id) return;
	const snapshot = combatUndoSettings()[COMBAT_UNDO_LAST_KEY];
	if (!snapshot || String(snapshot.combat_id) !== String(activeCombat.id)) return;
	if (combatUndoActiveTurnAlreadyStarted()) {
		alert("Du kan inte ångra föregående drag efter att nästa kombatant börjat agera.");
		return;
	}
	const actorName = snapshot.actor_name || "senaste kombatanten";
	if (!window.confirm("Ångra hela senaste draget för " + actorName + "?")) return;
	combatUndoRestoring = true;
	combatUndoInstallButton();
	const combatId = activeCombat.id, cid = encodeURIComponent(combatId);
	try {
		const currentActions = await dbJson("combat_actions?combat_id=eq." + cid + "&select=id,round_number");
		const baselineActions = new Map((snapshot.actions || []).map((row) => [String(row.id), row]));
		const currentIds = new Set((currentActions || []).map((row) => String(row.id)));
		const removals = (currentActions || []).filter((row) => {
			const round = Number(row.round_number) || 0;
			return round > Number(snapshot.round_number) || round === Number(snapshot.round_number) && !baselineActions.has(String(row.id));
		});
		await Promise.all(removals.map((row) => dbJson("combat_actions?id=eq." + encodeURIComponent(row.id), {
			method: "DELETE",
			headers: { "Prefer": "return=minimal" }
		})));
		for (const action of snapshot.actions || []) {
			const body = {
				phase: action.phase,
				action_type: action.action_type,
				slot_key: action.slot_key || "",
				source_data: action.source_data || {},
				target_combatant_id: action.target_combatant_id || null,
				status: action.status,
				sequence: Number(action.sequence) || 0,
				result: action.result || {},
				player_visible: action.player_visible !== false,
				updated_at: (/* @__PURE__ */ new Date()).toISOString()
			};
			if (currentIds.has(String(action.id))) await dbJson("combat_actions?id=eq." + encodeURIComponent(action.id), {
				method: "PATCH",
				headers: { "Prefer": "return=minimal" },
				body: JSON.stringify(body)
			});
			else await dbJson("combat_actions", {
				method: "POST",
				headers: { "Prefer": "return=minimal" },
				body: JSON.stringify({
					id: action.id,
					combat_id: action.combat_id,
					campaign_id: action.campaign_id,
					combatant_id: action.combatant_id,
					round_number: action.round_number,
					...body,
					created_by: action.created_by || null
				})
			});
		}
		await Promise.all((snapshot.combatants || []).map((row) => dbJson("rpc/haj_restore_combatant", {
			method: "POST",
			headers: { "Prefer": "return=representation" },
			body: JSON.stringify({
				p_combatant_id: row.id,
				p_snapshot: row
			})
		})));
		if (Array.isArray(snapshot.area_effects)) {
			const currentAreas = await dbJson("combat_area_effects?combat_id=eq." + cid + "&select=id");
			const originalById = new Map(snapshot.area_effects.map((row) => [String(row.id), row]));
			await Promise.all((currentAreas || []).filter((row) => !originalById.has(String(row.id))).map((row) => dbJson("combat_area_effects?id=eq." + encodeURIComponent(row.id) + "&combat_id=eq." + cid, {
				method: "DELETE",
				headers: { "Prefer": "return=minimal" }
			})));
			await Promise.all(snapshot.area_effects.map((row) => dbJson("combat_area_effects?id=eq." + encodeURIComponent(row.id) + "&combat_id=eq." + cid, {
				method: "PATCH",
				headers: { "Prefer": "return=minimal" },
				body: JSON.stringify({
					center_q: row.center_q,
					center_r: row.center_r,
					radius: row.radius,
					applied_round: row.applied_round,
					expires_round: row.expires_round,
					source_combatant_id: row.source_combatant_id,
					status: row.status,
					parameters: row.parameters || {},
					updated_at: (/* @__PURE__ */ new Date()).toISOString()
				})
			})));
		}
		if (Number.isSafeInteger(snapshot.area_event_max_id) && snapshot.area_event_max_id >= 0) await dbJson("combat_area_events?combat_id=eq." + cid + "&id=gt." + snapshot.area_event_max_id, {
			method: "DELETE",
			headers: { "Prefer": "return=minimal" }
		});
		const logMax = Math.max(0, Number(snapshot.log_max_id) || 0);
		await dbJson("combat_log?combat_id=eq." + cid + "&id=gt." + logMax, {
			method: "DELETE",
			headers: { "Prefer": "return=minimal" }
		});
		const restoredSettings = {
			...combatUndoSettings(),
			[COMBAT_UNDO_LAST_KEY]: null,
			[COMBAT_UNDO_CURRENT_KEY]: snapshot
		};
		await dbJson("combat_instances?id=eq." + cid, {
			method: "PATCH",
			headers: { "Prefer": "return=minimal" },
			body: JSON.stringify({
				active_actor_id: snapshot.active_actor_id || snapshot.actor_id,
				active_responder_id: snapshot.active_responder_id || null,
				round_number: Number(snapshot.round_number) || 1,
				phase: snapshot.phase || "movement",
				initiative: snapshot.initiative || {},
				settings: restoredSettings,
				updated_at: (/* @__PURE__ */ new Date()).toISOString()
			})
		});
		await dbJson("combat_log", {
			method: "POST",
			headers: { "Prefer": "return=minimal" },
			body: JSON.stringify({
				combat_id: combatId,
				campaign_id: centralCampaignId,
				round_number: Number(snapshot.round_number) || 1,
				phase: snapshot.phase || "movement",
				actor_id: snapshot.actor_id || null,
				target_id: null,
				event_type: "turn_undo",
				message: "SL ångrade " + actorName + "s senaste drag",
				details: {
					undone_actor_id: snapshot.actor_id,
					captured_at: snapshot.captured_at
				},
				player_visible: true
			})
		});
		await loadActiveCombat(combatId);
	} catch (error) {
		console.error("Kunde inte ångra senaste draget", error);
		alert("Kunde inte ångra senaste draget: " + (error?.message || error));
	} finally {
		combatUndoRestoring = false;
		combatUndoInstallButton();
	}
};
var combatUndoBody = document.getElementById("combatBody");
if (combatUndoBody) {
	new MutationObserver(() => {
		combatUndoInstallButton();
		queueMicrotask(() => combatUndoEnsureCurrentSnapshot());
	}).observe(combatUndoBody, { childList: true });
	combatUndoInstallButton();
	queueMicrotask(() => combatUndoEnsureCurrentSnapshot());
}
window.gimliMountAdmin?.();
window.bilboMountLibrary?.();
//#endregion
//#region features/journal/realtime.js?v=0.35.33
var JOURNAL_SIGNAL_TABLE = "campaign_journal_entries";
var UUID$1 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function journalSignalConfig(campaign) {
	if (!UUID$1.test(String(campaign || ""))) throw Error("Ogiltigt kampanj-ID.");
	return {
		event: "INSERT",
		schema: "public",
		table: JOURNAL_SIGNAL_TABLE,
		filter: "campaign_id=eq." + campaign
	};
}
function createJournalRealtime({ getCampaign, getToken, isAuthenticated, supabaseUrl, publishableKey, onRefresh = () => {}, onStatus = () => {}, makeSocket = (url) => new WebSocket(url), clock = () => Date.now(), timers = {
	setInterval: (...args) => globalThis.setInterval(...args),
	clearInterval: (id) => globalThis.clearInterval(id)
} }) {
	const state = {
		started: false,
		connected: false,
		connecting: false,
		scope: "",
		socket: null,
		serial: 0,
		ref: 0,
		joinRef: null,
		sessionToken: "",
		revision: -1,
		retryMs: 1e3,
		nextAttempt: 0,
		joinStarted: 0,
		heartbeat: null,
		lifecycle: null,
		lastReconcile: 0,
		lastFallback: 0,
		status: "Vilande"
	};
	const scope = () => String(getCampaign() || "");
	const authorized = () => Boolean(isAuthenticated() && scope() && getToken());
	const topic = (campaign) => "realtime:journal-sync:" + campaign;
	function emitStatus(label) {
		state.status = label;
		try {
			onStatus(label, state.connected);
		} catch (_) {}
	}
	function requestRefresh() {
		if (!authorized()) return;
		state.lastReconcile = clock();
		try {
			const result = onRefresh();
			if (result?.catch) result.catch((error) => console.warn("Kartsynk misslyckades", error));
		} catch (error) {
			console.warn("Kartsynk misslyckades", error);
		}
	}
	function send(name, event, payload = {}, joinRef = null) {
		if (!state.socket || state.socket.readyState !== 1) return null;
		const ref = String(++state.ref);
		state.socket.send(JSON.stringify({
			topic: name,
			event,
			payload,
			ref,
			join_ref: joinRef
		}));
		return ref;
	}
	function closeSocket() {
		state.serial++;
		state.connected = false;
		state.connecting = false;
		if (state.heartbeat) {
			timers.clearInterval(state.heartbeat);
			state.heartbeat = null;
		}
		const ws = state.socket;
		state.socket = null;
		if (ws) {
			ws.onopen = null;
			ws.onmessage = null;
			ws.onerror = null;
			ws.onclose = null;
			try {
				ws.close(1e3, "Journal sync reset");
			} catch (_) {}
		}
		state.joinRef = null;
		state.joinStarted = 0;
		state.sessionToken = "";
	}
	function reset() {
		closeSocket();
		state.scope = "";
		state.revision = -1;
		state.retryMs = 1e3;
		state.nextAttempt = 0;
		state.lastReconcile = 0;
		state.lastFallback = 0;
		emitStatus("Vilande");
	}
	function reconnect() {
		closeSocket();
		if (!authorized()) {
			emitStatus("Vilande");
			return;
		}
		state.nextAttempt = clock() + state.retryMs;
		state.retryMs = Math.min(3e4, state.retryMs * 2);
		emitStatus("Reservsynk · återansluter");
	}
	function applySignal(row) {
		if (!state.connected || !authorized() || state.scope !== scope() || row?.campaign_id !== state.scope) return false;
		if (typeof row.id !== "string") return false;
		requestRefresh();
		return true;
	}
	function onFrame(event, serial) {
		if (serial !== state.serial || !authorized() || state.scope !== scope()) return;
		let frame;
		try {
			frame = JSON.parse(event.data);
		} catch (_) {
			return;
		}
		if (!frame || Array.isArray(frame) || typeof frame !== "object") return;
		if (frame.topic === topic(state.scope) && frame.event === "phx_reply" && frame.ref === state.joinRef) {
			if (frame.payload?.status === "ok" && Array.isArray(frame.payload?.response?.postgres_changes) && frame.payload.response.postgres_changes.length) {
				state.connected = true;
				state.connecting = false;
				state.retryMs = 1e3;
				state.revision = -1;
				emitStatus("Ansluten · realtid");
				requestRefresh();
			} else reconnect();
			return;
		}
		if (frame.topic === topic(state.scope) && frame.event === "postgres_changes") {
			const data = frame.payload?.data;
			if (data?.schema === "public" && data?.table === "campaign_journal_entries" && data.type === "INSERT") applySignal(data.record);
		} else if (frame.topic === topic(state.scope) && (frame.event === "phx_error" || frame.event === "phx_close")) reconnect();
	}
	function connect() {
		if (!state.started || !authorized() || state.socket || state.connecting) return false;
		const campaign = scope(), token = getToken();
		let url, config;
		try {
			url = galadrielSocketUrl(supabaseUrl, publishableKey);
			config = journalSignalConfig(campaign);
		} catch (_) {
			emitStatus("Reservsynk · Realtime saknas");
			return false;
		}
		let ws;
		try {
			ws = makeSocket(url);
		} catch (_) {
			reconnect();
			return false;
		}
		state.socket = ws;
		state.scope = campaign;
		state.sessionToken = token;
		state.connected = false;
		state.connecting = true;
		state.joinStarted = clock();
		state.lastFallback = clock();
		const serial = ++state.serial;
		emitStatus("Ansluter kartsynk…");
		ws.onopen = () => {
			if (serial !== state.serial || !authorized() || state.scope !== scope()) return;
			state.joinRef = send(topic(campaign), "phx_join", {
				config: {
					broadcast: {
						ack: false,
						self: false
					},
					presence: { enabled: false },
					postgres_changes: [config],
					private: false
				},
				access_token: token
			});
			if (state.heartbeat) timers.clearInterval(state.heartbeat);
			state.heartbeat = timers.setInterval(() => {
				if (serial !== state.serial || !authorized()) {
					reconnect();
					return;
				}
				const latest = getToken();
				if (latest && latest !== state.sessionToken) {
					state.sessionToken = latest;
					send(topic(campaign), "access_token", { access_token: latest }, state.joinRef);
				}
				send("phoenix", "heartbeat", {}, null);
			}, 2e4);
		};
		ws.onmessage = (event) => onFrame(event, serial);
		ws.onerror = () => {
			if (serial === state.serial) emitStatus("Nätverksfel · reservsynk");
		};
		ws.onclose = () => {
			if (serial === state.serial) reconnect();
		};
		return true;
	}
	function tick() {
		if (!state.started) return;
		if (!authorized()) {
			if (state.scope || state.socket || state.connected) reset();
			return;
		}
		if (state.scope && state.scope !== scope()) reset();
		if (state.connecting && state.joinStarted && clock() - state.joinStarted >= 15e3) reconnect();
		if (!state.socket && clock() >= state.nextAttempt) connect();
		const now = clock();
		if (!state.connected) {
			if (now - state.lastFallback >= 15e3) {
				state.lastFallback = now;
				requestRefresh();
			}
		} else if (now - state.lastReconcile >= 6e4) requestRefresh();
	}
	function start() {
		if (state.started) return;
		state.started = true;
		tick();
		state.lifecycle = timers.setInterval(tick, 5e3);
	}
	function stop() {
		state.started = false;
		if (state.lifecycle) {
			timers.clearInterval(state.lifecycle);
			state.lifecycle = null;
		}
		reset();
	}
	return {
		state,
		start,
		stop,
		tick,
		reconcile: requestRefresh,
		applySignal,
		connected: () => state.connected,
		status: () => state.status
	};
}
//#endregion
//#region features/journal/journal.js?v=0.35.239
var jGet = (id) => document.getElementById(id);
var jEsc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
	"&": "&amp;",
	"<": "&lt;",
	">": "&gt;",
	"\"": "&quot;",
	"'": "&#39;"
})[c]);
var jKind = {
	skill: ["🎲", "Färdighet"],
	spell: ["✨", "Besvärjelse"],
	dice: ["🎲", "Tärning"],
	combat: ["⚔", "Strid"],
	day: ["📅", "Ny dag"],
	note: ["📜", "Journal"]
};
var jOutcome = {
	success: "Lyckat",
	fail: "Misslyckat",
	special: "Särskilt",
	perfect: "Perfekt",
	fumble: "Fummel"
};
var jCampaign = () => String(centralCampaignId || "");
var jAuth = () => !!(supabaseSession?.access_token && activeUser() && jCampaign());
var jGM = () => !!(activeUser()?.admin || centralCampaignRole === "gm");
var jState = {
	id: "",
	rows: [],
	limit: 150,
	busy: false,
	queued: false,
	last: 0,
	visible: false,
	previous: "home",
	error: "",
	openRowId: ""
};
var jTime = (v) => {
	try {
		return new Intl.DateTimeFormat("sv-SE", {
			dateStyle: "short",
			timeStyle: "short"
		}).format(new Date(v));
	} catch (_) {
		return "";
	}
};
function jRow(r, feed = false) {
	const type = jKind[r.event_type] || ["•", "Händelse"], out = jOutcome[r.outcome] || r.outcome;
	const id = String(r.id || ""), title = jEsc(r.title || "Händelse"), date = jEsc(jTime(r.created_at));
	const expanded = !feed && jState.openRowId === id;
	const target = feed ? "data-journal-open" : "data-journal-toggle";
	const triggerLabel = (feed ? "Öppna i journalen: " : "Visa eller dölj: ") + title;
	return "<article class=\"journal-row" + (feed ? " journal-row-feed" : "") + (expanded ? " is-expanded" : "") + "\" data-journal-row-id=\"" + jEsc(id) + "\"><button type=\"button\" class=\"journal-row-trigger\" " + target + "=\"" + jEsc(id) + "\" aria-label=\"" + triggerLabel + "\"" + (feed ? "" : " aria-expanded=\"" + expanded + "\" aria-controls=\"journal-detail-" + jEsc(id) + "\"") + "><span class=\"journal-row-icon\" aria-hidden=\"true\">" + type[0] + "</span><span class=\"journal-row-main\"><span class=\"journal-row-top\"><strong>" + title + "</strong>" + (r.actor_name ? "<span class=\"journal-row-actor\">" + jEsc(r.actor_name) + "</span>" : "") + "</span></span>" + (out ? "<span class=\"journal-outcome\">" + jEsc(out) + "</span>" : "") + (!r.player_visible ? "<span class=\"journal-private\">Endast SL</span>" : "") + "<time datetime=\"" + jEsc(r.created_at || "") + "\">" + date + "</time><span class=\"journal-row-arrow\" aria-hidden=\"true\">" + (feed ? "›" : expanded ? "▴" : "▾") + "</span></button>" + (feed ? "" : "<div id=\"journal-detail-" + jEsc(id) + "\" class=\"journal-row-details\"" + (expanded ? "" : " hidden") + "><p>" + jEsc(r.message || "Ingen ytterligare information.") + "</p><div class=\"journal-row-details-meta\"><span>" + jEsc(type[1]) + "</span>" + (r.actor_name ? "<span>" + jEsc(r.actor_name) + "</span>" : "") + (out ? "<span>" + jEsc(out) + "</span>" : "") + "<time datetime=\"" + jEsc(r.created_at || "") + "\">" + date + "</time></div></div>") + "</article>";
}
var journalSync;
function jRender() {
	jGet("journalFeed")?.classList.toggle("hidden", !jAuth());
	if (!jAuth()) return;
	jGet("journalLatest").innerHTML = jState.rows.length ? jState.rows.slice(0, 8).map((r) => jRow(r, true)).join("") : "<div class=\"journal-empty\">Inga händelser ännu.</div>";
	const term = jGet("journalSearch").value.toLocaleLowerCase("sv").trim(), kind = jGet("journalType").value;
	const filtered = jState.rows.filter((r) => (!kind || r.event_type === kind) && (!term || [
		r.title,
		r.message,
		r.actor_name,
		r.outcome
	].join(" ").toLocaleLowerCase("sv").includes(term)));
	jGet("journalAll").innerHTML = filtered.length ? filtered.map((r) => jRow(r, false)).join("") : "<div class=\"journal-empty\">" + jEsc(jState.error || "Inga händelser matchar sökningen.") + "</div>";
	jGet("journalMore").classList.toggle("hidden", jState.rows.length < jState.limit);
	jGet("journalNotes").classList.toggle("hidden", !jGM());
	const online = journalSync?.connected();
	jGet("journalFeedStatus").textContent = online ? "● Realtid" : "↻ Reservsynk";
	jGet("journalConnection").textContent = online ? "● Realtid ansluten" : "↻ Synkroniserar";
}
async function jRefresh() {
	if (!jAuth()) return;
	const id = jCampaign();
	if (id !== jState.id) {
		jState.id = id;
		jState.rows = [];
		jState.limit = 150;
		jState.error = "";
		jState.openRowId = "";
		jRender();
	}
	if (jState.busy) {
		jState.queued = true;
		return;
	}
	jState.busy = true;
	try {
		const rows = await dbJson("campaign_journal_entries?campaign_id=eq." + encodeURIComponent(id) + "&select=id,event_type,title,message,actor_name,outcome,player_visible,created_at&order=created_at.desc,id.desc&limit=" + jState.limit);
		if (id === jCampaign() && Array.isArray(rows)) {
			jState.rows = rows;
			jState.error = "";
			jState.last = Date.now();
		}
	} catch (e) {
		jState.error = "Kunde inte läsa journalen: " + (e?.message || e);
		console.warn(jState.error);
	} finally {
		jState.busy = false;
		if (jCampaign() === id) jRender();
		if (jState.queued) {
			jState.queued = false;
			jRefresh();
		}
	}
}
async function jRecord(ev) {
	if (!jAuth() || !ev || ![
		"skill",
		"spell",
		"dice",
		"note"
	].includes(ev.event_type)) return;
	const data = {
		campaign_id: jCampaign(),
		event_type: ev.event_type,
		title: String(ev.title || "Händelse").slice(0, 180),
		message: String(ev.message || "").slice(0, 2e3),
		actor_name: String(ev.actor_name || "").slice(0, 160),
		outcome: String(ev.outcome || "").slice(0, 50),
		player_visible: ev.player_visible !== false,
		details: ev.details && typeof ev.details === "object" ? ev.details : {}
	};
	await dbJson("campaign_journal_entries", {
		method: "POST",
		headers: { Prefer: "return=minimal" },
		body: JSON.stringify(data)
	});
	jRefresh();
}
function jOpen() {
	if (!jAuth()) return;
	if (!jState.visible) jState.previous = [...document.querySelectorAll("main > section")].find((el) => !el.classList.contains("hidden"))?.id || "home";
	jState.visible = true;
	document.querySelectorAll("main > section").forEach((el) => el.classList.add("hidden"));
	jGet("journalPage").classList.remove("hidden");
	jRefresh();
}
function jClose(restore = true) {
	if (!jState.visible) return;
	jState.visible = false;
	jGet("journalPage").classList.add("hidden");
	if (restore) (jGet(jState.previous) || jGet("home")).classList.remove("hidden");
}
async function jNote() {
	const input = jGet("journalNoteText"), status = jGet("journalNoteStatus"), btn = jGet("journalNoteSave"), message = input.value.trim();
	if (!jGM() || !message) return;
	btn.disabled = true;
	status.textContent = "";
	try {
		await jRecord({
			event_type: "note",
			title: "Spelledarens anteckning",
			message,
			actor_name: activeUser()?.name || "SL",
			player_visible: !jGet("journalNotePrivate").checked
		});
		input.value = "";
		status.textContent = "Sparat i journalen.";
	} catch (e) {
		status.textContent = "Kunde inte spara: " + (e?.message || e);
	} finally {
		btn.disabled = false;
	}
}
function jMount() {
	const main = document.querySelector("main"), nav = jGet("diceNavBtn");
	if (!main || !nav) return;
	nav.insertAdjacentHTML("beforebegin", "<button id=\"journalNavBtn\" class=\"btn journal-nav alea-nav-art\" type=\"button\" aria-current=\"false\" title=\"Kampanjjournal\" aria-label=\"Öppna kampanjjournalen\"><img class=\"alea-nav-asset alea-nav-asset--normal\" src=\"./assets/navigation/journal-normal.avif\" alt=\"\" aria-hidden=\"true\" width=\"104\" height=\"104\" decoding=\"async\"><img class=\"alea-nav-asset alea-nav-asset--active\" src=\"./assets/navigation/journal-active.avif\" alt=\"\" aria-hidden=\"true\" width=\"104\" height=\"104\" decoding=\"async\"></button>");
	main.insertAdjacentHTML("beforeend", "<section id=\"journalPage\" class=\"journal-page hidden\"><div class=\"journal-page-head\"><div><h2>📜 Kampanjjournal</h2><p>Alla sparade händelser från kampanjen.</p></div><button id=\"journalBack\" class=\"btn\" type=\"button\">← Tillbaka</button></div><div class=\"journal-toolbar\"><input id=\"journalSearch\" type=\"search\" placeholder=\"Sök i journalen…\" aria-label=\"Sök i journalen\"><select id=\"journalType\" aria-label=\"Filtrera\"><option value=\"\">Alla händelser</option><option value=\"skill\">Färdighet</option><option value=\"spell\">Besvärjelse</option><option value=\"dice\">Tärningsslag</option><option value=\"combat\">Strid</option><option value=\"day\">Dagskifte</option><option value=\"note\">Anteckning</option></select><span id=\"journalConnection\">Ansluter…</span></div><div id=\"journalNotes\" class=\"journal-notes hidden\"><h3>Spelledarens anteckning</h3><textarea id=\"journalNoteText\" rows=\"3\" maxlength=\"2000\" placeholder=\"Vad hände i berättelsen?\"></textarea><div class=\"journal-note-actions\"><label><input id=\"journalNotePrivate\" type=\"checkbox\"> Endast SL</label><button class=\"btn primary\" id=\"journalNoteSave\" type=\"button\">Spara i journalen</button></div><p id=\"journalNoteStatus\" aria-live=\"polite\"></p></div><div id=\"journalAll\" class=\"journal-rows\"></div><button id=\"journalMore\" class=\"btn hidden\" type=\"button\">Visa äldre händelser</button></section><aside id=\"journalFeed\" class=\"journal-feed hidden\"><div class=\"journal-feed-head\"><div><h3>Senaste händelser</h3><span id=\"journalFeedStatus\">Synkar…</span></div><button id=\"journalFeedOpen\" class=\"btn\" type=\"button\">Visa journalen →</button></div><div id=\"journalLatest\" class=\"journal-feed-rows\" aria-live=\"polite\"></div></aside>");
	journalSync = createJournalRealtime({
		getCampaign: jCampaign,
		getToken: () => supabaseSession?.access_token || "",
		isAuthenticated: jAuth,
		supabaseUrl: SUPABASE_URL,
		publishableKey: SUPABASE_KEY,
		onRefresh: jRefresh,
		onStatus: jRender
	});
	jGet("journalNavBtn").addEventListener("click", jOpen);
	jGet("journalFeedOpen").addEventListener("click", jOpen);
	jGet("journalLatest").addEventListener("click", (event) => {
		const button = event.target.closest("button[data-journal-open]");
		if (!button || !jAuth() || jState.id !== jCampaign()) return;
		const id = button.dataset.journalOpen;
		if (!jState.rows.some((row) => String(row.id) === id)) return;
		jState.openRowId = id;
		jGet("journalSearch").value = "";
		jGet("journalType").value = "";
		jOpen();
		jRender();
		requestAnimationFrame(() => {
			const row = [...jGet("journalAll").querySelectorAll("[data-journal-row-id]")].find((el) => el.dataset.journalRowId === id);
			row?.scrollIntoView({ block: "center" });
			row?.querySelector(".journal-row-trigger")?.focus({ preventScroll: true });
		});
	});
	jGet("journalAll").addEventListener("click", (event) => {
		const button = event.target.closest("button[data-journal-toggle]");
		if (!button || !jAuth() || jState.id !== jCampaign()) return;
		const id = button.dataset.journalToggle;
		if (!jState.rows.some((row) => String(row.id) === id)) return;
		jState.openRowId = jState.openRowId === id ? "" : id;
		jRender();
		[...jGet("journalAll").querySelectorAll("button[data-journal-toggle]")].find((el) => el.dataset.journalToggle === id)?.focus({ preventScroll: true });
	});
	jGet("journalBack").addEventListener("click", () => jClose(true));
	jGet("journalSearch").addEventListener("input", jRender);
	jGet("journalType").addEventListener("change", jRender);
	jGet("journalNoteSave").addEventListener("click", jNote);
	jGet("journalMore").addEventListener("click", () => {
		jState.limit += 150;
		jRefresh();
	});
	document.querySelector("header").addEventListener("click", (e) => {
		if (jState.visible && e.target.closest("button") && !e.target.closest("#journalNavBtn")) jClose(false);
	}, true);
	journalSync.start();
	setInterval(() => {
		if (!jAuth()) {
			jState.id = "";
			jState.rows = [];
			jState.openRowId = "";
			return;
		}
		if (jCampaign() !== jState.id || Date.now() - jState.last > (journalSync.connected() ? 6e4 : 15e3)) jRefresh();
	}, 5e3);
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden && jAuth()) {
			journalSync.tick();
			jRefresh();
		}
	});
}
window.aleaJournalRecord = (ev) => jRecord(ev).catch((e) => console.warn("Journalpost misslyckades", e));
window.aleaJournalRefresh = jRefresh;
window.aleaJournalOpen = jOpen;
window.aleaJournalClose = jClose;
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", jMount, { once: true });
else jMount();
//#endregion
//#region features/day/realtime.js?v=0.35.34
var DAY_SIGNAL_TABLE = "campaign_day_state";
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function daySignalConfig(campaign) {
	if (!UUID.test(String(campaign || ""))) throw Error("Ogiltigt kampanj-ID.");
	return {
		event: "UPDATE",
		schema: "public",
		table: DAY_SIGNAL_TABLE,
		filter: "campaign_id=eq." + campaign
	};
}
function createDayRealtime({ getCampaign, getToken, isAuthenticated, supabaseUrl, publishableKey, onRefresh = () => {}, onStatus = () => {}, makeSocket = (url) => new WebSocket(url), clock = () => Date.now(), timers = {
	setInterval: (...args) => globalThis.setInterval(...args),
	clearInterval: (id) => globalThis.clearInterval(id)
} }) {
	const state = {
		started: false,
		connected: false,
		connecting: false,
		scope: "",
		socket: null,
		serial: 0,
		ref: 0,
		joinRef: null,
		sessionToken: "",
		revision: -1,
		retryMs: 1e3,
		nextAttempt: 0,
		joinStarted: 0,
		heartbeat: null,
		lifecycle: null,
		lastReconcile: 0,
		lastFallback: 0,
		status: "Vilande"
	};
	const scope = () => String(getCampaign() || "");
	const authorized = () => Boolean(isAuthenticated() && scope() && getToken());
	const topic = (campaign) => "realtime:day-sync:" + campaign;
	function emitStatus(label) {
		state.status = label;
		try {
			onStatus(label, state.connected);
		} catch (_) {}
	}
	function requestRefresh() {
		if (!authorized()) return;
		state.lastReconcile = clock();
		try {
			const result = onRefresh();
			if (result?.catch) result.catch((error) => console.warn("Tidsynk misslyckades", error));
		} catch (error) {
			console.warn("Tidsynk misslyckades", error);
		}
	}
	function send(name, event, payload = {}, joinRef = null) {
		if (!state.socket || state.socket.readyState !== 1) return null;
		const ref = String(++state.ref);
		state.socket.send(JSON.stringify({
			topic: name,
			event,
			payload,
			ref,
			join_ref: joinRef
		}));
		return ref;
	}
	function closeSocket() {
		state.serial++;
		state.connected = false;
		state.connecting = false;
		if (state.heartbeat) {
			timers.clearInterval(state.heartbeat);
			state.heartbeat = null;
		}
		const ws = state.socket;
		state.socket = null;
		if (ws) {
			ws.onopen = null;
			ws.onmessage = null;
			ws.onerror = null;
			ws.onclose = null;
			try {
				ws.close(1e3, "Day sync reset");
			} catch (_) {}
		}
		state.joinRef = null;
		state.joinStarted = 0;
		state.sessionToken = "";
	}
	function reset() {
		closeSocket();
		state.scope = "";
		state.revision = -1;
		state.retryMs = 1e3;
		state.nextAttempt = 0;
		state.lastReconcile = 0;
		state.lastFallback = 0;
		emitStatus("Vilande");
	}
	function reconnect() {
		closeSocket();
		if (!authorized()) {
			emitStatus("Vilande");
			return;
		}
		state.nextAttempt = clock() + state.retryMs;
		state.retryMs = Math.min(3e4, state.retryMs * 2);
		emitStatus("Reservsynk · återansluter");
	}
	function applySignal(row) {
		if (!state.connected || !authorized() || state.scope !== scope() || row?.campaign_id !== state.scope) return false;
		if (!row.campaign_id) return false;
		requestRefresh();
		return true;
	}
	function onFrame(event, serial) {
		if (serial !== state.serial || !authorized() || state.scope !== scope()) return;
		let frame;
		try {
			frame = JSON.parse(event.data);
		} catch (_) {
			return;
		}
		if (!frame || Array.isArray(frame) || typeof frame !== "object") return;
		if (frame.topic === topic(state.scope) && frame.event === "phx_reply" && frame.ref === state.joinRef) {
			if (frame.payload?.status === "ok" && Array.isArray(frame.payload?.response?.postgres_changes) && frame.payload.response.postgres_changes.length) {
				state.connected = true;
				state.connecting = false;
				state.retryMs = 1e3;
				state.revision = -1;
				emitStatus("Ansluten · realtid");
				requestRefresh();
			} else reconnect();
			return;
		}
		if (frame.topic === topic(state.scope) && frame.event === "postgres_changes") {
			const data = frame.payload?.data;
			if (data?.schema === "public" && data?.table === "campaign_day_state" && data.type === "UPDATE") applySignal(data.record);
		} else if (frame.topic === topic(state.scope) && (frame.event === "phx_error" || frame.event === "phx_close")) reconnect();
	}
	function connect() {
		if (!state.started || !authorized() || state.socket || state.connecting) return false;
		const campaign = scope(), token = getToken();
		let url, config;
		try {
			url = galadrielSocketUrl(supabaseUrl, publishableKey);
			config = daySignalConfig(campaign);
		} catch (_) {
			emitStatus("Reservsynk · Realtime saknas");
			return false;
		}
		let ws;
		try {
			ws = makeSocket(url);
		} catch (_) {
			reconnect();
			return false;
		}
		state.socket = ws;
		state.scope = campaign;
		state.sessionToken = token;
		state.connected = false;
		state.connecting = true;
		state.joinStarted = clock();
		state.lastFallback = clock();
		const serial = ++state.serial;
		emitStatus("Ansluter tidsynk…");
		ws.onopen = () => {
			if (serial !== state.serial || !authorized() || state.scope !== scope()) return;
			state.joinRef = send(topic(campaign), "phx_join", {
				config: {
					broadcast: {
						ack: false,
						self: false
					},
					presence: { enabled: false },
					postgres_changes: [config],
					private: false
				},
				access_token: token
			});
			if (state.heartbeat) timers.clearInterval(state.heartbeat);
			state.heartbeat = timers.setInterval(() => {
				if (serial !== state.serial || !authorized()) {
					reconnect();
					return;
				}
				const latest = getToken();
				if (latest && latest !== state.sessionToken) {
					state.sessionToken = latest;
					send(topic(campaign), "access_token", { access_token: latest }, state.joinRef);
				}
				send("phoenix", "heartbeat", {}, null);
			}, 2e4);
		};
		ws.onmessage = (event) => onFrame(event, serial);
		ws.onerror = () => {
			if (serial === state.serial) emitStatus("Nätverksfel · reservsynk");
		};
		ws.onclose = () => {
			if (serial === state.serial) reconnect();
		};
		return true;
	}
	function tick() {
		if (!state.started) return;
		if (!authorized()) {
			if (state.scope || state.socket || state.connected) reset();
			return;
		}
		if (state.scope && state.scope !== scope()) reset();
		if (state.connecting && state.joinStarted && clock() - state.joinStarted >= 15e3) reconnect();
		if (!state.socket && clock() >= state.nextAttempt) connect();
		const now = clock();
		if (!state.connected) {
			if (now - state.lastFallback >= 15e3) {
				state.lastFallback = now;
				requestRefresh();
			}
		} else if (now - state.lastReconcile >= 6e4) requestRefresh();
	}
	function start() {
		if (state.started) return;
		state.started = true;
		tick();
		state.lifecycle = timers.setInterval(tick, 5e3);
	}
	function stop() {
		state.started = false;
		if (state.lifecycle) {
			timers.clearInterval(state.lifecycle);
			state.lifecycle = null;
		}
		reset();
	}
	return {
		state,
		start,
		stop,
		tick,
		reconcile: requestRefresh,
		applySignal,
		connected: () => state.connected,
		status: () => state.status
	};
}
//#endregion
//#region features/day/sync-ui.js?v=0.35.239
var busy = false, queued = false;
var campaign = () => String(centralCampaignId || "");
var authorized = () => Boolean(supabaseSession?.access_token && activeUser() && campaign());
async function refreshCampaignClock() {
	if (!authorized()) return;
	if (busy) {
		queued = true;
		return;
	}
	const id = campaign();
	busy = true;
	try {
		const rows = await dbJson("campaign_day_state?campaign_id=eq." + encodeURIComponent(id) + "&select=campaign_id,day_number,weather,with_rest,rest_hours,erf_cycle,erf_enabled,started_at,time_of_day&limit=1");
		if (id !== campaign() || !Array.isArray(rows)) return;
		const next = rows[0] || null;
		const oldDay = campaignDayState?.day_number;
		if (JSON.stringify(next) !== JSON.stringify(campaignDayState)) {
			campaignDayState = next;
			if (oldDay !== next?.day_number && next) await Promise.all([loadCampaignCharacterRestStates(), loadCampaignErfAwards()]);
			renderCampaignDayHeader();
			if (!document.getElementById("campaignDayModal")?.classList.contains("hidden")) renderCampaignDayModal();
		}
	} catch (error) {
		console.warn("Kunde inte synkronisera kampanjtid", error);
	} finally {
		busy = false;
		if (queued) {
			queued = false;
			refreshCampaignClock();
		}
	}
}
var sync = createDayRealtime({
	getCampaign: campaign,
	getToken: () => supabaseSession?.access_token || "",
	isAuthenticated: authorized,
	supabaseUrl: SUPABASE_URL,
	publishableKey: SUPABASE_KEY,
	onRefresh: refreshCampaignClock,
	onStatus: (status, connected) => {
		const btn = document.getElementById("campaignTimeBtn");
		if (btn) btn.dataset.sync = connected ? "realtime" : "fallback";
	}
});
function mount() {
	sync.start();
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) {
			sync.tick();
			refreshCampaignClock();
		}
	});
}
window.aleaCampaignTimeSync = Object.freeze({
	refresh: refreshCampaignClock,
	connected: sync.connected,
	status: sync.status
});
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
else mount();
//#endregion
//#region features/hermes-alea/profiles.js
var DEFAULT_IMAGE_PROFILE = Object.freeze({
	maxBytes: 12e6,
	maxWidth: 2048,
	maxHeight: 2048,
	maxPixels: 4194304,
	maxOutputBytes: 12e6,
	requireAlpha: false,
	allowedMimeTypes: Object.freeze([
		"image/png",
		"image/jpeg",
		"image/webp"
	])
});
function resolveImageProfile(profile = {}) {
	const value = {
		...DEFAULT_IMAGE_PROFILE,
		...profile
	};
	for (const key of [
		"maxBytes",
		"maxOutputBytes",
		"maxWidth",
		"maxHeight",
		"maxPixels"
	]) if (!Number.isSafeInteger(value[key]) || value[key] < 1 || value[key] > DEFAULT_IMAGE_PROFILE[key]) throw Error("Bildprofilen överskrider HERMES ALEA:s servergränser: " + key);
	if (typeof value.requireAlpha !== "boolean") throw Error("Ogiltigt transparenskrav.");
	if (!Array.isArray(value.allowedMimeTypes) || !value.allowedMimeTypes.length || value.allowedMimeTypes.some((type) => !DEFAULT_IMAGE_PROFILE.allowedMimeTypes.includes(type))) throw Error("Ogiltiga bildformat i profilen.");
	return value;
}
//#endregion
//#region features/hermes-alea/client.js
var DISPLAY_BUCKET$1 = "hermes-alea-display";
var SOURCE_BUCKET$1 = "hermes-alea-originals";
var uuid$1 = /^[a-f0-9-]{36}$/i;
async function hash$1(blob) {
	return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((n) => n.toString(16).padStart(2, "0")).join("");
}
async function convertToWebP$1(file, { requireAlpha = false, profile = {} } = {}) {
	const limits = resolveImageProfile({
		...profile,
		requireAlpha: requireAlpha || profile.requireAlpha === true
	});
	if (!file || !limits.allowedMimeTypes.includes(file.type)) throw Error("Välj en statisk PNG-, JPEG- eller WebP-bild.");
	if (!file.size || file.size > limits.maxBytes) throw Error("Bilden överskrider bildprofilens storleksgräns.");
	const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
	try {
		if (!bitmap.width || !bitmap.height || bitmap.width > limits.maxWidth || bitmap.height > limits.maxHeight || bitmap.width * bitmap.height > limits.maxPixels) throw Error("Bilden överskrider bildprofilens dimensionsgräns.");
		const canvas = document.createElement("canvas");
		canvas.width = bitmap.width;
		canvas.height = bitmap.height;
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) throw Error("Webbläsaren kan inte konvertera bilden.");
		ctx.drawImage(bitmap, 0, 0);
		const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
		if (limits.requireAlpha && !rgba.some((value, index) => index % 4 === 3 && value === 0)) throw Error("Bildprofilen kräver äkta transparent bakgrund.");
		const output = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", .92));
		if (!output || output.type !== "image/webp" || output.size > limits.maxOutputBytes) throw Error("Webbläsaren kunde inte skapa en giltig WebP inom bildprofilens storleksgräns.");
		const check = await createImageBitmap(output);
		try {
			if (check.width !== bitmap.width || check.height !== bitmap.height) throw Error("Bildens dimensioner ändrades.");
		} finally {
			check.close();
		}
		return output;
	} finally {
		bitmap.close();
	}
}
function createHermesAleaClient$1({ rpc, request, convert = convertToWebP$1, storage = globalThis.sessionStorage, targetPolicies = {}, environment = "DEV" }) {
	const allowedTargets = new Set(Object.keys(targetPolicies));
	const attempts = /* @__PURE__ */ new Map();
	function uploadError(data, status) {
		const code = String(data?.error || data?.code || data?.message || "");
		if (code === "STAGING_QUOTA_EXCEEDED") return "HERMES ALEA stagingkvot är full. Ingen bild har aktiverats. Försök igen när en stagingplats har frigjorts.";
		if (code === "STAGING_SLOT_UNAVAILABLE") return "Ingen stagingplats är tillgänglig just nu. Varianten är sparad; försök ladda upp igen senare.";
		return code || "Bildöverföringen misslyckades (" + status + ").";
	}
	async function json(path, options = {}) {
		const r = await request(path, options);
		const text = await r.text();
		const data = text ? JSON.parse(text) : null;
		if (!r.ok) throw Error(uploadError(data, r.status));
		return data;
	}
	async function uploadBlob(bucket, path, blob) {
		const r = await request("/storage/v1/object/" + bucket + "/" + path, {
			method: "POST",
			headers: {
				"Content-Type": blob.type,
				"x-upsert": "false"
			},
			body: blob
		});
		if (r.ok) return;
		if (r.status === 409) return;
		if (r.status === 400) {
			const data = await r.json().catch(() => null);
			if (data?.statusCode === "409" || data?.error === "Duplicate") return;
		}
		throw Error("Bilden kunde inte laddas upp. Försök igen; tidigare bild finns kvar.");
	}
	function idempotency(fingerprint) {
		const key = "hermes-alea:" + fingerprint;
		let id = attempts.get(key);
		try {
			id = id || storage?.getItem(key);
		} catch {}
		if (!id) {
			id = crypto.randomUUID();
			attempts.set(key, id);
			try {
				storage?.setItem(key, id);
			} catch {}
		}
		return id;
	}
	async function findMatchingPendingJob(meta) {
		const user = await json("/auth/v1/user");
		if (!user?.id) return null;
		const rows = await json("/rest/v1/hermes_alea_jobs?" + new URLSearchParams({
			select: "id,state,source_path,output_path,source_bytes,output_bytes,source_mime",
			requested_by: "eq." + user.id,
			target_kind: "eq." + meta.target_kind,
			target_id: "eq." + meta.target_id,
			operation: "eq." + meta.operation,
			expected_revision: "eq." + meta.expected_revision,
			source_mime: "eq." + meta.source_mime,
			source_bytes: "eq." + meta.source_bytes,
			output_bytes: "eq." + meta.output_bytes,
			source_sha256: "eq." + meta.source_sha256,
			output_sha256: "eq." + meta.output_sha256,
			state: "eq.uploading",
			order: "created_at.desc",
			limit: "1"
		}).toString());
		const job = Array.isArray(rows) ? rows[0] : null;
		if (!job || job.state !== "uploading" || !job.source_path || !job.output_path) return null;
		return job;
	}
	async function upload({ targetKind, target, file, profile = {}, onStatus = () => {} }) {
		if (!uuid$1.test(target?.id) || !allowedTargets.has(targetKind)) throw Error("Spara posten innan du lägger till en bild.");
		const policy = resolveImageProfile(targetPolicies[targetKind]);
		const limits = resolveImageProfile({
			...policy,
			...profile,
			maxBytes: Math.min(policy.maxBytes, profile.maxBytes ?? policy.maxBytes),
			maxOutputBytes: Math.min(policy.maxOutputBytes, profile.maxOutputBytes ?? policy.maxOutputBytes),
			maxWidth: Math.min(policy.maxWidth, profile.maxWidth ?? policy.maxWidth),
			maxHeight: Math.min(policy.maxHeight, profile.maxHeight ?? policy.maxHeight),
			maxPixels: Math.min(policy.maxPixels, profile.maxPixels ?? policy.maxPixels),
			requireAlpha: policy.requireAlpha || profile.requireAlpha === true,
			allowedMimeTypes: (profile.allowedMimeTypes ?? policy.allowedMimeTypes).filter((type) => policy.allowedMimeTypes.includes(type))
		});
		if (!file || !limits.allowedMimeTypes.includes(file.type) || !file.size || file.size > limits.maxBytes) throw Error("Bilden uppfyller inte den valda bildprofilen.");
		onStatus("preparing");
		const webp = await convert(file, {
			profile: limits,
			requireAlpha: limits.requireAlpha
		});
		if (!webp || webp.type !== "image/webp" || !webp.size || webp.size > limits.maxOutputBytes) throw Error("Konverteringen gav ingen giltig WebP inom bildprofilens storleksgräns.");
		const [source_sha256, output_sha256] = await Promise.all([hash$1(file), hash$1(webp)]);
		const expected_revision = Number(target.image_revision || 0);
		const meta = {
			target_kind: targetKind,
			target_id: target.id,
			expected_revision,
			operation: target.image_asset_id ? "REPLACE" : "CREATE",
			source_mime: file.type,
			source_bytes: file.size,
			output_bytes: webp.size,
			source_sha256,
			output_sha256
		};
		meta.idempotency_key = idempotency([
			targetKind,
			target.id,
			expected_revision,
			source_sha256,
			output_sha256
		].join(":"));
		let job;
		try {
			job = await rpc("hermes_alea_begin", { request: meta });
		} catch (error) {
			if (/STAGING_QUOTA_EXCEEDED/.test(String(error?.message || error))) {
				try {
					job = await findMatchingPendingJob(meta);
				} catch {}
				if (!job) {
					try {
						await rpc("hermes_alea_report_staging_block", { request: {
							environment: environment === "LIVE" ? "LIVE" : "DEV",
							target_kind: targetKind,
							target_id: target.id
						} });
					} catch {}
					throw error;
				}
			} else throw error;
		}
		if (job.state === "activated") return job;
		onStatus("uploading");
		await uploadBlob(DISPLAY_BUCKET$1, job.output_path, webp);
		await uploadBlob(SOURCE_BUCKET$1, job.source_path, file);
		onStatus("verifying");
		await json("/functions/v1/hermes-alea", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ job_id: job.id })
		});
		onStatus("activating");
		const result = await rpc("hermes_alea_finalize", { job_id: job.id });
		onStatus("completed");
		return result;
	}
	async function remove({ targetKind, target }) {
		if (!uuid$1.test(target?.id) || !allowedTargets.has(targetKind)) throw Error("Okänd bildplats.");
		return rpc("hermes_alea_remove", { request: {
			target_kind: targetKind,
			target_id: target.id,
			expected_revision: Number(target.image_revision || 0),
			operation: "REMOVE",
			idempotency_key: idempotency([
				"remove",
				targetKind,
				target.id,
				target.image_revision || 0
			].join(":"))
		} });
	}
	async function signDisplayAsset(row) {
		if (!/^trophy\/[a-f0-9-]{36}\.webp$/i.test(row.asset_path)) throw Error("Ogiltig bildsökväg.");
		const data = await json("/storage/v1/object/sign/" + DISPLAY_BUCKET$1 + "/" + row.asset_path, {
			method: "POST",
			body: JSON.stringify({ expiresIn: 3600 })
		});
		const path = data?.signedURL || data?.signedUrl;
		if (typeof path !== "string" || !path.startsWith("/object/sign/hermes-alea-display/" + row.asset_path + "?token=")) throw Error("Ogiltig signerad bildadress.");
		return {
			...row,
			hermes_alea_signed_path: path
		};
	}
	async function loadAssets(dbJson) {
		const rows = await dbJson("hermes_alea_assets?select=*");
		return Promise.all((rows || []).map(signDisplayAsset));
	}
	return {
		upload,
		remove,
		loadAssets,
		signDisplayAsset,
		capabilities: () => rpc("hermes_alea_capabilities", {})
	};
}
//#endregion
//#region features/hermes-alea/asset-resolver.js?v=20261129-trophy
var assetKeyPattern = /^hermes-alea:[a-f0-9-]{36}$/i;
var assetPathPattern = /^trophy\/[a-f0-9-]{36}\.webp$/i;
var signedPathPattern = /^\/object\/sign\/hermes-alea-display\/trophy\/[a-f0-9-]{36}\.webp\?token=[A-Za-z0-9_.-]+$/;
var client$1 = null, assets = /* @__PURE__ */ new Map(), expiresAt = 0, inFlight = null;
function origin() {
	return String(globalThis.ALEA_SUPABASE_CONFIG?.url || "https://wbmosmkirsitkonejzpg.supabase.co").replace(/\/$/, "");
}
function prime(rows = []) {
	const next = /* @__PURE__ */ new Map();
	for (const row of Array.isArray(rows) ? rows : []) {
		if (!assetKeyPattern.test(String(row?.asset_key || "")) || !assetPathPattern.test(String(row?.asset_path || "")) || row?.publication_status && row.publication_status !== "published" || !signedPathPattern.test(String(row?.hermes_alea_signed_path || ""))) continue;
		next.set(String(row.asset_key), row);
	}
	assets = next;
	expiresAt = Date.now() + 2700 * 1e3;
	return assets;
}
function getClient() {
	if (client$1) return client$1;
	if (typeof window.dbJson !== "function" || typeof window.authFetch !== "function") throw new Error("HERMES ALEA:s gemensamma bildtjänst är ännu inte tillgänglig.");
	client$1 = createHermesAleaClient$1({
		targetPolicies: {},
		environment: window.ALEA_SUPABASE_CONFIG?.name === "live" ? "LIVE" : "DEV",
		rpc: (name, args) => window.dbJson("rpc/" + name, {
			method: "POST",
			body: JSON.stringify(args)
		}),
		request: (path, options = {}) => window.authFetch(path, {
			...options,
			headers: {
				Authorization: "Bearer session",
				...options.headers || {}
			}
		})
	});
	return client$1;
}
async function load(force = false) {
	if (!force && Date.now() < expiresAt) return assets;
	if (inFlight) return inFlight;
	inFlight = getClient().loadAssets(window.dbJson).then((rows) => prime(rows)).finally(() => {
		inFlight = null;
	});
	return inFlight;
}
function urlForRecord(row) {
	const path = row?.hermes_alea_signed_path;
	if (!assetKeyPattern.test(String(row?.asset_key || "")) || !assetPathPattern.test(String(row?.asset_path || "")) || row?.publication_status && row.publication_status !== "published" || !signedPathPattern.test(String(path || ""))) return "";
	return origin() + "/storage/v1" + path;
}
function url(key) {
	return urlForRecord(assets.get(String(key || "")));
}
async function signedDisplayUrl(key) {
	if (!assetKeyPattern.test(key)) return "";
	return urlForRecord(await getClient().signDisplayAsset({
		asset_key: key,
		asset_path: "trophy/" + key.slice(12) + ".webp"
	}));
}
function reference(record) {
	const key = String(record?.image_asset_id || "");
	if (key.startsWith("hermes-alea:")) return key;
	return record?.image_path || null;
}
var resolver = Object.freeze({
	load,
	prime,
	url,
	urlForRecord,
	signedDisplayUrl,
	reference
});
globalThis.aleaHermesAssetResolver = resolver;
//#endregion
//#region features/hermes-alea/client.js?v=weapon-list-hermes-v1
var DISPLAY_BUCKET = "hermes-alea-display";
var SOURCE_BUCKET = "hermes-alea-originals";
var uuid = /^[a-f0-9-]{36}$/i;
async function hash(blob) {
	return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((n) => n.toString(16).padStart(2, "0")).join("");
}
async function convertToWebP(file, { requireAlpha = false, profile = {} } = {}) {
	const limits = resolveImageProfile({
		...profile,
		requireAlpha: requireAlpha || profile.requireAlpha === true
	});
	if (!file || !limits.allowedMimeTypes.includes(file.type)) throw Error("Välj en statisk PNG-, JPEG- eller WebP-bild.");
	if (!file.size || file.size > limits.maxBytes) throw Error("Bilden överskrider bildprofilens storleksgräns.");
	const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
	try {
		if (!bitmap.width || !bitmap.height || bitmap.width > limits.maxWidth || bitmap.height > limits.maxHeight || bitmap.width * bitmap.height > limits.maxPixels) throw Error("Bilden överskrider bildprofilens dimensionsgräns.");
		const canvas = document.createElement("canvas");
		canvas.width = bitmap.width;
		canvas.height = bitmap.height;
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) throw Error("Webbläsaren kan inte konvertera bilden.");
		ctx.drawImage(bitmap, 0, 0);
		const rgba = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
		if (limits.requireAlpha && !rgba.some((value, index) => index % 4 === 3 && value === 0)) throw Error("Bildprofilen kräver äkta transparent bakgrund.");
		const output = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", .92));
		if (!output || output.type !== "image/webp" || output.size > limits.maxOutputBytes) throw Error("Webbläsaren kunde inte skapa en giltig WebP inom bildprofilens storleksgräns.");
		const check = await createImageBitmap(output);
		try {
			if (check.width !== bitmap.width || check.height !== bitmap.height) throw Error("Bildens dimensioner ändrades.");
		} finally {
			check.close();
		}
		return output;
	} finally {
		bitmap.close();
	}
}
function createHermesAleaClient({ rpc, request, convert = convertToWebP, storage = globalThis.sessionStorage, targetPolicies = {}, environment = "DEV" }) {
	const allowedTargets = new Set(Object.keys(targetPolicies));
	const attempts = /* @__PURE__ */ new Map();
	function uploadError(data, status) {
		const code = String(data?.error || data?.code || data?.message || "");
		if (code === "STAGING_QUOTA_EXCEEDED") return "HERMES ALEA stagingkvot är full. Ingen bild har aktiverats. Försök igen när en stagingplats har frigjorts.";
		if (code === "STAGING_SLOT_UNAVAILABLE") return "Ingen stagingplats är tillgänglig just nu. Varianten är sparad; försök ladda upp igen senare.";
		return code || "Bildöverföringen misslyckades (" + status + ").";
	}
	async function json(path, options = {}) {
		const r = await request(path, options);
		const text = await r.text();
		const data = text ? JSON.parse(text) : null;
		if (!r.ok) throw Error(uploadError(data, r.status));
		return data;
	}
	async function uploadBlob(bucket, path, blob) {
		const r = await request("/storage/v1/object/" + bucket + "/" + path, {
			method: "POST",
			headers: {
				"Content-Type": blob.type,
				"x-upsert": "false"
			},
			body: blob
		});
		if (r.ok) return;
		if (r.status === 409) return;
		if (r.status === 400) {
			const data = await r.json().catch(() => null);
			if (data?.statusCode === "409" || data?.error === "Duplicate") return;
		}
		throw Error("Bilden kunde inte laddas upp. Försök igen; tidigare bild finns kvar.");
	}
	function idempotency(fingerprint) {
		const key = "hermes-alea:" + fingerprint;
		let id = attempts.get(key);
		try {
			id = id || storage?.getItem(key);
		} catch {}
		if (!id) {
			id = crypto.randomUUID();
			attempts.set(key, id);
			try {
				storage?.setItem(key, id);
			} catch {}
		}
		return id;
	}
	async function findMatchingPendingJob(meta) {
		const user = await json("/auth/v1/user");
		if (!user?.id) return null;
		const rows = await json("/rest/v1/hermes_alea_jobs?" + new URLSearchParams({
			select: "id,state,source_path,output_path,source_bytes,output_bytes,source_mime",
			requested_by: "eq." + user.id,
			target_kind: "eq." + meta.target_kind,
			target_id: "eq." + meta.target_id,
			operation: "eq." + meta.operation,
			expected_revision: "eq." + meta.expected_revision,
			source_mime: "eq." + meta.source_mime,
			source_bytes: "eq." + meta.source_bytes,
			output_bytes: "eq." + meta.output_bytes,
			source_sha256: "eq." + meta.source_sha256,
			output_sha256: "eq." + meta.output_sha256,
			state: "eq.uploading",
			order: "created_at.desc",
			limit: "1"
		}).toString());
		const job = Array.isArray(rows) ? rows[0] : null;
		if (!job || job.state !== "uploading" || !job.source_path || !job.output_path) return null;
		return job;
	}
	async function upload({ targetKind, target, file, profile = {}, onStatus = () => {} }) {
		if (!uuid.test(target?.id) || !allowedTargets.has(targetKind)) throw Error("Spara posten innan du lägger till en bild.");
		const policy = resolveImageProfile(targetPolicies[targetKind]);
		const limits = resolveImageProfile({
			...policy,
			...profile,
			maxBytes: Math.min(policy.maxBytes, profile.maxBytes ?? policy.maxBytes),
			maxOutputBytes: Math.min(policy.maxOutputBytes, profile.maxOutputBytes ?? policy.maxOutputBytes),
			maxWidth: Math.min(policy.maxWidth, profile.maxWidth ?? policy.maxWidth),
			maxHeight: Math.min(policy.maxHeight, profile.maxHeight ?? policy.maxHeight),
			maxPixels: Math.min(policy.maxPixels, profile.maxPixels ?? policy.maxPixels),
			requireAlpha: policy.requireAlpha || profile.requireAlpha === true,
			allowedMimeTypes: (profile.allowedMimeTypes ?? policy.allowedMimeTypes).filter((type) => policy.allowedMimeTypes.includes(type))
		});
		if (!file || !limits.allowedMimeTypes.includes(file.type) || !file.size || file.size > limits.maxBytes) throw Error("Bilden uppfyller inte den valda bildprofilen.");
		onStatus("preparing");
		const webp = await convert(file, {
			profile: limits,
			requireAlpha: limits.requireAlpha
		});
		if (!webp || webp.type !== "image/webp" || !webp.size || webp.size > limits.maxOutputBytes) throw Error("Konverteringen gav ingen giltig WebP inom bildprofilens storleksgräns.");
		const [source_sha256, output_sha256] = await Promise.all([hash(file), hash(webp)]);
		const expected_revision = Number(target.image_revision || 0);
		const meta = {
			target_kind: targetKind,
			target_id: target.id,
			expected_revision,
			operation: target.image_asset_id ? "REPLACE" : "CREATE",
			source_mime: file.type,
			source_bytes: file.size,
			output_bytes: webp.size,
			source_sha256,
			output_sha256
		};
		meta.idempotency_key = idempotency([
			targetKind,
			target.id,
			expected_revision,
			source_sha256,
			output_sha256
		].join(":"));
		let job;
		try {
			job = await rpc("hermes_alea_begin", { request: meta });
		} catch (error) {
			if (/STAGING_QUOTA_EXCEEDED/.test(String(error?.message || error))) {
				try {
					job = await findMatchingPendingJob(meta);
				} catch {}
				if (!job) {
					try {
						await rpc("hermes_alea_report_staging_block", { request: {
							environment: environment === "LIVE" ? "LIVE" : "DEV",
							target_kind: targetKind,
							target_id: target.id
						} });
					} catch {}
					throw error;
				}
			} else throw error;
		}
		if (job.state === "activated") return job;
		onStatus("uploading");
		await uploadBlob(DISPLAY_BUCKET, job.output_path, webp);
		await uploadBlob(SOURCE_BUCKET, job.source_path, file);
		onStatus("verifying");
		await json("/functions/v1/hermes-alea", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ job_id: job.id })
		});
		onStatus("activating");
		const result = await rpc("hermes_alea_finalize", { job_id: job.id });
		onStatus("completed");
		return result;
	}
	async function remove({ targetKind, target }) {
		if (!uuid.test(target?.id) || !allowedTargets.has(targetKind)) throw Error("Okänd bildplats.");
		return rpc("hermes_alea_remove", { request: {
			target_kind: targetKind,
			target_id: target.id,
			expected_revision: Number(target.image_revision || 0),
			operation: "REMOVE",
			idempotency_key: idempotency([
				"remove",
				targetKind,
				target.id,
				target.image_revision || 0
			].join(":"))
		} });
	}
	async function signDisplayAsset(row) {
		if (!/^trophy\/[a-f0-9-]{36}\.webp$/i.test(row.asset_path)) throw Error("Ogiltig bildsökväg.");
		const data = await json("/storage/v1/object/sign/" + DISPLAY_BUCKET + "/" + row.asset_path, {
			method: "POST",
			body: JSON.stringify({ expiresIn: 3600 })
		});
		const path = data?.signedURL || data?.signedUrl;
		if (typeof path !== "string" || !path.startsWith("/object/sign/hermes-alea-display/" + row.asset_path + "?token=")) throw Error("Ogiltig signerad bildadress.");
		return {
			...row,
			hermes_alea_signed_path: path
		};
	}
	async function loadAssets(dbJson) {
		const rows = await dbJson("hermes_alea_assets?select=*");
		return Promise.all((rows || []).map(signDisplayAsset));
	}
	return {
		upload,
		remove,
		loadAssets,
		signDisplayAsset,
		capabilities: () => rpc("hermes_alea_capabilities", {})
	};
}
//#endregion
//#region features/equipment/weapon-hermes-alea.js?v=20261107-weapon-hermes-v1
var client = createHermesAleaClient({
	targetPolicies: { weapon: {
		maxOutputBytes: 3145728,
		requireAlpha: false
	} },
	environment: window.ALEA_SUPABASE_CONFIG?.name === "live" ? "LIVE" : "DEV",
	rpc: (name, args) => window.dbJson("rpc/" + name, {
		method: "POST",
		body: JSON.stringify(args)
	}),
	request: (path, options = {}) => window.authFetch(path, {
		...options,
		headers: {
			Authorization: "Bearer session",
			...options.headers || {}
		}
	})
});
async function upload({ target, file, onStatus }) {
	const result = await client.upload({
		targetKind: "weapon",
		target,
		file,
		onStatus
	});
	try {
		await window.aleaHermesAssetResolver?.load(true);
	} catch (error) {
		console.warn("HERMES ALEA-bilden är aktiverad; den gemensamma bildvyn uppdateras vid nästa laddning.", error);
	}
	return result;
}
window.aleaHermesAleaWeapons = { upload };
//#endregion
export { directionalReach as a, resolveOrigin as c, visibilityPolygon as d, isFree as f, blockers as i, roomVisibility as l, bakeWall as n, isBlocked as o, prepareFreeSight as p, wallStrip as r, parallelBeamQuads as s, __vitePreload as t, unobstructedDistance as u };
