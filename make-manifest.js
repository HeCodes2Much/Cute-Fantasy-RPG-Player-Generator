// Writes Player/manifest.json: a list of every PNG inside the Player folder.
// The page reads this file to load the Player assets without an upload.
//
// Usage: node make-manifest.js   (Node 20.1+)
// Run it again whenever you add, remove or rename Player assets.

const fs = require("fs");
const path = require("path");

const playerDir = path.join(__dirname, "Player");

const pngs = fs
	.readdirSync(playerDir, { recursive: true })
	.map((p) => p.split(path.sep).join("/"))
	.filter((p) => p.endsWith(".png"))
	.sort();

fs.writeFileSync(path.join(playerDir, "manifest.json"), JSON.stringify(pngs, null, 2) + "\n");
console.log(`Wrote Player/manifest.json with ${pngs.length} PNG files.`);
