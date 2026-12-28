# v-extracontent
## Provides extra content (sounds, images, objects, etc)

### Instructions
* Put the `v-extracontent` resource into your server `resources` folder
* Add the `v-extracontent` resource to server.xml and start the server
* Put files that need to be downloaded to the client, and add a `<file>` entry for each file to `meta.xml`. Wildcards are allowed (`*` and `?` within one name, `**` for any number of folders), e.g. `<file src="files/audio/*.mp3" type="client" />`
* Mafia 1: files downloaded from inside `files/game/` (set by `downloadedGameFilesFolder` in `files.js`) are added as custom game files, all at once when the resource is ready. The path inside that folder is the game file path, e.g. `files/game/MISSIONS/FREERIDE/scene2.bin` replaces `MISSIONS\FREERIDE\scene2.bin`. Downloaded files are listed in `downloaded-game-files.json` in the client's cache, so files still cached from an earlier join are applied too
* Edit `files.js` (sounds, images, fonts, models, ...) and `objects.js` (objects, gates) to add your content, see [docs/config.txt](docs/config.txt)
* Start your server (or start/restart the resource with `/(re)start v-extracontent` command)

### Config
There is no `config.json`. All settings are made directly in the scripts and are described in [docs/config.txt](docs/config.txt).

### Notes
* Reference names are used to identify contents and can be used in other scripts or resources. They should be unique (e.g., two sounds cannot have the same reference name).
* This resource is designed to be duplicated and have multiple loaded (with different names). This way you can have different sets of content for different servers or game modes, and/or the same running on multiple servers. For example, if you run a server across multiple games, you could have a generic `v-extracontent` resource for shared content, and then have something like `v-extracontent-gta3`, `v-extracontent-vc`, `v-extracontent-sa`, etc. for game-specific content. Any other v-essentials resources that depend on the content provided here (i.e. v-audio) will search all running v-extracontent resources for the requested content. There is no limit to how many v-extracontent resources you can run, but they must all have unique names and the content must not conflict (e.g., two sounds with the same reference name).