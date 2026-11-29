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
		$("arcaneGalleryEmpty")?.classList.add("hidden");
	}
	function releaseMain() {
		resetPictureZoom();
		state.media++;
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
			legolas.openPanel();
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
		panel.innerHTML = "<div class=\"frodo-panel-heading\"><div class=\"frodo-heading-copy\"><span class=\"frodo-eyebrow\">ALEA CRUSADERS · BILDPRESENTATION</span><strong id=\"frodoPanelTitle\">Presentationsateljén</strong><small id=\"frodoPanelSubtitle\">Spelledarens kontrollpanel</small></div><span class=\"frodo-live-chip\" id=\"frodoLiveStatus\">☾ Viloläge</span><span id=\"frodoCurrent\" role=\"status\" aria-live=\"polite\">Hämtar aktuell visning…</span></div><button type=\"button\" id=\"frodoCloseMobile\" class=\"frodo-close-mobile\" aria-label=\"Stäng materialpanelen\" title=\"Tillbaka\">✕</button><div id=\"frodoGmPreview\" class=\"frodo-gm-preview hidden\" aria-label=\"Bild som visas för spelarna\"><div class=\"frodo-gm-preview-top\"><span>▣ SPELARNAS SKÄRM</span><button type=\"button\" id=\"frodoGmOpenLarge\" disabled>⛶ Visa stort</button></div><div class=\"frodo-gm-preview-stage\"><img id=\"frodoGmImage\" class=\"hidden\" alt=\"\"><p id=\"frodoGmPreviewStatus\" role=\"status\">Ingen bild visas just nu.</p></div><p id=\"frodoGmPreviewCaption\">När du visar en bild syns den här.</p><div class=\"frodo-scene-strip\"><span><small>AKTUELL SCEN</small><strong id=\"frodoSceneName\">Ingen aktiv visning</strong></span><span id=\"frodoSceneIndicator\" aria-hidden=\"true\">—</span></div></div><div id=\"frodoGooseTestControls\" class=\"frodo-goose-test-controls hidden\" role=\"group\" aria-label=\"Tillfälliga testknappar för GOOSE-luckorna\"><span class=\"frodo-goose-test-label\">GOOSE · TEST</span><button type=\"button\" id=\"frodoGooseTestOpen\">Öppna</button><button type=\"button\" id=\"frodoGooseTestClose\">Stäng</button><span id=\"frodoGooseTestStatus\" role=\"status\" aria-live=\"polite\"></span></div><details id=\"frodoGmAdmin\" class=\"frodo-gm-admin hidden\" open><summary><span>⚙ Bildadministration</span><small>Förberedelser · endast SL</small></summary><div class=\"frodo-gm-admin-body\"><div id=\"frodoQueueView\" class=\"frodo-queue-view hidden\"><div class=\"frodo-queue-heading\"><strong>▧ Kommande bilder</strong><span id=\"frodoQueueCount\">0 bilder i urval</span></div><div id=\"frodoQueueStrip\" class=\"frodo-queue-strip\" aria-label=\"Bildurval för nästa visning\"></div><p id=\"frodoQueueHint\" class=\"frodo-queue-hint\"></p></div><div id=\"frodoGmActions\" class=\"frodo-actions hidden\"><button type=\"button\" id=\"frodoShowQueue\" class=\"frodo-primary\">◉ Visa vald bild</button><button type=\"button\" id=\"frodoPrev\">← Föregående</button><button type=\"button\" id=\"frodoNext\">Nästa →</button><button type=\"button\" id=\"frodoStop\" class=\"frodo-stop\">■ Avsluta visning</button></div></div></details><details class=\"frodo-sound-note\"><summary>◖ Ljud &amp; atmosfär <span>⌄</span></summary><p>Använd Aleas befintliga Ljud-kontroll för musik och atmosfär.</p></details><div id=\"frodoPlayerActions\" class=\"frodo-actions hidden\"><button type=\"button\" id=\"frodoOpenCurrent\" class=\"frodo-primary\">Visa aktuell bild</button><button type=\"button\" id=\"frodoRefresh\">↻ Uppdatera</button></div><p id=\"frodoNotice\" aria-live=\"polite\" role=\"status\"></p>";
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
		render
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
var syncing = null, queued$1 = false, seenCampaign = "", seenActiveMap = void 0;
function mapPanelOpen() {
	return !!document.getElementById("mapPage") && !document.getElementById("mapPage").classList.contains("hidden");
}
async function refreshMapOnce() {
	const campaign = String(centralCampaignId || "");
	if (!campaign || !supabaseSession?.access_token || !mapPanelOpen()) return;
	const priorMap = activeCampaignMap?.id || null;
	await loadCampaignMaps(false);
	if (campaign !== String(centralCampaignId || "") || !mapPanelOpen()) return;
	const currentChanged = seenCampaign === campaign && seenActiveMap !== void 0 && seenActiveMap !== campaignActiveMapId;
	seenCampaign = campaign;
	seenActiveMap = campaignActiveMapId;
	const isGM = canManageCampaignMaps();
	const available = campaignMaps.filter((m) => isGM || m.player_visible);
	const current = available.find((m) => m.id === campaignActiveMapId);
	const previous = available.find((m) => m.id === priorMap);
	const desired = (!isGM && currentChanged && current ? current : previous || current || available[0]) || null;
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
	const areas = await loadCampaignMapAreas(desired.id);
	if (campaign !== String(centralCampaignId || "") || !mapPanelOpen() || activeCampaignMap?.id !== desired.id) return;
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
	onRefresh: reconcileCampaignMap,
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
	async function loadAssets(dbJson) {
		const rows = await dbJson("hermes_alea_assets?select=*");
		return Promise.all((rows || []).map(async (row) => {
			if (!/^trophy\/[a-f0-9-]{36}\.webp$/i.test(row.asset_path)) throw Error("Ogiltig bildsökväg.");
			const data = await json("/storage/v1/object/sign/" + DISPLAY_BUCKET$1 + "/" + row.asset_path, {
				method: "POST",
				body: JSON.stringify({ expiresIn: 3600 })
			});
			const path = data?.signedURL || data?.signedUrl;
			if (typeof path !== "string" || !path.startsWith("/object/sign/hermes-alea-display/")) throw Error("Ogiltig signerad bildadress.");
			return {
				...row,
				hermes_alea_signed_path: path
			};
		}));
	}
	return {
		upload,
		remove,
		loadAssets,
		capabilities: () => rpc("hermes_alea_capabilities", {})
	};
}
//#endregion
//#region features/hermes-alea/asset-resolver.js?v=20261109-alea-standard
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
	async function loadAssets(dbJson) {
		const rows = await dbJson("hermes_alea_assets?select=*");
		return Promise.all((rows || []).map(async (row) => {
			if (!/^trophy\/[a-f0-9-]{36}\.webp$/i.test(row.asset_path)) throw Error("Ogiltig bildsökväg.");
			const data = await json("/storage/v1/object/sign/" + DISPLAY_BUCKET + "/" + row.asset_path, {
				method: "POST",
				body: JSON.stringify({ expiresIn: 3600 })
			});
			const path = data?.signedURL || data?.signedUrl;
			if (typeof path !== "string" || !path.startsWith("/object/sign/hermes-alea-display/")) throw Error("Ogiltig signerad bildadress.");
			return {
				...row,
				hermes_alea_signed_path: path
			};
		}));
	}
	return {
		upload,
		remove,
		loadAssets,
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
