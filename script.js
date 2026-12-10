/*-*-coding:utf-8 -*-
 *Auto updated?
 *   Yes
 *File:
 *   script.js
 *Author:
 *   CreativeCodeCat [wayne6324@gmail.com]
 *Github:
 *   https://github.com/CreativeCodeCat/
 *
 *Created:
 *   Thu 07 August 2025, 01:46:29 PM [GMT+1]
 *Modified:
 *   Mon 16 February 2026, 11:15:48 AM [GMT]
 *
 *Description:
 *   Cute Fantasy RPG – Player Sprite Creator Tool
 *
 *Dependencies:
 *   HTML, CSS, JavaScript
 **/

const bodyCanvas = document.getElementById("body_canvas");
const bodyCtx = bodyCanvas.getContext("2d");

const toolsCanvas = document.getElementById("tools_canvas");
const toolsCtx = toolsCanvas.getContext("2d");

// Asset arrays
var playerBase = [[]],
	chest = [[]],
	legs = [[]],
	feet = [[]],
	hands = [[]],
	head = [[]],
	accessories = [[]],
	mounts = [[]];

var walkIdleRows = [],
	rollJumpRows = [],
	horseRidingRows = [];

var toolsByFolder = {};

// Picker ids (e.g. "selectedChest") that randomize must leave alone
const lockedSlots = new Set();
var selectedToolsFolder = {};

// Selections
var selectedPlayerBase = [1],
	selectedChest = [0],
	selectedLegs = [0],
	selectedFeet = [0],
	selectedHands = [0],
	selectedHead = [0],
	selectedAccessories = [0],
	selectedMounts = [0];

document.getElementById("selectFiles").onchange = function () {
	initializeCharacterAssetsFolder();
};

// Path (relative to index.html) of the list of PNGs inside the Player folder.
// Generate it with: node make-manifest.js
const PLAYER_FOLDER_URL = "Player/";
const PLAYER_MANIFEST_URL = PLAYER_FOLDER_URL + "manifest.json";

// Load the Player folder that sits next to index.html, so no upload is needed.
loadPlayerFolderFromServer();

document.getElementById("loadOutfitInput").addEventListener("change", async (e) => {
	const file = e.target.files[0];
	e.target.value = "";
	if (!file) return;
	try {
		applyOutfit(JSON.parse(await file.text()));
		setLoadStatus("Outfit loaded.");
	} catch (err) {
		console.warn("Could not load outfit:", err);
		setLoadStatus("That file isn't a valid outfit.");
	}
});

document.getElementById("previewSize").addEventListener("input", (e) => {
	document.documentElement.style.setProperty("--preview-size", e.target.value + "px");
});

document.getElementById("toggleNumbers").onchange = function () {
	// changing toggle numbers affects combined previews + final canvas
	createCombinedAnimationsPerAnimation();
	setupAnimationClickListeners();
	createFullExportedCanvasFromActiveAnimations();
	setupCustomDisplay();
};

function setLoadStatus(text) {
	const el = document.getElementById("load-status");
	if (el) el.textContent = text;
}

// ---------- Shareable outfit link ----------
// The outfit lives in the URL fragment (#outfit=...). Browsers never send the
// fragment to a server, so the link stays between the people who share it.
function encodeOutfitForLink(outfit) {
	const bytes = new TextEncoder().encode(JSON.stringify(outfit));
	let binary = "";
	bytes.forEach((b) => (binary += String.fromCharCode(b)));
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeOutfitFromLink(token) {
	const base64 = token.replace(/-/g, "+").replace(/_/g, "/");
	const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
	return JSON.parse(new TextDecoder().decode(bytes));
}

function outfitLinkFromCurrent() {
	return location.href.split("#")[0] + "#outfit=" + encodeOutfitForLink(getOutfit());
}

// Outfit read from the link when the page opened; applied once the assets exist.
let pendingLinkOutfit = null;
(function readOutfitFromLink() {
	const match = location.hash.match(/^#outfit=([A-Za-z0-9_-]+)$/);
	if (!match) return;
	try {
		pendingLinkOutfit = decodeOutfitFromLink(match[1]);
	} catch (err) {
		console.warn("Could not read outfit link:", err);
	}
})();

function applyPendingLinkOutfit() {
	if (!pendingLinkOutfit) return;
	const outfit = pendingLinkOutfit;
	pendingLinkOutfit = null;
	try {
		applyOutfit(outfit);
		setLoadStatus("Outfit loaded from link.");
	} catch (err) {
		console.warn("Outfit link is not valid:", err);
		setLoadStatus("That outfit link isn't valid.");
	}
}

async function copyOutfitLink() {
	const link = outfitLinkFromCurrent();
	try {
		await navigator.clipboard.writeText(link);
		setLoadStatus("Outfit link copied.");
	} catch (err) {
		window.prompt("Copy this outfit link:", link);
	}
}

// Fetches Player/manifest.json and every PNG it lists, then builds the UI from them.
// Works when the page is served over http(s); browsers block fetch() on file://,
// in which case the user falls back to the folder picker.
async function loadPlayerFolderFromServer() {
	setLoadStatus("Loading Player assets…");
	try {
		const manifestRes = await fetch(PLAYER_MANIFEST_URL, { cache: "no-cache" });
		if (!manifestRes.ok) throw new Error(`manifest.json returned HTTP ${manifestRes.status}`);
		const relativePaths = await manifestRes.json();

		const files = await Promise.all(
			relativePaths.map(async (relPath) => {
				const url = PLAYER_FOLDER_URL + relPath.split("/").map(encodeURIComponent).join("/");
				const res = await fetch(url);
				if (!res.ok) throw new Error(`${relPath} returned HTTP ${res.status}`);
				const name = relPath.split("/").pop();
				const blob = await res.blob();
				return {
					name,
					// Same shape as webkitRelativePath so composeResource() works unchanged
					path: "Player/" + relPath,
					file: new File([blob], name, { type: "image/png" }),
				};
			})
		);

		buildCharacterAssets(files);
		setLoadStatus("");
	} catch (err) {
		console.warn("Could not auto-load Player folder:", err);
		setLoadStatus("Player folder not found – use “Choose Different Folder”.");
	}
}

// Called when the user picks a folder manually (overrides the default Player folder).
function initializeCharacterAssetsFolder() {
	const fileInput = document.getElementById("selectFiles");
	const selectedFiles = Array.from(fileInput.files).map((file) => ({
		name: file.name,
		path: file.webkitRelativePath,
		file: file,
	}));

	// Clear the input so picking the same folder again still fires onchange
	fileInput.value = "";

	if (selectedFiles.length === 0) return;
	buildCharacterAssets(selectedFiles);
	setLoadStatus("");
}

// Builds all asset arrays from a list of { name, path, file } objects and redraws.
function buildCharacterAssets(selectedFiles) {
	document.getElementById("export-controls").style.display = "block";
	document.getElementById("animations-number").style.display = "block";
	document.getElementById("final-exported-canvas").style.display = "block";
	document.getElementById("randomize-selection").style.display = "inline-block";
	document.getElementById("clear-outfit").style.display = "inline-block";
	document.getElementById("save-outfit").style.display = "inline-block";
	document.getElementById("load-outfit").style.display = "inline-block";
	document.getElementById("copy-outfit-link").style.display = "inline-block";
	document.getElementById("preview-size-label").style.display = "inline-flex";
	document.getElementById("preset-bar").style.display = "flex";

	playerBase = [[]];
	chest = [[]];
	legs = [[]];
	feet = [[]];
	hands = [[]];
	head = [[]];
	accessories = [[]];
	mounts = [[]];
	toolsByFolder = {};
	selectedToolsFolder = {};

	// 🔹 Process files
	selectedFiles.forEach(composeResource);

	// 🔹 Sort and rebuild UI
	sort();
	initializeOptions();
	draw();
	setupCustomDisplay();
	applyPendingLinkOutfit();
}

function composeResource(fileObj) {
	const path = fileObj.path.split("/");
	if (!path[path.length - 1].endsWith(".png")) return;

	switch (path[1]) {
		case "Player_Base":
			generateResource(playerBase, fileObj);
			break;
		case "Chest":
			generateResource(chest, fileObj);
			break;
		case "Legs":
			generateResource(legs, fileObj);
			break;
		case "Feet":
			generateResource(feet, fileObj);
			break;
		case "Hands":
			generateResource(hands, fileObj);
			break;
		case "Head":
			generateResource(head, fileObj);
			break;
		case "Accessories":
			generateResource(accessories, fileObj);
			break;
		case "Player_Mounts":
			generateResource(mounts, fileObj);
			break;
		case "Tools":
			const folder = path[2];
			if (!toolsByFolder[folder]) {
				toolsByFolder[folder] = [];
				selectedToolsFolder[folder] = [0];
			}
			toolsByFolder[folder].push(fileObj);
			break;
		default:
			console.warn("Unrecognized folder:", path[1], "for file:", fileObj.name);
	}
}

function generateResource(arr, fileObj) {
	// ensure arr[0] exists
	if (!Array.isArray(arr[0])) arr[0] = [];
	arr[0].push(fileObj);
}

function sort() {
	[playerBase, chest, legs, feet, hands, head, accessories, mounts].forEach((assetGroup) => {
		assetGroup.forEach((arr) => {
			arr.sort((a, b) => a.name.localeCompare(b.name));
			arr.unshift({ name: "none", file: null });
		});
	});

	Object.keys(toolsByFolder).forEach((folder) => {
		toolsByFolder[folder].sort((a, b) => a.name.localeCompare(b.name));
		toolsByFolder[folder].unshift({ name: "none", file: null });
	});
}

function getRandomSelection(arr) {
	if (!arr || !arr[0] || arr[0].length <= 1) return [0]; // If no valid options, return 'none'
	const options = arr[0];
	const randomIndex = Math.floor(Math.random() * (options.length - 1)) + 1;
	return [randomIndex];
}

function getRandomToolSelections(toolsArr) {
	if (!toolsArr || toolsArr.length <= 1) return [0];
	const randomIndex = Math.floor(Math.random() * toolsArr.length);
	return [randomIndex];
}

function getRandomAccessoriesSelection(arr) {
	if (!arr || !arr[0] || arr[0].length <= 1) return [0]; // If no valid options, return 'none'
	const options = arr[0];
	const randomIndex = Math.floor(Math.random() * options.length);
	return [randomIndex];
}

// ---------- Save / load outfit ----------
// Assets are stored by their path inside the Player folder, so a saved outfit
// still loads correctly even if the asset list changes order.
const OUTFIT_FORMAT = "cute-fantasy-outfit";

function assetKey(fileObj) {
	return fileObj.path ? fileObj.path.split("/").slice(1).join("/") : fileObj.name;
}

// Keys of the picked (non-"None") assets in a flat list
function pickedKeys(items, selected) {
	return (selected || []).filter((i) => i > 0 && items[i]).map((i) => assetKey(items[i]));
}

// Indices in a flat list for saved keys; falls back to "None" when nothing matches
function indicesFor(items, keys) {
	const found = (keys || [])
		.map((k) => items.findIndex((f, i) => i > 0 && f && assetKey(f) === k))
		.filter((i) => i > 0);
	return found.length ? found : [0];
}

function getOutfit() {
	const slots = {
		playerBase: pickedKeys(playerBase[0], selectedPlayerBase),
		chest: pickedKeys(chest[0], selectedChest),
		legs: pickedKeys(legs[0], selectedLegs),
		feet: pickedKeys(feet[0], selectedFeet),
		hands: pickedKeys(hands[0], selectedHands),
		head: pickedKeys(head[0], selectedHead),
		accessories: pickedKeys(accessories[0], selectedAccessories),
		mounts: pickedKeys(mounts[0], selectedMounts),
	};
	const tools = {};
	Object.keys(toolsByFolder).forEach((folder) => {
		tools[folder] = pickedKeys(toolsByFolder[folder], selectedToolsFolder[folder]);
	});
	return { format: OUTFIT_FORMAT, version: 1, slots, tools };
}

function applyOutfit(outfit) {
	if (!outfit || outfit.format !== OUTFIT_FORMAT || !outfit.slots) {
		throw new Error("Not a Cute Fantasy outfit file");
	}
	const slots = outfit.slots;
	// Single-select groups keep only their first saved pick
	const first = (arr) => arr.slice(0, 1);
	selectedPlayerBase = first(indicesFor(playerBase[0], slots.playerBase));
	selectedChest = first(indicesFor(chest[0], slots.chest));
	selectedLegs = first(indicesFor(legs[0], slots.legs));
	selectedFeet = first(indicesFor(feet[0], slots.feet));
	selectedHands = indicesFor(hands[0], slots.hands);
	selectedHead = first(indicesFor(head[0], slots.head));
	selectedAccessories = first(indicesFor(accessories[0], slots.accessories));
	selectedMounts = first(indicesFor(mounts[0], slots.mounts));
	Object.keys(toolsByFolder).forEach((folder) => {
		selectedToolsFolder[folder] = indicesFor(toolsByFolder[folder], (outfit.tools || {})[folder]);
	});

	clearToolCheckCache();
	initializeOptions();
	draw();
	setupCustomDisplay();
}

function saveOutfit() {
	const blob = new Blob([JSON.stringify(getOutfit(), null, 2)], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = "my-outfit.json";
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Presets ----------
// Each preset lists the asset paths (relative to the Player folder) for its look.
// Every preset uses the body base below unless it names its own.
// Other slots a preset doesn't name are cleared. Locked slots are left as they are.
const DEFAULT_BASE = "Player_Base/Player_Base_animations.png";
const PRESETS = [
	{
		name: "Farmer",
		slots: {
			chest: ["Chest/Farmer_Shirt/Farmer_Shirt_1_Blue.png"],
			legs: ["Legs/Farmer_Pants/Farmer_Pants_1_Black.png"],
			feet: ["Feet/Shoes_1_Brown.png"],
			head: ["Head/Hair_1/Hair_1_Brown.png"],
			accessories: ["Accessories/Farmer_Hat_1.png"],
		},
		tools: { Fishing_Rod: ["Tools/Fishing_Rod/Wooden_Fishing_Rod.png"] },
	},
	{
		name: "Fisherman",
		slots: {
			chest: ["Chest/Lumberjack_Shirt/Lumberjack_Shirt_1_Blue.png"],
			legs: ["Legs/OG_Pants/Pants_1_Blue.png"],
			feet: ["Feet/Shoes_1_Brown.png"],
			head: ["Head/Hair_6/Hair_6_Brown.png"],
			accessories: ["Accessories/Farmer_Hat_1.png"],
		},
		tools: { Fishing_Rod: ["Tools/Fishing_Rod/Wooden_Fishing_Rod.png"] },
	},
	{
		name: "Knight",
		slots: {
			chest: ["Chest/Plate_Chest/Plate_Chest_Iron.png"],
			legs: ["Legs/Plate_Legs/Plate_Legs_Iron.png"],
			feet: ["Feet/Shoes_1_Black.png"],
			head: ["Head/Plate_Helmet_1/Plate_Helmet_1_Iron.png"],
		},
		tools: { Iron: ["Tools/Iron/Iron_Sword.png"] },
	},
	{
		name: "Lumberjack",
		slots: {
			chest: ["Chest/Lumberjack_Shirt/Lumberjack_Shirt_1_Brown.png"],
			legs: ["Legs/OG_Pants/Pants_1_Brown.png"],
			feet: ["Feet/Shoes_1_Brown.png"],
			head: ["Head/Hair_3/Hair_3_Brown.png"],
		},
		tools: { Iron: ["Tools/Iron/Iron_Tools.png"] },
	},
	{
		name: "Archer",
		slots: {
			chest: ["Chest/OG_Shirt/Shirt_1_Green.png"],
			legs: ["Legs/OG_Pants/Pants_1_Green.png"],
			feet: ["Feet/Shoes_1_Green.png"],
			head: ["Head/Hair_5/Hair_5_Ginger.png"],
		},
		tools: { Bow: ["Tools/Bow/Wooden_Bow.png"] },
	},
	{
		name: "Royal Rider",
		slots: {
			chest: ["Chest/Royal_Shirt/Royal_Shirt_1_Purple.png"],
			legs: ["Legs/Royal_Pants/Royal_Pants_1_Purple.png"],
			feet: ["Feet/Shoes_1_White.png"],
			head: ["Head/Hair_2/Hair_2_Blonde.png"],
			mounts: ["Player_Mounts/Horse/Player_Horse_White.png"],
		},
	},
	{
		name: "Torchbearer",
		slots: {
			chest: ["Chest/OG_Shirt/Shirt_1_Brown.png"],
			legs: ["Legs/OG_Pants/Pants_1_Brown.png"],
			feet: ["Feet/Shoes_1_Black.png"],
			head: ["Head/Hair_4/Hair_4_Grey.png"],
			hands: ["Hands/Hands_Bare_Lantern_Torch_Idle_Running.png"],
		},
	},
];

// Maps outfit slot names to the picker ids used by the lock buttons
const SLOT_LOCK_IDS = {
	playerBase: "selectedPlayerBase",
	chest: "selectedChest",
	legs: "selectedLegs",
	feet: "selectedFeet",
	hands: "selectedHands",
	head: "selectedHead",
	accessories: "selectedAccessories",
	mounts: "selectedMounts",
};

function applyPreset(preset) {
	const current = getOutfit();
	const slots = {};
	Object.keys(SLOT_LOCK_IDS).forEach((slot) => {
		const locked = lockedSlots.has(SLOT_LOCK_IDS[slot]);
		const fallback = slot === "playerBase" ? [DEFAULT_BASE] : [];
		slots[slot] = locked ? current.slots[slot] : preset.slots[slot] || fallback;
	});
	const tools = {};
	Object.keys(toolsByFolder).forEach((folder) => {
		const locked = lockedSlots.has(`selectedToolsFolder_${folder}`);
		tools[folder] = locked ? current.tools[folder] : (preset.tools || {})[folder] || [];
	});
	applyOutfit({ format: OUTFIT_FORMAT, version: 1, slots, tools });
	setLoadStatus(`Applied “${preset.name}”.`);
}

function renderPresetBar() {
	const bar = document.getElementById("preset-bar");
	PRESETS.forEach((preset) => {
		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "preset-btn";
		btn.textContent = preset.name;
		btn.addEventListener("click", () => applyPreset(preset));
		bar.appendChild(btn);
	});
}

renderPresetBar();

// Resets every picker to "None" by reusing each group's normal change handler.
function clearOutfit() {
	document.querySelectorAll("#selection select").forEach((select) => {
		Array.from(select.options).forEach((o) => (o.selected = o.index === 0));
		select.dispatchEvent(new Event("change"));
		refreshItemGrid(select);
	});
}

function randomizeSelections() {
	// Locked slots keep their current picks
	if (!lockedSlots.has("selectedPlayerBase")) selectedPlayerBase = getRandomSelection(playerBase);
	if (!lockedSlots.has("selectedChest")) selectedChest = getRandomSelection(chest);
	if (!lockedSlots.has("selectedLegs")) selectedLegs = getRandomSelection(legs);
	if (!lockedSlots.has("selectedFeet")) selectedFeet = getRandomSelection(feet);
	if (!lockedSlots.has("selectedHands")) selectedHands = getRandomSelection(hands);
	if (!lockedSlots.has("selectedHead")) selectedHead = getRandomSelection(head);
	if (!lockedSlots.has("selectedAccessories")) selectedAccessories = getRandomAccessoriesSelection(accessories);
	if (!lockedSlots.has("selectedMounts")) selectedMounts = getRandomSelection(mounts);

	Object.keys(toolsByFolder).forEach((folder) => {
		if (lockedSlots.has(`selectedToolsFolder_${folder}`)) return;
		selectedToolsFolder[folder] = getRandomToolSelections(toolsByFolder[folder]);
	});

	// Update all the <select> elements to reflect the new selections
	function updateSelect(id, selectedArr) {
		const select = document.getElementById(id);
		if (select) {
			Array.from(select.options).forEach((option, i) => {
				option.selected = selectedArr.includes(parseInt(option.value));
			});
			// Ensure value is set correctly for single select fallback behavior
			if (!select.multiple && selectedArr.length > 0) {
				select.value = selectedArr[0];
			}
			refreshItemGrid(select);
		}
	}

	updateSelect("selectedPlayerBase", selectedPlayerBase);
	updateSelect("selectedChest", selectedChest);
	updateSelect("selectedLegs", selectedLegs);
	updateSelect("selectedFeet", selectedFeet);
	updateSelect("selectedHands", selectedHands);
	updateSelect("selectedHead", selectedHead);
	updateSelect("selectedAccessories", selectedAccessories);
	updateSelect("selectedMounts", selectedMounts);

	Object.keys(toolsByFolder).forEach((folder) => {
		updateSelect(`selectedToolsFolder_${folder}`, selectedToolsFolder[folder]);
	});
	clearToolCheckCache();

	draw();
}

function initializeOptions() {
	const div = document.getElementById("selection");
	div.innerHTML = "";

	function addOptionGroup(label, arr, selectedVar, id, multiple = false) {
		div.appendChild(
			renderOptionGroup(
				label,
				(arr[0] || []).map((x) => x.name),
				id,
				selectedVar,
				function (e) {
					if (id.startsWith("selectedToolsFolder_")) {
						const folderName = id.replace("selectedToolsFolder_", "");
						selectedToolsFolder[folderName] = Array.from(e.target.selectedOptions).map((opt) => parseInt(opt.value));
						clearToolCheckCache();
					} else {
						window[id] = Array.from(e.target.selectedOptions).map((opt) => parseInt(opt.value));
					}
					draw();
				},
				multiple,
				arr[0] || [],
			),
		);
	}

	addOptionGroup("Player Base", playerBase, selectedPlayerBase, "selectedPlayerBase");
	addOptionGroup("Chest", chest, selectedChest, "selectedChest");
	addOptionGroup("Legs", legs, selectedLegs, "selectedLegs");
	addOptionGroup("Feet", feet, selectedFeet, "selectedFeet");
	addOptionGroup("Hands", hands, selectedHands, "selectedHands", true);
	addOptionGroup("Head", head, selectedHead, "selectedHead");
	addOptionGroup("Accessories", accessories, selectedAccessories, "selectedAccessories");
	addOptionGroup("Mounts", mounts, selectedMounts, "selectedMounts");

	Object.keys(toolsByFolder).forEach((folder) => {
		const folderId = `selectedToolsFolder_${folder}`;
		addOptionGroup(`Tools - ${folder}`, [toolsByFolder[folder]], selectedToolsFolder[folder] || [0], folderId, true);
	});

	draw();
}

function renderOptionGroup(label, options, id, selected, onChange, multiple = false, items = []) {
	const group = document.createElement("div");
	group.className = multiple ? "select-group multi-select" : "select-group single-select";

	const labelElem = document.createElement("label");
	labelElem.innerText = label;

	const head = document.createElement("div");
	head.className = "select-head";
	head.appendChild(labelElem);

	const lockBtn = document.createElement("button");
	lockBtn.type = "button";
	lockBtn.className = "lock-btn";
	lockBtn.title = "Keep this slot when randomizing";
	const setLockUI = () => {
		const locked = lockedSlots.has(id);
		lockBtn.textContent = locked ? "🔒" : "🔓";
		lockBtn.setAttribute("aria-pressed", locked ? "true" : "false");
		lockBtn.setAttribute("aria-label", `${locked ? "Unlock" : "Lock"} ${label} for randomize`);
		group.classList.toggle("is-locked", locked);
	};
	lockBtn.addEventListener("click", () => {
		if (lockedSlots.has(id)) lockedSlots.delete(id);
		else lockedSlots.add(id);
		setLockUI();
	});
	setLockUI();
	head.appendChild(lockBtn);
	group.appendChild(head);

	// Shows how many items are picked in a multi-select group, e.g. "×2"
	const countElem = document.createElement("span");
	countElem.className = "item-count";
	if (multiple) labelElem.appendChild(countElem);
	group._countElem = countElem;

	const select = document.createElement("select");
	select.id = id;
	select.multiple = multiple;
	select.size = multiple ? 5 : 1;
	select.addEventListener("change", onChange);

	// Step 1: Normalize names for display
	const normalizedNames = options.map((option) => {
		let name = option;
		name = name.replace(/\.png$/i, "");
		name = name.replace(/_/g, " ");
		name = name.replace(/\d+/g, "");
		name = name.trim();
		name = name.replace(/\b\w/g, (c) => c.toUpperCase());
		return name;
	});

	// Step 2: Count occurrences
	const counts = {};
	normalizedNames.forEach((name) => {
		counts[name] = (counts[name] || 0) + 1;
	});

	// Step 3: Track suffix index for duplicates
	const suffixIndex = {};

	normalizedNames.forEach((displayName, i) => {
		const opt = document.createElement("option");
		opt.value = i;

		if (counts[displayName] > 1) {
			// Duplicate: add number suffix
			suffixIndex[displayName] = (suffixIndex[displayName] || 0) + 1;
			opt.innerText = `${displayName} (${suffixIndex[displayName]})`;
		} else {
			// Unique: no number
			opt.innerText = displayName;
		}

		if (Array.isArray(selected) && selected.includes(i)) opt.selected = true;
		select.appendChild(opt);
	});

	// Visual picker: the hidden <select> stays the source of truth for draw/randomize/export.
	select.style.display = "none";
	group.appendChild(select);

	const grid = document.createElement("div");
	grid.className = "item-grid";
	grid.setAttribute("role", "group");
	grid.setAttribute("aria-label", label);

	normalizedNames.forEach((_, i) => {
		const optionText = select.options[i].innerText;
		const file = items[i] && items[i].file;

		const btn = document.createElement("button");
		btn.type = "button";
		btn.className = "item-btn" + (file ? "" : " item-none");
		btn.dataset.index = i;
		btn.title = optionText;
		btn.setAttribute("aria-pressed", "false");

		const thumb = document.createElement("canvas");
		thumb.className = "item-thumb";
		thumb.width = frameSize;
		thumb.height = frameSize;
		if (file) drawThumbnail(thumb, file);
		btn.appendChild(thumb);

		const name = document.createElement("span");
		name.className = "item-name";
		name.textContent = optionText;
		btn.appendChild(name);

		btn.addEventListener("click", () => {
			const opt = select.options[i];
			if (!multiple) {
				opt.selected = true;
			} else if (i === 0) {
				// "None" clears every other pick
				Array.from(select.options).forEach((o) => (o.selected = o.index === 0));
			} else {
				opt.selected = !opt.selected;
				select.options[0].selected = false;
				// Nothing left picked: fall back to "None"
				if (!Array.from(select.options).some((o) => o.selected)) select.options[0].selected = true;
			}
			select.dispatchEvent(new Event("change"));
			refreshItemGrid(select);
		});

		grid.appendChild(btn);
	});

	select._itemGrid = grid;
	select._countElem = group._countElem;
	group.appendChild(grid);

	if (normalizedNames.length > 8) {
		const filter = document.createElement("input");
		filter.type = "search";
		filter.className = "item-filter";
		filter.placeholder = "Filter…";
		filter.setAttribute("aria-label", `Filter ${label}`);
		filter.addEventListener("input", () => {
			const query = filter.value.trim().toLowerCase();
			grid.querySelectorAll(".item-btn").forEach((btn) => {
				// "None" (index 0) always stays visible
				btn.hidden = btn.dataset.index !== "0" && !!query && !btn.title.toLowerCase().includes(query);
			});
		});
		group.insertBefore(filter, grid);
	}

	refreshItemGrid(select);
	return group;
}

// Highlights the picker buttons that match the <select>'s current selection.
function refreshItemGrid(select) {
	const grid = select._itemGrid;
	if (!grid) return;
	grid.querySelectorAll(".item-btn").forEach((btn) => {
		const on = select.options[btn.dataset.index].selected;
		btn.classList.toggle("is-selected", on);
		btn.setAttribute("aria-pressed", on ? "true" : "false");
	});
	if (select._countElem) {
		// Count real picks only; "None" (index 0) is not a pick
		const picks = Array.from(select.options).filter((o) => o.index > 0 && o.selected).length;
		select._countElem.textContent = picks > 0 ? ` ×${picks}` : "";
	}
}

// Draws a thumbnail: the first non-empty frame in the sheet's top row, cropped to its
// visible pixels and scaled up by a whole number so it fills the tile and stays crisp.
function drawThumbnail(canvas, file) {
	const url = URL.createObjectURL(file);
	const img = new Image();
	img.onload = () => {
		const ctx = canvas.getContext("2d");
		ctx.imageSmoothingEnabled = false;

		const probe = document.createElement("canvas");
		probe.width = frameSize;
		probe.height = frameSize;
		const probeCtx = probe.getContext("2d", { willReadFrequently: true });

		// Returns the visible bounding box of a frame, or null if it is empty
		const boundsOfFrame = (col) => {
			probeCtx.clearRect(0, 0, frameSize, frameSize);
			probeCtx.drawImage(img, col * frameSize, 0, frameSize, frameSize, 0, 0, frameSize, frameSize);
			const px = probeCtx.getImageData(0, 0, frameSize, frameSize).data;
			let minX = frameSize, minY = frameSize, maxX = -1, maxY = -1;
			for (let y = 0; y < frameSize; y++) {
				for (let x = 0; x < frameSize; x++) {
					if (px[(y * frameSize + x) * 4 + 3] > 0) {
						if (x < minX) minX = x;
						if (x > maxX) maxX = x;
						if (y < minY) minY = y;
						if (y > maxY) maxY = y;
					}
				}
			}
			return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
		};

		const columns = Math.max(1, Math.floor(img.width / frameSize));
		let box = null;
		let chosen = 0;
		for (let col = 0; col < columns && !box; col++) {
			box = boundsOfFrame(col);
			chosen = col;
		}
		if (!box) {
			URL.revokeObjectURL(url);
			return;
		}

		// Whole-number scale so pixels stay square; bottom-align so characters stand on the same line
		const scale = Math.max(1, Math.floor(Math.min(canvas.width / box.w, canvas.height / box.h)));
		const dw = box.w * scale;
		const dh = box.h * scale;
		const dx = Math.floor((canvas.width - dw) / 2);
		const dy = canvas.height - dh - 2;
		const sx = chosen * frameSize + box.x;
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(img, sx, box.y, box.w, box.h, dx, dy, dw, dh);
		URL.revokeObjectURL(url);
	};
	img.onerror = () => URL.revokeObjectURL(url);
	img.src = url;
}

const frameSize = 64;
const numAnimations = 56;
const animationSpeed = 175;

const framesPerAnimationArray = [6, 6, 6, 6, 6, 6, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 6, 8, 8, 8, 1, 1, 1, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 9, 8, 9, 8, 8, 8, 2, 2, 2, 6, 6, 6];

const drawPositions = {
	Player_Base: [0, 0],
	Chest: [0, 0],
	Legs: [0, 0],
	Feet: [0, 0],
	Hands: [0, 0],
	Head: [0, 0],
	Accessories: [0, 0],
	Player_Mounts: [0, 50],
	Tools: [0, 0],
};

// Generic offsets for tool types regardless of folder
const toolTypeOffsets = {
	Sword: [0, 6],
	Tools: [0, 32],
	Bow: [0, 29],
	Fishing_Rod: [0, 44],
	Lantern_Idle: [0, 20],
	Lantern_Running: [0, 23],
	Torch_Idle: [0, 20],
	Torch_Running: [0, 23],
};

const toolFolderFileOffsets = {
	// Folder-specific overrides can still be added here if needed
};

const meleeToolNames = ["Sword"]; // Add all melee tool base names you have
const rangedToolNames = ["Bow"]; // Add all ranged tool base names you have
const fishingToolNames = ["Fishing_Rod"]; // Add all fishing tool base names you have
const utilityToolNames = ["Tools"]; // Add all utility tool base names you have
const idleToolNames = ["Idle"]; // Add all idle tool base names you have
const runningToolNames = ["Running"]; // Add all running tool base names you have

const mountAnimations = [50, 51, 52, 53, 54, 55, 56];

const meleeAnimations = [6, 7, 8, 9, 10, 11, 12, 13, 14];
const rangedAnimations = [29, 30, 31];
const fishingAnimations = [44, 45, 46, 47, 48, 49];
const utilityAnimations = [32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43];
const idleAnimations = [20, 21, 22];
const runningAnimations = [23, 24, 25];

// ---------------- Image caching & loader ----------------
const imageCache = new Map();

/**

* Load images from file objects (uses a Map cache keyed by File object reference).
* Returns array of { img, x, y } results (skips nulls).
  */
async function loadImages(imgFiles) {
	const results = await Promise.all(
		(imgFiles || []).map(async (imageData) => {
			const { file } = imageData;
			if (!file) return null; // skip empty

			// Use cached image if exists (File objects are usable as keys while page loaded)
			if (imageCache.has(file)) {
				return { ...imageData, img: imageCache.get(file) };
			}

			// Otherwise, load it and cache
			return new Promise((resolve, reject) => {
				const img = new Image();
				img.crossOrigin = "anonymous";
				img.onload = () => {
					// cache the Image instance (keeps the bitmap in memory; good for repeated draws)
					imageCache.set(file, img);
					// We can revoke the objectURL after load - img keeps the data.
					try {
						if (img.src && img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
					} catch (e) {
						// ignore revoke errors
					}
					resolve({ ...imageData, img });
				};
				img.onerror = (e) => {
					console.warn("Image failed to load", file, e);
					reject(e);
				};
				img.src = URL.createObjectURL(file);
			});
		}),
	);

	return results.filter((r) => r !== null); // remove nulls
}

// ---------------- Helpers used by draw() ----------------
async function renderBodyFromFiles(imgFiles) {
	const loadedImages = await loadImages(imgFiles);
	bodyCtx.clearRect(0, 0, bodyCanvas.width, bodyCanvas.height);
	loadedImages.forEach(({ img, x, y }) => bodyCtx.drawImage(img, x, y));
}

async function renderToolsFromFiles(imgFiles) {
	const loadedImages = await loadImages(imgFiles);
	toolsCtx.clearRect(0, 0, toolsCanvas.width, toolsCanvas.height);
	loadedImages.forEach(({ img, x, y }) => toolsCtx.drawImage(img, x, y));
}

// ---------------- hasSelectedTool with caching ----------------
// Global cache map
const toolCheckCache = new Map();

/**

* Check if any selected tools match a given set of names within folders.
* Uses caching for repeated checks. Call clearToolCheckCache() when selections change.
*
* @param {string|string[]} folderNames - Folder(s) to check
* @param {string|string[]} toolNames - Tool name(s) to look for
* @returns {boolean} True if at least one tool is selected
  */
/**
 * Check if any selected tools match a given set of names across ALL folders.
 */
function hasSelectedTool(toolNames) {
	const names = Array.isArray(toolNames) ? toolNames : [toolNames];

	const cacheKey = "all|" + names.join(",");
	if (toolCheckCache.has(cacheKey)) return toolCheckCache.get(cacheKey);

	const result = Object.keys(selectedToolsFolder).some((folder) => {
		const selectedIndices = selectedToolsFolder[folder];
		const toolList = toolsByFolder[folder] || [];
		if (!selectedIndices || !toolList) return false;

		return selectedIndices.some((rawIdx) => {
			const idx = Number(rawIdx);
			if (!Number.isFinite(idx) || idx === 0) return false;
			const toolName = toolList[idx]?.name || "";
			return names.some((name) => name && toolName.includes(name));
		});
	});

	toolCheckCache.set(cacheKey, result);
	return result;
}

function clearToolCheckCache() {
	toolCheckCache.clear();
}

// ---------------- Central animation scheduler ----------------
/**

* Single scheduler that drives:
* * combined-anim preview canvases (small canvases generated from body/tools canvases)
* * demo canvases that draw frames from final_canvas (walk/roll/horse previews)
*
* Each registered task has:
* { type: 'combined'|'demo', canvas, drawFn, frameCount, frames (array), currentFrame, lastAdvance }
  */
const animationTasks = [];
let schedulerRunning = false;
let schedulerLastTimestamp = 0;

function schedulerRegisterTask(task) {
	// task: { id?, canvas, drawFn (timestamp->void), frameTime (ms) }
	animationTasks.push(Object.assign({ currentFrame: 0, lastAdvance: 0 }, task));
}

function schedulerClearTasks() {
	animationTasks.length = 0;
}

/**

* Main loop. Uses requestAnimationFrame, respects document.visibilityState.
  */
function animatePreviews(timestamp) {
	if (!schedulerRunning) return; // allow external stop
	if (!schedulerLastTimestamp) schedulerLastTimestamp = timestamp;

	// If tab hidden, skip updates (but still leave scheduler running so it can resume)
	if (document.hidden) {
		schedulerLastTimestamp = timestamp;
		requestAnimationFrame(animatePreviews);
		return;
	}

	const delta = timestamp - schedulerLastTimestamp;

	// Update each task: call task.drawFn with timestamp and task object
	for (let t of animationTasks) {
		// Each task provides a draw function responsible for advancing frames if needed.
		try {
			t.drawFn(timestamp, t);
		} catch (e) {
			console.error("Animation task draw error", e);
		}
	}

	schedulerLastTimestamp = timestamp;
	requestAnimationFrame(animatePreviews);
}

function startScheduler() {
	if (schedulerRunning) return;
	schedulerRunning = true;
	schedulerLastTimestamp = 0;
	requestAnimationFrame(animatePreviews);
}

function stopScheduler() {
	schedulerRunning = false;
}

// Pause/resume with tab visibility
document.addEventListener("visibilitychange", () => {
	if (document.hidden) {
		// we pause heavy updates by not advancing frames (scheduler still runs but early-returns)
	} else {
		// resume: ensure scheduler is running
		startScheduler();
	}
});

// ---------------- Primary draw() (uses cache) ----------------
async function draw() {
	// clear per-draw caches that depend on selection
	clearToolCheckCache();

	if (window.selectedAnimations) {
		window.selectedAnimations.clear();
	}

	// Clear canvases
	bodyCtx.clearRect(0, 0, bodyCanvas.width, bodyCanvas.height);
	toolsCtx.clearRect(0, 0, toolsCanvas.width, toolsCanvas.height);

	const bodyImgFiles = [];
	const toolsImgFiles = [];
	const selectedToolDetails = []; // To keep track of individual tools

	// Collect function for body parts
	function collect(arr, selected, name) {
		if (!Array.isArray(arr) || !Array.isArray(arr[0])) return;
		if (arr === mounts && selected[0] === 0) return;
		selected.forEach((index) => {
			const fileObj = arr[0][index];
			if (index > 0 && fileObj && fileObj.file) {
				let [x, y] = drawPositions[name] || [0, 0];
				bodyImgFiles.push({ file: fileObj.file, x: x * frameSize, y: y * frameSize });
			}
		});
	}

	collect(playerBase, selectedPlayerBase, "Player_Base");
	collect(chest, selectedChest, "Chest");
	collect(legs, selectedLegs, "Legs");
	collect(feet, selectedFeet, "Feet");
	collect(hands, selectedHands, "Hands");
	collect(head, selectedHead, "Head");
	collect(accessories, selectedAccessories, "Accessories");
	collect(mounts, selectedMounts, "Player_Mounts");

	// Collect tools
	Object.keys(toolsByFolder).forEach((folder) => {
		const toolList = toolsByFolder[folder] || [];
		const selectedList = selectedToolsFolder[folder] || [];
		selectedList.forEach((index) => {
			const fileObj = toolList[index];
			if (index > 0 && fileObj && fileObj.file) {
				const toolName = fileObj.name.split(".")[0];

				// Try to find an offset: first check folder overrides, then generic tool types
				let [tx, ty] = [0, 0];
				const folderOffsets = toolFolderFileOffsets[folder];
				if (folderOffsets && (folderOffsets[toolName] || folderOffsets["default"])) {
					[tx, ty] = folderOffsets[toolName] || folderOffsets["default"];
				} else {
					// Lookup based on tool type in the filename
					for (const [type, offset] of Object.entries(toolTypeOffsets)) {
						if (toolName.includes(type)) {
							[tx, ty] = offset;
							break;
						}
					}
				}

				const toolData = {
					file: fileObj.file,
					x: tx * frameSize,
					y: ty * frameSize,
					folder: folder,
					name: toolName,
				};
				toolsImgFiles.push(toolData);
				selectedToolDetails.push(toolData);
			}
		});
	});

	// Use the image cache loader then draw
	const [loadedBodyImages, loadedToolsImages] = await Promise.all([loadImages(bodyImgFiles), loadImages(toolsImgFiles)]);

	// Draw cached body images
	loadedBodyImages.forEach(({ img, x, y }) => {
		bodyCtx.drawImage(img, x, y);
	});

	// Draw cached tool images
	// Note: toolsCtx will still have ALL tools merged for internal use if needed,
	// but exporters will use individual images.
	loadedToolsImages.forEach(({ img, x, y }) => {
		toolsCtx.drawImage(img, x, y);
	});

	// Store for use in export/previews
	window.currentLoadedTools = loadedToolsImages;

	// Rebuild exported animation and UI
	createCombinedAnimationsPerAnimation();
	setupAnimationClickListeners();
	createFullExportedCanvasFromActiveAnimations();
	setupCustomDisplay();
}

// ---------------- Combined previews & demo registration ----------------
function createCombinedAnimationsPerAnimation() {
	// Clear scheduler tasks and rebuilt set of tasks
	const container = document.getElementById("animationsCombined");
	if (!container) return;
	container.innerHTML = "";
	schedulerClearTasks(); // we'll re-register combined animation tasks and demo tasks later in setupCustomDisplay

	const skipMounts = selectedMounts.length === 1 && selectedMounts[0] === 0;
	const hasMelee = hasSelectedTool(meleeToolNames);
	const hasRanged = hasSelectedTool(rangedToolNames);
	const hasFishing = hasSelectedTool(fishingToolNames);
	const hasUtility = hasSelectedTool(utilityToolNames);
	const hasIdle = hasSelectedTool(idleToolNames);
	const hasRunning = hasSelectedTool(runningToolNames);

	for (let animIndex = 0; animIndex < numAnimations; animIndex++) {
		if (skipMounts && mountAnimations.includes(animIndex)) {
			const hr = document.getElementById("horse_ride_canvas");
			if (hr) hr.style.display = "none";
			continue;
		} else {
			const hr = document.getElementById("horse_ride_canvas");
			if (hr) hr.style.display = "inline-block";
		}

		// Define tool categories
		const isMelee = meleeAnimations.includes(animIndex);
		const isRanged = rangedAnimations.includes(animIndex);
		const isFishing = fishingAnimations.includes(animIndex);
		const isUtility = utilityAnimations.includes(animIndex);
		const isIdleHold = idleAnimations.includes(animIndex);
		const isRunHold = runningAnimations.includes(animIndex);
		const isToolAction = isMelee || isRanged || isFishing || isUtility || isIdleHold || isRunHold;

		// Filter tools that apply to this animation
		const activeTools = isToolAction
			? (window.currentLoadedTools || []).filter((tool) => {
					const toolName = tool.name || "";
					if (isMelee) return meleeToolNames.some((n) => toolName.includes(n));
					if (isRanged) return rangedToolNames.some((n) => toolName.includes(n));
					if (isFishing) return fishingToolNames.some((n) => toolName.includes(n));
					if (isUtility) return utilityToolNames.some((n) => toolName.includes(n));
					if (isIdleHold) return idleToolNames.some((n) => toolName.includes(n));
					if (isRunHold) return runningToolNames.some((n) => toolName.includes(n));
					return false;
				})
			: [];

		// For tool animations, skip if no tool is selected for the action
		if (isToolAction && activeTools.length === 0) continue;

		// We only generate multiple rows for explicit tool actions
		const toolsToLoop = isToolAction ? activeTools : [null];

		toolsToLoop.forEach((tool, toolIdx) => {
			const frameCount = framesPerAnimationArray[animIndex] || 0;
			if (frameCount <= 0) return;

			// Build combined frames for this animation index
			const combinedFrames = [];
			const bodyFirst = bodyFirstAnimations.includes(animIndex);

			for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
				const combinedCanvas = document.createElement("canvas");
				combinedCanvas.width = frameSize;
				combinedCanvas.height = frameSize;
				const combinedCtx = combinedCanvas.getContext("2d");

				// Draw body and the specific tool
				if (bodyFirst) {
					combinedCtx.drawImage(bodyCanvas, frameIndex * frameSize, animIndex * frameSize, frameSize, frameSize, 0, 0, frameSize, frameSize);
					if (tool) {
						combinedCtx.drawImage(tool.img, frameIndex * frameSize + tool.x, animIndex * frameSize - tool.y, frameSize, frameSize, 0, 0, frameSize, frameSize);
					}
				} else {
					if (tool) {
						combinedCtx.drawImage(tool.img, frameIndex * frameSize + tool.x, animIndex * frameSize - tool.y, frameSize, frameSize, 0, 0, frameSize, frameSize);
					}
					combinedCtx.drawImage(bodyCanvas, frameIndex * frameSize, animIndex * frameSize, frameSize, frameSize, 0, 0, frameSize, frameSize);
				}

				if (document.getElementById("toggleNumbers")?.checked) {
					combinedCtx.fillStyle = "white";
					combinedCtx.font = "12px VT323";
					combinedCtx.fillText(animIndex, 2, 10);
				}

				combinedFrames.push(combinedCanvas);
			}

			// create preview canvas
			const animCanvas = document.createElement("canvas");
			animCanvas.id = `combined-anim-${animIndex}-${toolIdx}`;
			animCanvas.width = frameSize;
			animCanvas.height = frameSize;
			animCanvas.dataset.animIndex = animIndex;
			animCanvas.dataset.toolName = tool ? tool.name : "";
			animCanvas.classList.add("combined-preview");
			container.appendChild(animCanvas);

			// register this preview to the scheduler
			schedulerRegisterTask({
				id: `combined-${animIndex}-${toolIdx}`,
				canvas: animCanvas,
				frames: combinedFrames,
				frameCount: combinedFrames.length,
				frameTime: animationSpeed,
				drawFn: (timestamp, task) => {
					const now = timestamp || performance.now();
					if (!task.lastAdvance) task.lastAdvance = now;
					const elapsed = now - task.lastAdvance;
					if (!task.currentFrame && task.currentFrame !== 0) task.currentFrame = 0;
					if (elapsed >= (task.frameTime || animationSpeed)) {
						task.currentFrame = (task.currentFrame + 1) % task.frameCount;
						task.lastAdvance = now;
					}
					const ctx = task.canvas.getContext("2d");
					ctx.clearRect(0, 0, task.canvas.width, task.canvas.height);
					ctx.drawImage(task.frames[task.currentFrame], 0, 0);
				},
			});
		});
	}

	// After building combined previews, register demo tasks in setupCustomDisplay() which expects combined previews exist.
	// start scheduler
	startScheduler();
}

// ---------------- Demo previews registration (moved into scheduler) ----------------
function setupCustomDisplay() {
	document.getElementById("animationsWithBackground").style.display = "block";

	// build demo configs
	const demos = [
		{
			canvasId: "walk_idle_canvas",
			rows: walkIdleRows,
			animations: [
				{ name: "idle_up", rowIndex: 2, x: 75, y: 50, frames: 4 },
				{ name: "idle_down", rowIndex: 0, x: 75, y: 100, frames: 4 },
				{ name: "idle_left", rowIndex: 1, x: 50, y: 75, frames: 4, flip: true },
				{ name: "idle_right", rowIndex: 1, x: 100, y: 75, frames: 4 },
				{ name: "walk_up", rowIndex: 5, x: 75, y: 10, frames: 4 },
				{ name: "walk_down", rowIndex: 3, x: 75, y: 140, frames: 4 },
				{ name: "walk_left", rowIndex: 4, x: 10, y: 75, frames: 4, flip: true },
				{ name: "walk_right", rowIndex: 4, x: 140, y: 75, frames: 4 },
			],
		},
		{
			canvasId: "horse_ride_canvas",
			rows: horseRidingRows,
			animations: [
				{ name: "horseRide_up", rowIndex: 2, x: 75, y: 50, frames: 2 },
				{ name: "horseRide_down", rowIndex: 0, x: 75, y: 100, frames: 2 },
				{ name: "horseRide_left", rowIndex: 1, x: 50, y: 75, frames: 2, flip: true },
				{ name: "horseRide_right", rowIndex: 1, x: 100, y: 75, frames: 2 },
				{ name: "horseRun_up", rowIndex: 5, x: 75, y: 10, frames: 6 },
				{ name: "horseRun_down", rowIndex: 3, x: 75, y: 140, frames: 6 },
				{ name: "horseRun_left", rowIndex: 4, x: 10, y: 75, frames: 6, flip: true },
				{ name: "horseRun_right", rowIndex: 4, x: 140, y: 75, frames: 6 },
			],
		},
		{
			canvasId: "roll_jump_canvas",
			rows: rollJumpRows,
			animations: [
				{ name: "roll_up", rowIndex: 2, x: 75, y: 50, frames: 8 },
				{ name: "roll_down", rowIndex: 0, x: 75, y: 100, frames: 8 },
				{ name: "roll_left", rowIndex: 1, x: 50, y: 75, frames: 8, flip: true },
				{ name: "roll_right", rowIndex: 1, x: 100, y: 75, frames: 8 },
				{ name: "jump_up", rowIndex: 5, x: 75, y: 10, frames: 4 },
				{ name: "jump_down", rowIndex: 3, x: 75, y: 140, frames: 4 },
				{ name: "jump_left", rowIndex: 4, x: 10, y: 75, frames: 4, flip: true },
				{ name: "jump_right", rowIndex: 4, x: 140, y: 75, frames: 4 },
			],
		},
	];

	// The demo drawing relies on the exported sprite sheet (#final_canvas).
	// We'll register each demo canvas and its animations into the scheduler.
	const spriteSheet = document.getElementById("final_canvas");
	const backgroundImage = new Image();
	backgroundImage.crossOrigin = "anonymous";
	backgroundImage.src = "https://raw.githubusercontent.com/HeCodes2Much/Cute-Fantasy-RPG-Player-Generator/refs/heads/main/background.png";

	// Remove any existing demo tasks first
	// (We clear all tasks earlier in createCombinedAnimationsPerAnimation() so just re-register now.)
	demos.forEach((demo) => {
		const ctxElem = document.getElementById(demo.canvasId);
		if (!ctxElem) return;
		const ctx = ctxElem.getContext("2d");

		// Register a single scheduler task for this entire demo canvas.
		schedulerRegisterTask({
			id: `demo-${demo.canvasId}`,
			canvas: ctxElem,
			frameTime: 1000 / 60, // we'll use internal per-animation timers; but tick often to keep framerate smooth
			drawFn: (timestamp, task) => {
				// draw background
				const c = task.canvas;
				const ctx = c.getContext("2d");
				ctx.clearRect(0, 0, c.width, c.height);
				if (backgroundImage.complete) ctx.drawImage(backgroundImage, 0, 0, c.width, c.height);

				// Each animation in the demo has its own timing state inside the anim object
				demo.animations.forEach((anim) => {
					// initialize per-anim state
					anim._lastAdvance = anim._lastAdvance || timestamp || performance.now();
					anim._currentFrame = anim._currentFrame || 0;
					const now = timestamp || performance.now();
					const elapsed = now - anim._lastAdvance;
					const msPerFrame = animationSpeed; // use same animationSpeed for demo frames to keep consistent
					if (elapsed >= msPerFrame) {
						anim._currentFrame = (anim._currentFrame + 1) % anim.frames;
						anim._lastAdvance = now;
					}

					// spriteSheet may not exist yet (final_canvas). Guard usage.
					if (!spriteSheet) return;

					ctx.save();
					if (anim.flip) {
						ctx.translate(anim.x + frameSize, anim.y);
						ctx.scale(-1, 1);
						ctx.drawImage(spriteSheet, anim._currentFrame * frameSize, (demo.rows[anim.rowIndex] || 0) * frameSize, frameSize, frameSize, 0, 0, frameSize, frameSize);
					} else {
						ctx.drawImage(spriteSheet, anim._currentFrame * frameSize, (demo.rows[anim.rowIndex] || 0) * frameSize, frameSize, frameSize, anim.x, anim.y, frameSize, frameSize);
					}
					ctx.restore();
				});
			},
		});
	});

	// start scheduler (if not running)
	startScheduler();
}

// Global animation references for scheduler
const bodyLastAnimations = [12, 13, 14, 22, 25, 31, 34, 37, 40, 43, 48, 49, 51, 55]; // whatever numbers should be last
const bodyFirstAnimations = Array.from({ length: 56 }, (_, i) => i).filter((i) => !bodyLastAnimations.includes(i));
let toolsFirstAnimations = [];
let animationsCount = 0;

// ---------------- Final export canvas creation ----------------
function createFullExportedCanvasFromActiveAnimations() {
	try {
		const container = document.getElementById("animationsCombined");
		if (!container) {
			console.warn("No #animationsCombined container found.");
			return;
		}

		// Use the in-memory bodyCanvas/toolsCanvas (they are drawn by draw())
		if (!bodyCanvas || !toolsCanvas) {
			console.error("body_canvas or tools_canvas not found.");
			return;
		}

		// Gather combined-anim canvases indices from DOM
		const animCanvases = Array.from(container.querySelectorAll("canvas"));
		let animIndices = [
			...new Set(
				animCanvases
					.map((c) => {
						const m = c.id.match(/combined-anim-(\d+)/);
						return m ? parseInt(m[1], 10) : NaN;
					})
					.filter((i) => Number.isFinite(i)),
			),
		];

		const selectedAnimArray = Array.from(window.selectedAnimations || []);
		if (selectedAnimArray.length > 0) {
			animIndices = animIndices.filter((i) => selectedAnimArray.includes(i));
		}

		if (animIndices.length === 0) {
			const skipMounts = selectedMounts.length === 1 && selectedMounts[0] === 0;
			const hasMelee = hasSelectedTool(meleeToolNames);
			const hasRanged = hasSelectedTool(rangedToolNames);
			const hasFishing = hasSelectedTool(fishingToolNames);
			const hasUtility = hasSelectedTool(utilityToolNames);
			const hasIdle = hasSelectedTool(idleToolNames);
			const hasRunning = hasSelectedTool(runningToolNames);

			for (let animIndex = 0; animIndex < numAnimations; animIndex++) {
				if (skipMounts && mountAnimations.includes(animIndex)) continue;
				if (!hasMelee && meleeAnimations.includes(animIndex)) continue;
				if (!hasRanged && rangedAnimations.includes(animIndex)) continue;
				if (!hasFishing && fishingAnimations.includes(animIndex)) continue;
				if (!hasUtility && utilityAnimations.includes(animIndex)) continue;
				if (!hasIdle && idleAnimations.includes(animIndex)) continue;
				if (!hasRunning && runningAnimations.includes(animIndex)) continue;
				animIndices.push(animIndex);
			}
		}

		if (animIndices.length === 0) {
			console.warn("No animations detected to export.");
			return;
		}

		animIndices = [...new Set(animIndices)]; // Double ensure deduped

		const animFrameData = [];
		let maxFrames = 0;
		for (const animIndex of animIndices) {
			const frameCount = framesPerAnimationArray[animIndex];
			if (!frameCount || frameCount <= 0) continue;

			// Define tool categories
			const isMelee = meleeAnimations.includes(animIndex);
			const isRanged = rangedAnimations.includes(animIndex);
			const isFishing = fishingAnimations.includes(animIndex);
			const isUtility = utilityAnimations.includes(animIndex);
			const isIdleHold = idleAnimations.includes(animIndex);
			const isRunHold = runningAnimations.includes(animIndex);
			const isToolAction = isMelee || isRanged || isFishing || isUtility || isIdleHold || isRunHold;

			// Filter tools that apply to this animation
			const activeTools = isToolAction
				? (window.currentLoadedTools || []).filter((tool) => {
						const toolName = tool.name || "";
						if (isMelee) return meleeToolNames.some((n) => toolName.includes(n));
						if (isRanged) return rangedToolNames.some((n) => toolName.includes(n));
						if (isFishing) return fishingToolNames.some((n) => toolName.includes(n));
						if (isUtility) return utilityToolNames.some((n) => toolName.includes(n));
						if (isIdleHold) return idleToolNames.some((n) => toolName.includes(n));
						if (isRunHold) return runningToolNames.some((n) => toolName.includes(n));
						return false;
					})
				: [];

			const toolsToLoop = isToolAction ? activeTools : [null];
			toolsToLoop.forEach((tool) => {
				animFrameData.push({ animIndex, frameCount, tool });
				if (frameCount > maxFrames) maxFrames = frameCount;
			});
		}

		if (animFrameData.length === 0) {
			console.warn("No valid animation frames found to export.");
			return;
		}

		const showNumbers = document.getElementById("toggleNumbers")?.checked === true;
		const finalCanvas = document.createElement("canvas");
		finalCanvas.id = "final_canvas";
		finalCanvas.className = "final_canvas";
		finalCanvas.width = (maxFrames + (showNumbers ? 1 : 0)) * frameSize;
		finalCanvas.height = animFrameData.length * frameSize;

		const finalCtx = finalCanvas.getContext("2d");
		if (finalCtx) finalCtx.imageSmoothingEnabled = false;

		const bodyFirstArray = Array.isArray(window.bodyFirstAnimations) ? window.bodyFirstAnimations : [];

		walkIdleRows.splice(0, walkIdleRows.length);
		rollJumpRows.splice(0, rollJumpRows.length);
		horseRidingRows.splice(0, horseRidingRows.length);

		for (let row = 0; row < animFrameData.length; row++) {
			const { animIndex, frameCount, tool } = animFrameData[row];
			const bodyFirst = bodyFirstArray.includes(animIndex);
			const dy = row * frameSize;

			for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
				const sx = frameIndex * frameSize;
				const sy = animIndex * frameSize;
				const dx = frameIndex * frameSize;

				if (bodyFirst) {
					finalCtx.drawImage(bodyCanvas, sx, sy, frameSize, frameSize, dx, dy, frameSize, frameSize);
					if (tool) {
						finalCtx.drawImage(tool.img, sx + tool.x, sy - tool.y, frameSize, frameSize, dx, dy, frameSize, frameSize);
					}
				} else {
					if (tool) {
						finalCtx.drawImage(tool.img, sx + tool.x, sy - tool.y, frameSize, frameSize, dx, dy, frameSize, frameSize);
					}
					finalCtx.drawImage(bodyCanvas, sx, sy, frameSize, frameSize, dx, dy, frameSize, frameSize);
				}
			}
			if (showNumbers) {
				const numX = maxFrames * frameSize + frameSize / 2;
				finalCtx.fillStyle = "#fff";
				finalCtx.font = `${Math.floor(frameSize * 0.3)}px monospace`;
				finalCtx.textAlign = "center";
				finalCtx.textBaseline = "middle";
				finalCtx.fillText(animIndex, numX, dy + frameSize / 2);
			}
			animationsCount = row;

			function inRange(value, min, max) {
				return value >= min && value <= max;
			}

			if (inRange(animIndex, 0, 5)) {
				walkIdleRows.push(row);
			} else if (inRange(animIndex, 17, 19) || inRange(animIndex, 26, 28)) {
				rollJumpRows.push(row);
			} else if (inRange(animIndex, 50, 55)) {
				horseRidingRows.push(row);
			}
		}

		const exportContainer = document.getElementById("final-exported-canvas");
		if (!exportContainer) {
			console.error("#final-exported-canvas not found.");
			return;
		}
		const oldCanvas = exportContainer.querySelector("#final_canvas");
		if (oldCanvas) exportContainer.replaceChild(finalCanvas, oldCanvas);
		else exportContainer.appendChild(finalCanvas);

		console.log("Export complete — final_canvas appended to #final-exported-canvas");
		return finalCanvas;
	} catch (err) {
		console.error("Error while creating export:", err);
	}
}

// ---------------- Download button ----------------
const downloadButton = document.getElementById("download-sprite");
if (downloadButton) {
	downloadButton.addEventListener("click", () => {
		const finalCanvas = document.getElementById("final_canvas");
		if (!finalCanvas) {
			alert("Canvas not ready yet!");
			return;
		}
		const dataURL = finalCanvas.toDataURL("image/png");

		const link = document.createElement("a");
		link.href = dataURL;
		link.download = "sprite-sheet.png";
		link.click();
	});
}

// ---------------- Selected animations set & click handlers ----------------

// ---------------- Selected animations set & click handlers ----------------
window.selectedAnimations = new Set();

function setupAnimationClickListeners() {
	document.querySelectorAll('[id^="combined-anim-"]').forEach((canvas) => {
		canvas.style.cursor = "pointer"; // show pointer cursor on hover

		canvas.removeEventListener("click", canvas._clickHandler || (() => {}));
		const handler = () => {
			const animNum = parseInt(canvas.dataset.animIndex, 10);
			if (isNaN(animNum)) return;

			if (window.selectedAnimations.has(animNum)) {
				window.selectedAnimations.delete(animNum);
				// We need to unselect ALL previews with this animIndex
				document.querySelectorAll(`[data-anim-index="${animNum}"]`).forEach((c) => c.classList.remove("selected"));
			} else {
				window.selectedAnimations.add(animNum);
				// We need to select ALL previews with this animIndex
				document.querySelectorAll(`[data-anim-index="${animNum}"]`).forEach((c) => c.classList.add("selected"));
			}
			console.log("Selected animations:", Array.from(window.selectedAnimations));
			createFullExportedCanvasFromActiveAnimations();
		};
		canvas._clickHandler = handler;
		canvas.addEventListener("click", handler);
	});
}

// ---------------- Initialize scheduler at file load ----------------
// Start scheduler (it will early-return if tab hidden)
startScheduler();
