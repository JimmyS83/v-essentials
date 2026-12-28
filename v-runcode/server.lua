local errorMessageColour = toColour(237, 67, 55, 255)
local syntaxMessageColour = toColour(200, 200, 200, 255)

-- ----------------------------------------------------------------------------

-- Report a compile or runtime error
local function reportError(client, err)
	local text = "Lua error: " .. tostring(err)
	print(text)
	messageClient(text, client, errorMessageColour)
end

-- ----------------------------------------------------------------------------

-- /lse - execute a statement
addCommandHandler("lse", function(cmdName, params, client)
	if not client.administrator then
		return false
	end

	-- params is an empty string when nothing is typed after the command
	if params == nil or params == "" then
		messageClient("Syntax: /lse <code>", client, syntaxMessageColour)
		return false
	end

	local chunk, compileError = load(params)
	if not chunk then
		reportError(client, compileError)
		return false
	end

	local success, runtimeError = pcall(chunk)
	if not success then
		reportError(client, runtimeError)
		return false
	end

	local text = "Lua server code executed: " .. params
	print(text)
	messageClient(text, client, COLOUR_AQUA)
end)

-- ----------------------------------------------------------------------------

-- /lsr - evaluate an expression and show the result
addCommandHandler("lsr", function(cmdName, params, client)
	if not client.administrator then
		return false
	end

	-- params is an empty string when nothing is typed after the command
	if params == nil or params == "" then
		messageClient("Syntax: /lsr <code>", client, syntaxMessageColour)
		return false
	end

	local chunk, compileError = load("return " .. params)
	if not chunk then
		reportError(client, compileError)
		return false
	end

	-- results[1] is the pcall status, the rest are the returned values (may contain nil)
	local results = table.pack(pcall(chunk))
	if not results[1] then
		reportError(client, results[2])
		return false
	end

	local values = {}
	for i = 2, results.n do
		values[#values + 1] = tostring(results[i])
	end

	local executed = "Lua server code executed: " .. params
	local returned = "Returns: " .. table.concat(values, ", ")
	print(executed)
	print(returned)
	messageClient(executed, client, COLOUR_AQUA)
	messageClient(returned, client, COLOUR_AQUA)
end)

-- ----------------------------------------------------------------------------