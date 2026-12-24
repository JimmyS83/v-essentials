"use strict";

const PICKUP_ONCE = 3;
const MAX_DEBUG_PICKUPS = 200; // the game can handle 336 pickups including weaponsdrop
const MAX_DROPS = 100;          // hard cap for drops, even with drops.maxDrops = 0
const DELETE_RADIUS = 6.0;
const EVICT_MARGIN = 1.25;   // an item is moved only when farther than playerRadius * this from all players
const WEAPON_MODELS = {1:259,2:260,3:261,4:262,5:263,6:264,7:265,8:266,9:267,10:268,11:269,12:270,14:271,15:272,
	17:274,18:275,19:277,20:278,21:279,22:281,23:282,24:283,25:284,26:280,27:276,28:285,29:286,30:287,31:288,32:289,33:290};

let config = null;
let spawns = [];
let spawnsBroken = false;   // on JSON error the file must not be overwritten
let active = new Map();     // spawn => { pickup, item, created }  (max 1 per spawn, nothing else grows)
let held = new Map();       // client index => [ {category, weapon} ]
let timer = null;
let readyAt = new WeakMap(); // outside the spawn object, so the time isn't saved to spawns.json
let debug = false;

// --- files ----------------------------------------------------------------

function readJson(file) {
	let text = loadTextFile(file);
	if (!text) return null;
	return JSON.parse(text.replace(/^\uFEFF/, ""));
}

const DEFAULTS = { spawnInterval: 10, spawnPerInterval: 3, respawnDelay: 20, itemLifetime: 180,
	maxActive: 40, minDistance: 25, minPlayerDistance: 15,
	playerRadius: 150 };

function isNumber(value) {
	return typeof value == "number" && isFinite(value);
}

function isValidSpawn(s) {
	return s != null && isNumber(s.x) && isNumber(s.y) && isNumber(s.z) &&
		(s.categories === undefined || Array.isArray(s.categories));
}

// invalid values would otherwise fail later, inside events and timers
function checkSections(data) {
	Object.keys(DROP_DEFAULTS).forEach(key => {
		let value = data.drops[key], def = DROP_DEFAULTS[key];
		let ok = Array.isArray(def) ? Array.isArray(value) :
			typeof def == "number" ? isNumber(value) : typeof value == "boolean";
		if (!ok) {
			console.warn(`[itemspawn] drops.${key} is invalid, using the default`);
			data.drops[key] = def;
		}
	});
	let limit = data.specialLimit;
	if (limit && !(Array.isArray(limit.categories) && isNumber(limit.max) && limit.max >= 1)) {
		console.warn("[itemspawn] specialLimit needs categories [ ... ] and max >= 1, limit disabled");
		data.specialLimit = null;
	}
}

// returns false when there is an error in one of the files
function load() {
	config = null; spawns = []; spawnsBroken = false;
	try {
		let data = readJson("config.json");
		if (!data || !data.categories || !Array.isArray(data.items)) throw new Error("missing categories or items");
		Object.keys(DEFAULTS).forEach(key => {
			if (!(typeof data[key] == "number" && data[key] >= 0)) data[key] = DEFAULTS[key];
		});
		data.preferNearPlayers = data.preferNearPlayers !== false; // missing = on
		if (data.spawnInterval < 1) data.spawnInterval = 1;
		data.maxActive = Math.min(data.maxActive, MAX_DEBUG_PICKUPS);
		data.items = data.items.filter(item => {
			item.model = item.model || WEAPON_MODELS[item.weapon];
			let category = data.categories[item.category];
			// a weight given as a string ("8") would break the random draw
			let ok = item.model && category && isNumber(item.weight) && item.weight >= 0 &&
				isNumber(category.weight) && category.weight >= 0;
			if (!ok) console.warn(`[itemspawn] Skipping item ${item.name} (model, category or weight)`);
			return ok;
		});
		data.drops = Object.assign({}, DROP_DEFAULTS, data.drops);
		checkSections(data);
		config = data;
		debug = !!config.debug;
	} catch (err) {
		console.error(`[itemspawn] config.json: ${err.message}`);
	}
	try {
		let list = readJson("spawns.json") || [];
		if (!Array.isArray(list)) throw new Error("expected a list [ ... ]");
		spawns = list.filter(isValidSpawn);
		spawns.forEach(s => delete s.readyAt); // leftover from an older version
		if (spawns.length != list.length) {
			// the valid ones are used, but the file is not overwritten
			throw new Error(`${list.length - spawns.length} spawn(s) without numeric x, y, z or with bad categories`);
		}
	} catch (err) {
		spawnsBroken = true;
		console.error(`[itemspawn] spawns.json: ${err.message}`);
	}
	return config != null && !spawnsBroken;
}

function saveSpawns() {
	if (!spawnsBroken) saveTextFile("spawns.json", JSON.stringify(spawns, null, "\t"));
}

// --- spawning -------------------------------------------------------------

function distance(a, b) {
	return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
}

function weighted(list, weightOf) {
	let roll = Math.random() * list.reduce((sum, e) => sum + weightOf(e), 0);
	return list.find(e => (roll -= weightOf(e)) < 0);
}

// "ignore" = spot whose item is about to be moved, so it doesn't count into the limits
function chooseItem(spawn, ignore) {
	let perItem = new Map(), perCategory = {};
	active.forEach((entry, spot) => {
		if (spot.drop || spot === ignore) return;
		perItem.set(entry.item, (perItem.get(entry.item) || 0) + 1);
		perCategory[entry.item.category] = (perCategory[entry.item.category] || 0) + 1;
	});

	let items = config.items.filter(item => {
		let category = config.categories[item.category];
		if (item.weight <= 0 || category.weight <= 0) return false;
		if (spawn.categories && spawn.categories.indexOf(item.category) == -1) return false;
		if (category.onlyTagged && !spawn.categories) return false;
		if (debug) return true;
		if (category.maxActive && (perCategory[item.category] || 0) >= category.maxActive) return false;
		return !item.maxActive || (perItem.get(item) || 0) < item.maxActive;
	});
	if (items.length == 0) return null;

	let names = Array.from(new Set(items.map(item => item.category)));
	let name = weighted(names, n => config.categories[n].weight);
	return weighted(items.filter(item => item.category == name), item => item.weight);
}

function isFree(spawn) {
	if (active.has(spawn)) return false;
	if (debug) return true;
	if (readyAt.get(spawn) > Date.now()) return false;
	for (let other of active.keys()) {
		if (!other.drop && distance(spawn, other) < config.minDistance) return false;
	}
	return getClients().every(client => client.player == null || distance(spawn, client.player.position) >= config.minPlayerDistance);
}

function createItem(spawn, item) {
	let pickup = gta.createPickup(item.model, new Vec3(spawn.x, spawn.y, spawn.z), PICKUP_ONCE);
	if (pickup == null) return false;
	// the server has no pickup.quantity, the client sets the ammo after stream-in
	if (item.ammo) pickup.setData("is.ammo", item.ammo, true);
	if (item.weapon && config.swapSameSlot !== false) pickup.setData("is.weapon", item.weapon, true);
	addToWorld(pickup);
	active.set(spawn, { pickup: pickup, item: item, created: Date.now() });
	return true;
}

function removeItem(spawn) {
	let entry = active.get(spawn);
	if (!entry) return;
	active.delete(spawn);
	try { destroyElement(entry.pickup); } catch (err) {}
}

function tick() {
	if (config == null) return;

	if (!debug) {
		if (getClients().length == 0) return;
		active.forEach((entry, spawn) => {
			if (!spawn.drop && config.itemLifetime > 0 && Date.now() - entry.created > config.itemLifetime * 1000) {
				removeItem(spawn);
				readyAt.set(spawn, Date.now() + config.respawnDelay * 1000);
			}
		});
	}

	let max = debug ? MAX_DEBUG_PICKUPS : config.maxActive;
	let count = debug ? max : config.spawnPerInterval;

	// shuffle and go through only once, so it never loops forever
	let order = spawns.slice();
	for (let i = order.length - 1; i > 0; i--) {
		let j = Math.floor(Math.random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}

	let used = Array.from(active.keys()).filter(spot => !spot.drop);
	let spawned = used.length;

	// spawns around players go first (still in random order), the rest only after them
	let players = debug || !config.preferNearPlayers || config.playerRadius <= 0 ? [] :
		getClients().filter(client => client.player != null).map(client => client.player.position);
	let nearCount = 0, far = [];
	if (players.length > 0) {
		let nearest = spot => players.reduce((min, p) => Math.min(min, distance(spot, p)), Infinity);
		let near = [], rest = [];
		order.forEach(s => (nearest(s) <= config.playerRadius ? near : rest).push(s));
		order = near.concat(rest);
		nearCount = near.length;
		// items nobody is close to, farthest first; they can be moved when the limit is reached
		far = used.map(spot => ({ spot: spot, dist: nearest(spot) }))
			.filter(e => e.dist > config.playerRadius * EVICT_MARGIN)
			.sort((a, b) => b.dist - a.dist)
			.map(e => e.spot);
	}

	for (let i = 0; i < order.length && count > 0; i++) {
		let spawn = order[i], victim = null;
		if (spawned >= max) {
			// full: only a spawn near a player may take over a far item
			if (i >= nearCount || far.length == 0) break;
			victim = far[0];
		}
		if (!isFree(spawn)) continue;
		let item = chooseItem(spawn, victim);
		if (item && createItem(spawn, item)) {
			count--;
			if (victim) removeItem(far.shift());
			else spawned++;
		}
	}
}

function restart() {
	Array.from(active.keys()).forEach(removeItem);
	if (timer != null) clearInterval(timer);
	timer = null;
	if (config != null) {
		timer = setInterval(tick, config.spawnInterval * 1000);
		tick();
	}
}

// --- collection ----------------------------------------------------------------

function collected(spawn, entry, client) {
	active.delete(spawn);
	readyAt.set(spawn, Date.now() + config.respawnDelay * 1000);
	setTimeout(() => { try { destroyElement(entry.pickup); } catch (err) {} }, 500);
	console.log(`[itemspawn] ${client.name} picked up ${entry.item.name}`);

	if (config.announcePickup) {
		getClients().forEach(c => messageClient(`${client.name} picked up: ${entry.item.name}`, c, COLOUR_YELLOW));
	}
	applyLimit(client, entry.item);
}

// finds an active item, only when the player is really next to it; first one wins
function findNear(pickupId, client, range) {
	if (client.player == null) return null;
	for (let [spawn, entry] of active) {
		if (entry.pickup.id != pickupId) continue;
		if (spawn.owner === client.index) return null; // a dead ped doesn't pick up a weapon that dropped from him
		return distance(spawn, client.player.position) <= range ? [spawn, entry] : null;
	}
	return null;
}

// VC holds one weapon per slot; here the number of "strong" slots at once is limited
function applyLimit(client, item) {
	let limit = config.specialLimit;
	if (!limit || !item.weapon || limit.categories.indexOf(item.category) == -1) return;
	let list = (held.get(client.index) || []).filter(e => e.category != item.category);
	list.push({ category: item.category, weapon: item.weapon });
	while (list.length > limit.max) {
		triggerNetworkEvent("is.take", client, list.shift().weapon);
	}
	held.set(client.index, list);
}

addEventHandler("OnPickupCollected", function (event, pickup, ped) {
	let client = (pickup && ped) ? getClientFromPlayerElement(ped) : null;
	let found = client ? findNear(pickup.id, client, 15) : null;
	if (found) collected(found[0], found[1], client);
});

// fallback in case the server event for script pickups doesn't fire
addNetworkHandler("is.collected", function (client, pickupId) {
	let found = findNear(pickupId, client, 15);
	if (found) collected(found[0], found[1], client);
});

// the server decides on the swap, so two players can't get the same pickup
addNetworkHandler("is.swap", function (client, pickupId) {
	if (config == null || config.swapSameSlot === false) return;
	let found = findNear(pickupId, client, 3);
	if (!found || client.player.vehicle != null || client.player.health <= 0) return;
	let item = found[1].item;
	if (!item.weapon) return;
	triggerNetworkEvent("is.give", client, item.weapon, item.ammo || 1);
	collected(found[0], found[1], client);
});

addEventHandler("OnPedSpawn", function (event, ped) {
	let client = getClientFromPlayerElement(ped);
	if (!client) return;
	held.delete(client.index);
	handledPeds.delete(ped.id); // a new life can drop again immediately
	// the game locally "picked up" the dead ped's drop and doesn't show it after respawn,
	// so the pickup is recreated after a while; the time until it disappears doesn't change
	setTimeout(() => {
		Array.from(active).forEach(([spot, entry]) => {
			if (spot.owner !== client.index) return;
			delete spot.owner;
			removeItem(spot);
			createItem(spot, entry.item);
		});
	}, 1000);
});

addEventHandler("OnPlayerQuit", function (event, client) {
	held.delete(client.index);
	// the index is reused, the next player must be able to pick up these drops
	active.forEach((entry, spot) => {
		if (spot.owner === client.index) delete spot.owner;
	});
});

// --- drops from the dead ----------------------------------------------------------

// Weapons that drop from dead peds. They are stored in the same "active" map as
// spawns (the key has drop: true), so collection, swap and limits work the same.

const DROP_DEFAULTS = { enabled: true, dropFromPlayers: true, dropFromPolice: true, dropFromCivilians: true,
	dropMelee: true, despawnSeconds: 25, maxDrops: 50, heightOffset: -0.5, policeSkins: [1, 2, 3, 4] };

let handledPeds = new Set(); // one death = one drop

addNetworkHandler("is.drop", function (client, pedId, weapon, ammo, skin, x, y, z) {
	if (config == null || !config.drops.enabled) return;
	let drops = config.drops;
	let ped = getElementFromId(pedId);
	if (ped == null) return;
	if (ped.syncer != client && client.player != ped) return;
	if (handledPeds.has(pedId)) return;

	let position = { x: Number(x), y: Number(y), z: Number(z) };
	if (!(distance(position, ped.position) <= 15)) return;

	weapon = Number(weapon);
	let model = WEAPON_MODELS[weapon];
	let melee = weapon <= 11;
	if (!model || (melee && !drops.dropMelee)) return;

	if (ped.isType(ELEMENT_PLAYER)) {
		if (!drops.dropFromPlayers) return;
	} else if (drops.policeSkins.indexOf(Number(skin)) != -1) {
		if (!drops.dropFromPolice) return;
	} else if (!drops.dropFromCivilians) {
		return;
	}

	handledPeds.add(pedId);
	setTimeout(() => handledPeds.delete(pedId), 5000);

	// limit: the oldest drop disappears first
	let old = Array.from(active.keys()).filter(spot => spot.drop);
	let maxDrops = drops.maxDrops > 0 ? Math.min(drops.maxDrops, MAX_DROPS) : MAX_DROPS;
	while (old.length >= maxDrops) removeItem(old.shift());

	let known = config.items.find(item => item.weapon == weapon);
	// the dead ped's remaining ammo; when unknown, the count from config. Game peds
	// usually have a huge supply, so for them it's capped at the count from config.
	let normal = (known && known.ammo) || 30;
	ammo = Math.floor(Number(ammo)) || 0;
	if (ammo <= 0) ammo = normal;
	if (!ped.isType(ELEMENT_PLAYER)) ammo = Math.min(ammo, normal);
	ammo = Math.min(ammo, 9999);
	let item = {
		name: known ? known.name : `weapon ${weapon}`,
		category: known ? known.category : null,
		weapon: weapon,
		model: model,
		ammo: melee ? 1 : ammo,
	};
	let spot = { x: position.x, y: position.y, z: position.z + drops.heightOffset, drop: true };
	if (ped.isType(ELEMENT_PLAYER)) {
		let victim = getClientFromPlayerElement(ped);
		if (victim) spot.owner = victim.index;
	}
	let created = createItem(spot, item);
	if (created && drops.despawnSeconds > 0) {
		setTimeout(() => removeItem(spot), drops.despawnSeconds * 1000);
	}
});

// --- debug and editor (admin only) ----------------------------------------------

function sendSpawns(client) {
	let list = debug ? spawns.map(s => [s.x, s.y, s.z]) : [];
	triggerNetworkEvent("is.spawns", client, JSON.stringify(list));
}

function sendKeys(client) {
	if (config != null) triggerNetworkEvent("is.keys", client, JSON.stringify(config.keys || {}), !!config.drops.enabled);
}

function syncAdmins() {
	getClients().forEach(client => { if (client.administrator) sendSpawns(client); });
}

function tell(client, text) {
	messageClient(`[itemspawn] ${text}`, client, COLOUR_YELLOW);
}

addNetworkHandler("is.hello", function (client) {
	sendKeys(client);
	if (client.administrator) sendSpawns(client);
});

addNetworkHandler("is.debug", function (client) {
	if (!client.administrator || config == null) return;
	debug = !debug;
	readyAt = new WeakMap();
	restart();
	syncAdmins();
	tell(client, `Debug ${debug ? "on" : "off"}, spawns: ${spawns.length}`);
});

addNetworkHandler("is.add", function (client) {
	if (!client.administrator || client.player == null || config == null) return;
	if (spawnsBroken) return tell(client, "spawns.json has an error, not saving.");
	// if (client.player.vehicle != null) return tell(client, "Get out of the car.");
	let p = client.player.position;
	let round = v => Math.round(v * 100) / 100;
	let spawn = { x: round(p.x), y: round(p.y), z: round(p.z) };
	if (spawns.some(s => distance(s, spawn) < 2)) return tell(client, "There is already a spawn here.");
	spawns.push(spawn);
	saveSpawns();
	if (debug) {
		let item = chooseItem(spawn);
		if (item) createItem(spawn, item);
		syncAdmins();
	}
	tell(client, `Spawn added (total ${spawns.length}).`);
});

addNetworkHandler("is.delete", function (client) {
	if (!client.administrator || client.player == null || config == null || spawnsBroken) return;
	let p = client.player.position;
	let best = null;
	spawns.forEach(s => {
		if (distance(s, p) <= DELETE_RADIUS && (best == null || distance(s, p) < distance(best, p))) best = s;
	});
	if (best == null) return tell(client, "No spawn nearby.");
	removeItem(best);
	spawns.splice(spawns.indexOf(best), 1);
	saveSpawns();
	syncAdmins();
	tell(client, `Spawn deleted (${spawns.length} left).`);
});

// sends blips only to the one who asks; without touching the items
function showBlips(client) {
	if (!client.administrator || !debug) return false;
	sendSpawns(client);
	return true;
}

// the client calls in once a moment after joining
addNetworkHandler("is.showblips", function (client) {
	showBlips(client);
});

addCommandHandler("showblips", function (command, params, client) {
	if (!showBlips(client)) tell(client, "Admin only with debug enabled.");
});

addCommandHandler("reloaditems", function (command, params, client) {
	if (!client || !client.administrator) return;
	let ok = load();
	restart();
	getClients().forEach(sendKeys);
	syncAdmins();
	tell(client, ok ? "Config and spawns reloaded." : "Error in config or spawns, see server log.");
});

// --- start/stop ---------------------------------------------------------------

bindEventHandler("OnResourceStart", thisResource, function () {
	load();
	restart();
});

bindEventHandler("OnResourceStop", thisResource, function () {
	config = null;
	restart();
});