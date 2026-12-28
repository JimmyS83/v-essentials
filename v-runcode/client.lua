local errorMessageColour = toColour(237, 67, 55, 255)
local syntaxMessageColour = toColour(200, 200, 200, 255)

-- ----------------------------------------------------------------------------

-- Report a compile or runtime error
local function reportError(err)
	local text = "Lua error: " .. tostring(err)
	message(text, errorMessageColour)
end

-- ----------------------------------------------------------------------------

-- /lce - execute a statement
addCommandHandler("lce", function(cmdName, params)
	-- params is an empty string when nothing is typed after the command
	if params == nil or params == "" then
		message("Syntax: /lce <code>", syntaxMessageColour)
		return false
	end

	local chunk, compileError = load(params)
	if not chunk then
		reportError(compileError)
		return false
	end

	local success, runtimeError = pcall(chunk)
	if not success then
		reportError(runtimeError)
		return false
	end

	local text = "Lua client code executed: " .. params
	message(text, COLOUR_AQUA)
end)

-- ----------------------------------------------------------------------------

-- /lcr - evaluate an expression and show the result
addCommandHandler("lcr", function(cmdName, params)
	-- params is an empty string when nothing is typed after the command
	if params == nil or params == "" then
		message("Syntax: /lcr <code>", syntaxMessageColour)
		return false
	end

	local chunk, compileError = load("return " .. params)
	if not chunk then
		reportError(compileError)
		return false
	end

	-- results[1] is the pcall status, the rest are the returned values (may contain nil)
	local results = table.pack(pcall(chunk))
	if not results[1] then
		reportError(results[2])
		return false
	end

	local values = {}
	for i = 2, results.n do
		values[#values + 1] = tostring(results[i])
	end

	local executed = "Lua client code executed: " .. params
	local returned = "Returns: " .. table.concat(values, ", ")
	message(executed, COLOUR_AQUA)
	message(returned, COLOUR_AQUA)
end)

-- ----------------------------------------------------------------------------