"use strict";

// ----------------------------------------------------------------------------

// Mafia 1 spawn point used when the loaded map has no entry in mapSpawnPoints
let defaultMapSpawnPoint = "FREERIDE";

// Print the map name when it has no spawn point of its own
let logMissingSpawnPoints = true;

// ----------------------------------------------------------------------------

// OnMapLoaded exists only in the Mafia games
if (game.game >= V_GAME_MAFIA_ONE && game.game <= V_GAME_MAFIA_ONE_DE) {
	addEventHandler("OnMapLoaded", function (event, mapName) {
		if (isConnected) {
			triggerNetworkEvent("OnMapLoaded", mapName);
		} else if (game.game == V_GAME_MAFIA_TWO) {
			// Mafia 2 always loads its own freeride world, the game's own player is taken over
			let spawnPoint = (typeof mafiaTwoSpawnPoints[mapName] != "undefined") ? mafiaTwoSpawnPoints[mapName] : mafiaTwoSpawnPoints["freeride"];
			game.createPlayer(spawnPoint, 0.0, getRandomSkin(game.game));
		} else {
			let spawnPoint = mapSpawnPoints[String(mapName).toUpperCase()];
			if (typeof spawnPoint == "undefined") {
				if (logMissingSpawnPoints) {
					console.log(`[v-spawn] No spawn point for map "${mapName}", using ${defaultMapSpawnPoint}`);
				}
				spawnPoint = mapSpawnPoints[defaultMapSpawnPoint];
			}
			game.createPlayer(spawnPoint, 0.0, getRandomSkin(game.game));
		}
	});
}


// ----------------------------------------------------------------------------

// ----------------------------------------------------------------------------

// Server sends the weapons to give after spawning: JSON array of [weaponId, ammo]
addNetworkHandler("v.spawn.weapons", function (weaponsText) {
	let weapons = JSON.parse(weaponsText);
	weapons.forEach(function (weapon, index) {
		// Staggered so the game isn't handed several weapons in the same frame
		setTimeout(function () {
			try {
				if (localPlayer != null) {
					localPlayer.giveWeapon(Number(weapon[0]), Number(weapon[1]), index == 0);
				}
			} catch (err) {
				// Ped not spawned (yet), skip this weapon
			}
		}, index * 300);
	});
});

// ----------------------------------------------------------------------------
