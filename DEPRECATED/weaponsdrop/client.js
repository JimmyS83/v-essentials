"use strict";

// ----------------------------------------------------------------------------
// weapondrop (client)
// Remembers the weapon of every ped this client syncs (and of the local player)
// while it is alive. When the ped dies, the last known weapon is reported to the
// server, which creates the pickup.
// ----------------------------------------------------------------------------

const V_GAME_GTA_VC = 2;

let tracked = {};      // ped id => { weapon, reported }
let trackedCount = 0;

// ----------------------------------------------------------------------------

addEventHandler("OnEntityProcess", function (event, entity) {
	if (game.game != V_GAME_GTA_VC || localPlayer == null || entity == null) {
		return;
	}

	let isPlayerPed = entity.isType(ELEMENT_PLAYER);
	if (!isPlayerPed && !entity.isType(ELEMENT_PED)) {
		return;
	}

	// Only the client that syncs the ped reports it (the local player always reports himself)
	if (entity != localPlayer && !entity.isSyncer) {
		return;
	}

	try {
		let record = tracked[entity.id];

		if (entity.health > 0) {
			let weapon = entity.weapon;
			if (typeof weapon == "undefined" || weapon <= 0) {
				return;
			}

			// Firearms without any ammo left are not worth dropping (melee weapons have no ammo)
			if (weapon >= 12 && typeof entity.weaponAmmo != "undefined" && entity.weaponAmmo <= 0) {
				return;
			}

			if (typeof record == "undefined") {
				if (trackedCount > 500) {
					tracked = {};
					trackedCount = 0;
				}
				record = tracked[entity.id] = { weapon: weapon, reported: false };
				trackedCount++;
			}

			record.weapon = weapon;
			record.reported = false;
			return;
		}

		// Dead: report the last known weapon once
		if (typeof record != "undefined" && !record.reported && record.weapon > 0) {
			record.reported = true;
			let position = entity.position;
			triggerNetworkEvent(
				"v.weapondrop",
				entity.id,
				record.weapon,
				(typeof entity.skin != "undefined") ? entity.skin : -1,
				isPlayerPed,
				position.x,
				position.y,
				position.z
			);
		}
	} catch (err) {
		// Ped not spawned / already removed, ignore
	}
});

// ----------------------------------------------------------------------------
