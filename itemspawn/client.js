"use strict";

const MAX_BLIPS = 40;     // the game has only 75 blips for everything
const BLIP_COLOUR = COLOUR_LIME;

let points = [];
let blips = new Map();    // spawn index => blip
let timer = null;
let dropsEnabled = false; // set by the server according to config.json
let actions = {};         // key code => function
let bound = new Set();    // each key is bound only once

// key names from config.json: letter, digit or "f1" to "f12"
function keyCode(name) {
	let key = String(name).toLowerCase();
	let f = /^f([1-9]|1[0-2])$/.exec(key);
	if (f) return 0x4000003A + Number(f[1]) - 1;
	if (/^[a-z0-9]$/.test(key)) return key.charCodeAt(0);
	console.warn(`[itemspawn] unknown key: ${name}`);
	return null;
}

addNetworkHandler("is.keys", function (text, drops) {
	dropsEnabled = drops;
	let keys = Object.assign({ swap: "e", addSpawn: "f5", deleteSpawn: "f6", debug: "f7" }, JSON.parse(text));
	let handlers = {
		swap: swapWeapon,
		addSpawn: () => triggerNetworkEvent("is.add"),
		deleteSpawn: () => triggerNetworkEvent("is.delete"),
		debug: () => triggerNetworkEvent("is.debug"),
	};
	actions = {};
	Object.keys(handlers).forEach(name => {
		let code = keyCode(keys[name]);
		if (code == null) return;
		if (actions[code]) console.warn(`[itemspawn] key ${keys[name]} is used twice`);
		actions[code] = handlers[name];
		if (!bound.has(code)) {
			bound.add(code);
			bindKey(code, KEYSTATE_DOWN, () => { if (actions[code]) actions[code](); });
		}
	});
});

addEventHandler("OnPickupCollected", function (event, pickup, ped) {
	if (!pickup || ped != localPlayer) return;
	triggerNetworkEvent("is.collected", pickup.id);
});

function applyAmmo(element) {
	let ammo = element ? element.getData("is.ammo") : null;
	if (ammo == null) return;
	try {
		element.quantity = ammo;
	} catch (err) {
		console.warn(`[itemspawn] cannot set ammo: ${err.message}`);
	}
}

addEventHandler("OnElementStreamIn", function (event, element) {
	applyAmmo(element);
});

// The game won't pick up another weapon into an occupied slot; we ask the server for a key swap
function swapWeapon() {
	if (!localPlayer || localPlayer.vehicle || localPlayer.health <= 0) return;
	let me = localPlayer.position;
	let pickup = getPickups().find(p => p.getData("is.weapon") != null &&
		(p.position.x - me.x) ** 2 + (p.position.y - me.y) ** 2 <= 2.25 && Math.abs(p.position.z - me.z) <= 2);
	if (pickup) triggerNetworkEvent("is.swap", pickup.id);
}

addNetworkHandler("is.give", function (weaponId, ammo) {
	if (localPlayer) localPlayer.giveWeapon(weaponId, ammo, true);
});

addNetworkHandler("is.take", function (weaponId) {
	// small delay so the game manages to add the weapon first
	setTimeout(() => {
		if (localPlayer && typeof localPlayer.takeWeapon == "function") localPlayer.takeWeapon(weaponId);
		else console.warn("[itemspawn] takeWeapon is not available");
	}, 300);
});

function clearBlips() {
	blips.forEach(blip => destroyElement(blip));
	blips.clear();
}

// shows only the nearest spawns
function refreshBlips() {
	if (!localPlayer) return;
	let me = localPlayer.position;
	let d = i => (points[i][0] - me.x) ** 2 + (points[i][1] - me.y) ** 2;
	let wanted = new Set(points.map((p, i) => i).sort((a, b) => d(a) - d(b)).slice(0, MAX_BLIPS));

	blips.forEach((blip, i) => {
		if (!wanted.has(i)) {
			destroyElement(blip);
			blips.delete(i);
		}
	});
	wanted.forEach(i => {
		if (!blips.has(i)) {
			let blip = gta.createBlip(new Vec3(points[i][0], points[i][1], points[i][2]), 0, 2, BLIP_COLOUR);
			if (!blip) return;
			// same as in v-playerblips: so the blip doesn't disappear with distance
			blip.streamInDistance = 999998;
			blip.streamOutDistance = 999999;
			blips.set(i, blip);
		}
	});
}

// timer runs only in debug mode
addNetworkHandler("is.spawns", function (text) {
	points = JSON.parse(text);
	clearBlips();
	if (timer != null) clearInterval(timer);
	timer = null;
	if (points.length > 0) {
		refreshBlips();
		timer = setInterval(refreshBlips, 1000);
	}
});

// --- drops from the dead ------------------------------------------------------

// The victim's weapon and ammo are still readable at the moment of death, so a
// one-off reaction to death on peds synced by this client is enough.
addEventHandler("OnPedWasted", function (event, ped) {
	if (!dropsEnabled || localPlayer == null || !ped) return;
	if (ped != localPlayer && !ped.isSyncer) return;

	let weapon = ped.weapon;
	if (!(weapon > 0)) return;
	let known = typeof ped.getWeaponAmmunition == "function";
	let ammo = known ? ped.getWeaponAmmunition(weapon) : 0;
	if (known && weapon >= 12 && ammo <= 0) return; // empty gun, nothing to drop

	let p = ped.position;
	triggerNetworkEvent("is.drop", ped.id, weapon, ammo || 0, // 0 = unknown, server uses config
		typeof ped.skin != "undefined" ? ped.skin : -1, p.x, p.y, p.z);
});

bindEventHandler("OnResourceReady", thisResource, () => {
	getPickups().forEach(applyAmmo); // those that streamed in before the script
	triggerNetworkEvent("is.hello");
	setTimeout(() => triggerNetworkEvent("is.showblips"), 3000); // only once
});

bindEventHandler("OnResourceStop", thisResource, () => {
	if (timer != null) clearInterval(timer);
	clearBlips();
});