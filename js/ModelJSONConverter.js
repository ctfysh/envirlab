"use strict";
/*

Copyright 2010-2020 Scott Fortmann-Roe. All rights reserved.

This file may distributed and/or modified under the
terms of the Insight Maker Public License.

*/

/*
 * ModelJSONConverter.js
 *
 * Detects and normalises external ModelJSON documents produced by
 * envirlab-skill (engine "SIMULATION_PACKAGE") into the internal
 * InsightMaker-ModelJSON representation used by ModelImporter.js,
 * ModelJSON.js and FileManager.js.
 *
 * Public API (browser global and CommonJS):
 *   ModelJSONConverter.isSimulationPackage(json)
 *   ModelJSONConverter.detectFormat(json)
 *   ModelJSONConverter.normalize(json)
 */

var ModelJSONConverter = (function () {
	var TIME_UNITS = ["SECONDS", "MINUTES", "HOURS", "DAYS", "WEEKS", "MONTHS", "YEARS"];

	var ELEMENT_TYPES = {
		STOCK: "Stock",
		VARIABLE: "Variable",
		STATE: "State",
		CONVERTER: "Converter",
		FLOW: "Flow",
		LINK: "Link",
		TRANSITION: "Transition"
	};

	function isPlainObject(value) {
		return value !== null && typeof value === "object" && !Array.isArray(value);
	}

	function hasOwn(obj, key) {
		return Object.prototype.hasOwnProperty.call(obj, key);
	}

	function isFiniteNumber(value) {
		return typeof value === "number" && isFinite(value);
	}

	function isPoint(value) {
		return Array.isArray(value) && value.length === 2 &&
			isFiniteNumber(value[0]) && isFiniteNumber(value[1]);
	}

	function isNumericLike(value) {
		if (isFiniteNumber(value)) return true;
		if (typeof value === "string" && value.trim() !== "") {
			return !isNaN(Number(value));
		}
		return false;
	}

	function stringValue(value, fallback) {
		if (value === undefined || value === null) return fallback;
		return String(value);
	}

	function unitValue(behavior) {
		if (behavior && behavior.units !== undefined && behavior.units !== null && String(behavior.units) !== "") {
			return String(behavior.units);
		}
		return "Unitless";
	}

	function toBoolString(value) {
		if (typeof value === "boolean") return value ? "true" : "false";
		if (typeof value === "number") return value !== 0 ? "true" : "false";
		if (typeof value === "string") {
			var normalized = value.trim().toLowerCase();
			return (normalized !== "" && normalized !== "false" && normalized !== "0" && normalized !== "no") ? "true" : "false";
		}
		return "false";
	}

	function titleCaseTimeUnits(raw) {
		if (typeof raw === "string") {
			var upper = raw.toUpperCase();
			if (TIME_UNITS.indexOf(upper) !== -1) {
				return upper.charAt(0) + upper.slice(1).toLowerCase();
			}
		}
		return "Years";
	}

	function buildUnitsSetting(engineSettings) {
		if (!engineSettings || !Array.isArray(engineSettings.units)) return "";
		var lines = [];
		for (var i = 0; i < engineSettings.units.length; i++) {
			var unit = engineSettings.units[i];
			if (!isPlainObject(unit)) continue;
			var name = unit.name !== undefined && unit.name !== null ? String(unit.name) : "";
			if (name === "") continue;
			var factor = unit.factor !== undefined && unit.factor !== null ? String(unit.factor) : "1";
			var base = unit.base !== undefined && unit.base !== null ? String(unit.base) : "";
			lines.push(name + "<>" + factor + "<>" + base);
		}
		return lines.join("\n");
	}

	function isSimulationPackage(json) {
		if (!isPlainObject(json)) return false;
		if (json.engine === "SIMULATION_PACKAGE") return true;
		if (json.engine !== undefined && json.engine !== null) return false;
		if (json.format !== undefined && json.format !== null) return false;
		if (!Array.isArray(json.elements)) return false;
		for (var i = 0; i < json.elements.length; i++) {
			var el = json.elements[i];
			if (isPlainObject(el) && typeof el.type === "string" && hasOwn(ELEMENT_TYPES, el.type)) {
				return true;
			}
		}
		return false;
	}

	function detectFormat(json) {
		if (!isPlainObject(json)) return null;
		if (isSimulationPackage(json)) return "SIMULATION_PACKAGE";
		if (json.format === "InsightMaker-ModelJSON") return "InsightMaker-ModelJSON";
		return null;
	}

	function fail(errors) {
		var message = "Errors occurred while loading the ModelJSON:\n\n" + errors.map(function (error) {
			return "- " + error;
		}).join("\n");
		var err = new Error(message);
		err.name = "ModelJSONError";
		err.errors = errors.slice();
		throw err;
	}

	function applyValuedDefaults(el, display) {
		el.MaxConstraintUsed = "false";
		el.MinConstraintUsed = "false";
		el.MaxConstraint = "100";
		el.MinConstraint = "0";
		el.ShowSlider = "false";
		el.SliderMax = "100";
		el.SliderMin = "0";
		el.SliderStep = "";
		if (display.interactive) {
			el.ShowSlider = "true";
			if (display.interactive_min !== undefined && display.interactive_min !== null) {
				el.SliderMin = String(display.interactive_min);
			}
			if (display.interactive_max !== undefined && display.interactive_max !== null) {
				el.SliderMax = String(display.interactive_max);
			}
		}
	}

	function applyNodeGeometry(el, display) {
		if (!isPoint(display.coordinates)) return;
		var width = 100;
		var height = 40;
		if (Array.isArray(display.size) && display.size.length === 2 &&
			isFiniteNumber(display.size[0]) && isFiniteNumber(display.size[1])) {
			width = display.size[0];
			height = display.size[1];
		}
		el.geometry = {
			x: display.coordinates[0],
			y: display.coordinates[1],
			width: width,
			height: height
		};
	}

	function applyConnectorGeometry(el, display, hasSource, hasTarget) {
		if (!hasSource && isPoint(display.from_coordinates)) {
			if (!el.geometry) el.geometry = {};
			el.geometry.sourcePoint = {
				x: display.from_coordinates[0],
				y: display.from_coordinates[1]
			};
		}
		if (!hasTarget && isPoint(display.to_coordinates)) {
			if (!el.geometry) el.geometry = {};
			el.geometry.targetPoint = {
				x: display.to_coordinates[0],
				y: display.to_coordinates[1]
			};
		}
	}

	function assignFallbackGeometry(elements) {
		var used = Object.create(null);
		var i;
		for (i = 0; i < elements.length; i++) {
			var el = elements[i];
			if (el.geometry && isFiniteNumber(el.geometry.x) && isFiniteNumber(el.geometry.y)) {
				used[el.geometry.x + "," + el.geometry.y] = true;
			}
		}
		// Connectors (flows/links/transitions) are edges: mxGraph positions them
		// from their endpoints, so they must not consume grid slots.
		var connectorTypes = { Flow: true, Link: true, Transition: true };
		// Group nodes by type so the stock-and-flow backbone (stocks) leads the
		// arrangement and related nodes end up in the same band; file order is
		// preserved inside each group.
		var typeRanks = { Stock: 0, State: 1, Converter: 2, Variable: 3, Display: 4 };
		function rankOf(type) {
			return typeRanks[type] !== undefined ? typeRanks[type] : 5;
		}
		var columns = 4;
		var startX = 80;
		var startY = 160; // clears the toolbar plus the 120px one-ended free ends
		var spacingX = 260;
		var spacingY = 180;
		var slot = 0;
		for (var rank = 0; rank <= 5; rank++) {
			for (i = 0; i < elements.length; i++) {
				var item = elements[i];
				if (connectorTypes[item.type]) continue;
				if (rankOf(item.type) !== rank) continue;
				if (item.geometry && isFiniteNumber(item.geometry.x) && isFiniteNumber(item.geometry.y)) {
					continue;
				}
				var x;
				var y;
				do {
					var column = slot % columns;
					var row = Math.floor(slot / columns);
					x = startX + column * spacingX;
					y = startY + row * spacingY;
					slot++;
				} while (used[x + "," + y]);
				used[x + "," + y] = true;
				if (!item.geometry) item.geometry = {};
				item.geometry.x = x;
				item.geometry.y = y;
				if (!isFiniteNumber(item.geometry.width)) item.geometry.width = 100;
				if (!isFiniteNumber(item.geometry.height)) item.geometry.height = 40;
			}
		}
	}

	// SIMULATION_PACKAGE allows a flow to lack a start or an end (the unconnected
	// end acts as an unlimited stock). mxGraph cannot render a one-ended edge
	// from absolute bounds alone, so give the free end an explicit point placed
	// the same way createConnector positions its temporary end primitive:
	// 120px above the anchor for a missing source, 120px below for a missing
	// target. Explicit from/to coordinates (applied earlier) always win.
	function assignConnectorFreePoints(elements) {
		var byId = Object.create(null);
		var i;
		for (i = 0; i < elements.length; i++) {
			if (elements[i].id != null) {
				byId[elements[i].id] = elements[i];
			}
		}
		var connectorTypes = { Flow: true, Link: true, Transition: true };
		for (i = 0; i < elements.length; i++) {
			var el = elements[i];
			if (!connectorTypes[el.type]) continue;
			var hasSource = el.sourceId != null && el.sourceId !== "";
			var hasTarget = el.targetId != null && el.targetId !== "";
			if (hasSource === hasTarget) continue; // only one-ended connectors
			var anchor = byId[hasTarget ? el.targetId : el.sourceId];
			if (!anchor || !anchor.geometry) continue;
			if (!el.geometry) el.geometry = {};
			var anchorWidth = isFiniteNumber(anchor.geometry.width) ? anchor.geometry.width : 100;
			var anchorHeight = isFiniteNumber(anchor.geometry.height) ? anchor.geometry.height : 40;
			var cx = anchor.geometry.x + anchorWidth / 2 - 5;
			if (!hasSource) {
				if (!el.geometry.sourcePoint) {
					// Clamp: a top-edge anchor would otherwise push the free end
					// (and its label) off-canvas under the toolbar.
					el.geometry.sourcePoint = { x: cx, y: Math.max(anchor.geometry.y - 120, 20) };
				}
			} else {
				if (!el.geometry.targetPoint) {
					el.geometry.targetPoint = { x: cx, y: anchor.geometry.y + anchorHeight + 120 };
				}
			}
		}
	}

	function convertSimulationPackage(data) {
		var errors = [];
		var rawElements = data.elements;

		if (!Array.isArray(rawElements)) {
			errors.push("You must have an array of elements");
			fail(errors);
		}

		if (data.simulation !== undefined && data.simulation !== null && !isPlainObject(data.simulation)) {
			errors.push("The simulation property must be an object.");
		}
		if (data.visualizations !== undefined && data.visualizations !== null && !Array.isArray(data.visualizations)) {
			errors.push("Visualizations must be an array.");
		}
		if (data.scenarios !== undefined && data.scenarios !== null && !Array.isArray(data.scenarios)) {
			errors.push("Scenarios must be an array.");
		}
		if (data.engine_settings !== undefined && data.engine_settings !== null && !isPlainObject(data.engine_settings)) {
			errors.push("The engine_settings property must be an object.");
		}

		var sim = isPlainObject(data.simulation) ? data.simulation : {};
		var engineSettings = isPlainObject(data.engine_settings) ? data.engine_settings : {};

		var noteParts = [];
		if (data.description !== undefined && data.description !== null && String(data.description) !== "") {
			noteParts.push(String(data.description));
		}
		if (data.file_notes !== undefined && data.file_notes !== null && String(data.file_notes) !== "") {
			noteParts.push(String(data.file_notes));
		}

		var setting = {
			Note: noteParts.join("\n\n"),
			Version: "36",
			TimeLength: stringValue(sim.time_length, "10"),
			TimeStart: stringValue(sim.time_start, "0"),
			TimeStep: stringValue(sim.time_step, "1"),
			TimeUnits: titleCaseTimeUnits(sim.time_units),
			StrictUnits: "true",
			StrictLinks: "true",
			StrictAgentResolution: "true",
			Units: buildUnitsSetting(engineSettings),
			HiddenUIGroups: "Validation,User Interface",
			SolutionAlgorithm: sim.algorithm === "RK1" ? "RK1" : "RK4",
			BackgroundColor: "white",
			Throttle: "-1",
			Macros: engineSettings.globals !== undefined && engineSettings.globals !== null ? String(engineSettings.globals) : "",
			SensitivityPrimitives: "",
			SensitivityRuns: "50",
			SensitivityBounds: "50, 80, 95, 100",
			SensitivityShowRuns: "false",
			StyleSheet: "{}",
			id: "2"
		};
		if (data.name !== undefined && data.name !== null) {
			setting.name = String(data.name);
		}

		var entries = [];
		var nameMap = Object.create(null);
		var nextId = 3;
		var i;

		// First pass: validate names/types, assign deterministic IDs, build name lookup.
		for (i = 0; i < rawElements.length; i++) {
			var raw = rawElements[i];
			if (!isPlainObject(raw)) {
				errors.push("Element at index " + i + " must be an object.");
				continue;
			}
			var rawType = raw.type;
			if (typeof rawType !== "string" || !hasOwn(ELEMENT_TYPES, rawType)) {
				if (rawType) {
					errors.push("Unknown element type: " + rawType +
						'. Expected "STOCK", "VARIABLE", "STATE", "CONVERTER", "FLOW", "TRANSITION", or "LINK". At index ' + i + ".");
				} else {
					errors.push("Element had no type: " + JSON.stringify(raw) + ". At index " + i + ".");
				}
				continue;
			}

			var isLink = rawType === "LINK";
			var rawName = raw.name;
			var name = "";
			if (rawName !== undefined && rawName !== null && typeof rawName !== "string") {
				errors.push("Element name must be a string. Got: " + rawName + ". At index " + i + ".");
			} else if (typeof rawName === "string") {
				name = rawName;
			}

			if (!isLink && name === "") {
				errors.push("Element is missing a name: " + JSON.stringify(raw) + ". At index " + i + ".");
			}
			if (isLink && name === "") {
				name = "Link";
			}

			var entry = {
				index: i,
				raw: raw,
				type: rawType,
				normalizedType: ELEMENT_TYPES[rawType],
				name: name,
				id: String(nextId++),
				isLink: isLink
			};

			if (!isLink && name !== "") {
				var lowerName = name.toLowerCase();
				if (nameMap[lowerName]) {
					errors.push('Duplicate element name: "' + name + '". Elements other than LINKS must have unique names in ModelJSON. Names are case-insensitive.');
				} else {
					nameMap[lowerName] = entry;
				}
			}

			entries.push(entry);
		}

		if (errors.length) fail(errors);

		var normalizedElements = [];
		var converterChecks = [];
		var linksForConnection = [];
		var interactiveDefaults = [];

		function resolveEndpoint(value, label, direction) {
			if (value === undefined || value === null || value === "") return null;
			if (typeof value !== "string") {
				errors.push(label + ' "' + direction + '" element name must be a string. Got: ' + value);
				return null;
			}
			var resolved = nameMap[value.toLowerCase()];
			if (!resolved) {
				errors.push(label + ' "' + direction + '" element "' + value + '" not found.');
				return null;
			}
			return resolved;
		}

		// Second pass: build normalised primitives and resolve references.
		for (i = 0; i < entries.length; i++) {
			var current = entries[i];
			var rawEl = current.raw;
			var type = current.type;
			var behavior = isPlainObject(rawEl.behavior) ? rawEl.behavior : {};
			var display = isPlainObject(rawEl.display) ? rawEl.display : {};

			var outEl = {
				type: current.normalizedType,
				id: current.id,
				name: current.name
			};
			if (rawEl.description !== undefined && rawEl.description !== null) {
				outEl.Note = String(rawEl.description);
			} else {
				outEl.Note = "";
			}

			var fromEntry = null;
			var toEntry = null;

			if (type === "STOCK") {
				outEl.InitialValue = stringValue(behavior.initial_value, "0");
				outEl.StockMode = "Store";
				outEl.Delay = "10";
				outEl.Volume = "100";
				outEl.NonNegative = toBoolString(behavior.non_negative);
				outEl.Units = unitValue(behavior);
				applyValuedDefaults(outEl, display);
				outEl.Image = "None";
				outEl.FlipHorizontal = "false";
				outEl.FlipVertical = "false";
				outEl.LabelPosition = "Middle";
				applyNodeGeometry(outEl, display);
			} else if (type === "VARIABLE") {
				outEl.Equation = stringValue(behavior.value, "");
				outEl.Units = unitValue(behavior);
				applyValuedDefaults(outEl, display);
				outEl.Image = "None";
				outEl.FlipHorizontal = "false";
				outEl.FlipVertical = "false";
				outEl.LabelPosition = "Middle";
				applyNodeGeometry(outEl, display);
			} else if (type === "STATE") {
				outEl.Active = toBoolString(behavior.initial_value);
				outEl.Residency = "0";
				if (display.interactive) {
					outEl.ShowSlider = "true";
					if (display.interactive_min !== undefined && display.interactive_min !== null) {
						outEl.SliderMin = String(display.interactive_min);
					}
					if (display.interactive_max !== undefined && display.interactive_max !== null) {
						outEl.SliderMax = String(display.interactive_max);
					}
				}
				outEl.Image = "None";
				outEl.FlipHorizontal = "false";
				outEl.FlipVertical = "false";
				outEl.LabelPosition = "Middle";
				applyNodeGeometry(outEl, display);
			} else if (type === "CONVERTER") {
				var dataText = "";
				if (behavior.data !== undefined && behavior.data !== null) {
					if (!Array.isArray(behavior.data)) {
						errors.push('Converter data for "' + current.name + '" must be an array of [x, y] pairs.');
					} else {
						var formattedRows = [];
						for (var di = 0; di < behavior.data.length; di++) {
							var row = behavior.data[di];
							if (!Array.isArray(row) || row.length !== 2) {
								errors.push("Converter data should be an array of [x, y] pairs, got a row of : " + row);
							} else if (!isNumericLike(row[0]) || !isNumericLike(row[1])) {
								errors.push("Converter data should contain numeric [x, y] pairs, got a row of : " + row);
							} else {
								formattedRows.push(String(row[0]) + "," + String(row[1]));
							}
						}
						dataText = formattedRows.join("; ");
					}
				}
				outEl.Source = "Time";
				outEl.Interpolation = behavior.interpolation === "LINEAR" ? "Linear" : "None";
				outEl.Data = dataText;
				outEl.Units = unitValue(behavior);
				applyValuedDefaults(outEl, display);
				outEl.Image = "None";
				outEl.FlipHorizontal = "false";
				outEl.FlipVertical = "false";
				outEl.LabelPosition = "Middle";
				applyNodeGeometry(outEl, display);

				if (behavior.input === "ELEMENT") {
					var inputElement = behavior.input_element;
					if (inputElement === undefined || inputElement === null || inputElement === "") {
						errors.push('Converter input element is missing for "' + current.name + '".');
					} else if (typeof inputElement !== "string") {
						errors.push('Converter input element must be a string for "' + current.name + '".');
					} else {
						var inputEntry = nameMap[inputElement.toLowerCase()];
						if (!inputEntry) {
							errors.push('Converter input element "' + inputElement + '" not found.');
						} else {
							outEl.Source = inputEntry.id;
							converterChecks.push({
								entry: current,
								inputEntry: inputEntry,
								inputName: inputElement
							});
						}
					}
				}
			} else if (type === "FLOW") {
				fromEntry = resolveEndpoint(rawEl.from, "Flow", "from");
				toEntry = resolveEndpoint(rawEl.to, "Flow", "to");
				if (fromEntry) outEl.sourceId = fromEntry.id;
				if (toEntry) outEl.targetId = toEntry.id;
				outEl.FlowRate = stringValue(behavior.value, "0");
				outEl.OnlyPositive = toBoolString(behavior.non_negative);
				outEl.TimeIndependent = "false";
				outEl.Units = unitValue(behavior);
				applyValuedDefaults(outEl, display);
				outEl.Image = "None";
				applyConnectorGeometry(outEl, display, !!fromEntry, !!toEntry);
			} else if (type === "TRANSITION") {
				fromEntry = resolveEndpoint(rawEl.from, "Transition", "from");
				toEntry = resolveEndpoint(rawEl.to, "Transition", "to");
				if (fromEntry) outEl.sourceId = fromEntry.id;
				if (toEntry) outEl.targetId = toEntry.id;
				var trigger = behavior.trigger;
				if (!trigger || trigger === "TIMEOUT") {
					outEl.Trigger = "Timeout";
				} else if (trigger === "CONDITION") {
					outEl.Trigger = "Condition";
				} else if (trigger === "PROBABILITY") {
					outEl.Trigger = "Probability";
				} else {
					outEl.Trigger = "Timeout";
				}
				outEl.Value = stringValue(behavior.value, "");
				applyConnectorGeometry(outEl, display, !!fromEntry, !!toEntry);
			} else if (type === "LINK") {
				fromEntry = resolveEndpoint(rawEl.from, "Link", "from");
				toEntry = resolveEndpoint(rawEl.to, "Link", "to");
				if (fromEntry) outEl.sourceId = fromEntry.id;
				if (toEntry) outEl.targetId = toEntry.id;
				if (behavior.polarity !== undefined && behavior.polarity !== null) {
					outEl.Polarity = String(behavior.polarity);
				}
				outEl.BiDirectional = "false";
				applyConnectorGeometry(outEl, display, !!fromEntry, !!toEntry);
				linksForConnection.push({
					source: fromEntry,
					target: toEntry
				});
			}

			if (display.symbol !== undefined && display.symbol !== null && String(display.symbol) !== "") {
				outEl.Symbol = String(display.symbol);
			}

			if (display.interactive) {
				var defaultValue;
				if (type === "STOCK" || type === "STATE") {
					defaultValue = behavior.initial_value;
				} else {
					defaultValue = behavior.value;
				}
				if (defaultValue !== undefined) {
					interactiveDefaults.push({
						lowerName: current.name.toLowerCase(),
						id: current.id,
						defaultValue: defaultValue
					});
				}
			}

			normalizedElements.push(outEl);
		}

		// Converter ELEMENT inputs must be wired from the input element via a Link.
		for (i = 0; i < converterChecks.length; i++) {
			var check = converterChecks[i];
			var connected = false;
			for (var li = 0; li < linksForConnection.length; li++) {
				var link = linksForConnection[li];
				if (link.source === check.inputEntry && link.target === check.entry) {
					connected = true;
					break;
				}
			}
			if (!connected) {
				errors.push('Converter input element "' + check.inputName +
					'" is not connected to the converter "' + check.entry.name + '".');
			}
		}

		// Scenarios are preserved on the Setting as JSON.
		if (Array.isArray(data.scenarios)) {
			var scenarios = [];
			for (var si = 0; si < data.scenarios.length; si++) {
				var scenario = data.scenarios[si];
				if (!isPlainObject(scenario)) {
					errors.push("Scenarios must be objects. Got: " + JSON.stringify(scenario));
					continue;
				}
				if (!isPlainObject(scenario.values)) {
					errors.push("Scenarios require a values object.");
					continue;
				}
				var primitives = {};
				var valuesLower = Object.create(null);
				for (var valueName in scenario.values) {
					if (!hasOwn(scenario.values, valueName)) continue;
					var lowerValueName = String(valueName).toLowerCase();
					valuesLower[lowerValueName] = true;
					var valueEntry = nameMap[lowerValueName];
					if (!valueEntry) {
						errors.push('Scenario value element "' + valueName + '" not found.');
						continue;
					}
					primitives[valueEntry.id] = scenario.values[valueName];
				}
				for (var ii = 0; ii < interactiveDefaults.length; ii++) {
					var def = interactiveDefaults[ii];
					if (!valuesLower[def.lowerName]) {
						primitives[def.id] = def.defaultValue;
					}
				}
				var scenarioOut = {
					name: scenario.name !== undefined && scenario.name !== null ? String(scenario.name) : "",
					primitives: primitives
				};
				if (scenario.description) {
					scenarioOut.note = String(scenario.description);
				}
				scenarios.push(scenarioOut);
			}
			setting.ScenariosList = JSON.stringify(scenarios);
		}

		// Visualisations become hidden Display primitives.
		var displayElements = [];
		if (Array.isArray(data.visualizations)) {
			for (var vi = 0; vi < data.visualizations.length; vi++) {
				var viz = data.visualizations[vi];
				if (!isPlainObject(viz)) {
					errors.push("Visualizations must be objects.");
					continue;
				}
				var primitiveIds = [];
				if (Array.isArray(viz.elements)) {
					for (var ve = 0; ve < viz.elements.length; ve++) {
						var elementName = viz.elements[ve];
						if (typeof elementName !== "string") {
							errors.push("Visualizations' element names must be strings. Got " + elementName);
							continue;
						}
						var vizEntry = nameMap[elementName.toLowerCase()];
						if (vizEntry) primitiveIds.push(vizEntry.id);
					}
				} else if (viz.elements === undefined) {
					errors.push("Visualizations require an arrays of element names");
				} else {
					errors.push("Visualizations' elements must be an array.");
				}
				displayElements.push({
					type: "Display",
					id: String(nextId++),
					name: viz.name !== undefined && viz.name !== null ? String(viz.name) : "",
					Note: "",
					Type: viz.type === "TABLE" ? "Tabular" : "Time Series",
					xAxis: "Time (%u)",
					yAxis: "",
					yAxis2: "",
					showMarkers: "false",
					showLines: "true",
					showArea: "false",
					ThreeDimensional: "false",
					Primitives: primitiveIds.join(","),
					Primitives2: "",
					AutoAddPrimitives: "false",
					ScatterplotOrder: "X Primitive, Y Primitive",
					Image: "Display",
					FlipHorizontal: "false",
					FlipVertical: "false",
					LabelPosition: "Bottom",
					legendPosition: "Automatic",
					visible: "0"
				});
			}
		}

		if (errors.length) fail(errors);

		var allElements = normalizedElements.concat(displayElements);
		assignFallbackGeometry(allElements);
		assignConnectorFreePoints(allElements);

		return {
			format: "InsightMaker-ModelJSON",
			version: 1,
			setting: setting,
			elements: allElements
		};
	}

	function normalize(json) {
		var format = detectFormat(json);
		if (format === "InsightMaker-ModelJSON") return json;
		if (format !== "SIMULATION_PACKAGE") {
			var label = "unknown";
			if (isPlainObject(json)) {
				if (json.format !== undefined && json.format !== null) label = json.format;
				else if (json.engine !== undefined && json.engine !== null) label = json.engine;
			}
			throw new Error("Unsupported format: " + label);
		}
		return convertSimulationPackage(json);
	}

	// ===== Reverse export: InsightMaker-ModelJSON -> SIMULATION_PACKAGE =====
	//
	// The website format carries no display coordinates or sizes, so they are
	// trimmed on export and the trim is annotated in file_notes. Element
	// references (sourceId/targetId, converter inputs, visualization
	// primitives, scenario values) are translated back to element names.

	var TRIM_NOTE = "Display coordinates and sizes were not exported; positions are auto-arranged when the file is imported.";

	var PACKAGE_TYPES = {
		Stock: "STOCK",
		Variable: "VARIABLE",
		State: "STATE",
		Converter: "CONVERTER",
		Flow: "FLOW",
		Transition: "TRANSITION",
		Link: "LINK"
	};

	function numericOrValue(value) {
		if (isNumericLike(value)) return Number(value);
		return value;
	}

	function settingNumber(value, fallback) {
		if (value === undefined || value === null || String(value) === "") return numericOrValue(fallback);
		return numericOrValue(String(value));
	}

	function behaviorUnits(el) {
		var units = el.Units !== undefined && el.Units !== null ? String(el.Units) : "";
		if (units === "" || units === "Unitless") return undefined;
		return units;
	}

	function displayOf(el) {
		var display = {};
		var has = false;
		if (el.Symbol !== undefined && el.Symbol !== null && String(el.Symbol) !== "") {
			display.symbol = String(el.Symbol);
			has = true;
		}
		if (el.ShowSlider === "true") {
			display.interactive = true;
			has = true;
			if (isNumericLike(el.SliderMin)) {
				display.interactive_min = Number(el.SliderMin);
				has = true;
			}
			if (isNumericLike(el.SliderMax)) {
				display.interactive_max = Number(el.SliderMax);
				has = true;
			}
		}
		return has ? display : undefined;
	}

	function parseConverterData(text, label, errors) {
		if (text === undefined || text === null) return undefined;
		var str = String(text).trim();
		if (str === "") return undefined;
		var rows = str.split(";");
		var data = [];
		for (var i = 0; i < rows.length; i++) {
			var row = rows[i].trim();
			if (row === "") continue;
			var parts = row.split(",");
			if (parts.length !== 2 || !isNumericLike(parts[0].trim()) || !isNumericLike(parts[1].trim())) {
				errors.push('Converter data for "' + label + '" could not be parsed: "' + row + '".');
				continue;
			}
			data.push([Number(parts[0].trim()), Number(parts[1].trim())]);
		}
		return data.length ? data : undefined;
	}

	function parseUnitsSetting(text, errors) {
		var lines = String(text).split("\n");
		var units = [];
		for (var i = 0; i < lines.length; i++) {
			var line = lines[i].trim();
			if (line === "") continue;
			var parts = line.split("<>");
			if (parts.length !== 3 || parts[0].trim() === "") {
				errors.push('Custom unit definition "' + line + '" is malformed; expected name<>factor<>base.');
				continue;
			}
			var factor = parts[1].trim();
			units.push({
				name: parts[0].trim(),
				factor: isNumericLike(factor) ? Number(factor) : factor,
				base: parts[2].trim()
			});
		}
		return units;
	}

	function exportVisualization(el, nameById, errors) {
		var name = el.name !== undefined && el.name !== null ? String(el.name) : "";
		var viz = {
			type: el.Type === "Tabular" ? "TABLE" : "TIME_SERIES",
			name: name
		};
		var names = [];
		if (el.Primitives !== undefined && el.Primitives !== null && String(el.Primitives) !== "") {
			var ids = String(el.Primitives).split(",");
			for (var i = 0; i < ids.length; i++) {
				var id = ids[i].trim();
				if (id === "") continue;
				var resolved = nameById[id];
				if (resolved === undefined || resolved === "") {
					errors.push('Visualization "' + name + '" references unknown element id ' + id + ".");
					continue;
				}
				names.push(resolved);
			}
		}
		viz.elements = names;
		return viz;
	}

	function exportScenarios(listText, nameById, errors) {
		var parsed;
		try {
			parsed = JSON.parse(listText);
		} catch (e) {
			errors.push("The model's stored scenarios could not be parsed as JSON.");
			return [];
		}
		if (!Array.isArray(parsed)) {
			errors.push("The model's stored scenarios must be an array.");
			return [];
		}
		var scenarios = [];
		for (var i = 0; i < parsed.length; i++) {
			var scenario = parsed[i];
			if (!isPlainObject(scenario) || !isPlainObject(scenario.primitives)) {
				errors.push("Stored scenario at index " + i + " must be an object with a primitives map.");
				continue;
			}
			var values = {};
			for (var id in scenario.primitives) {
				if (!hasOwn(scenario.primitives, id)) continue;
				var elementName = nameById[String(id)];
				if (elementName === undefined || elementName === "") {
					errors.push('Scenario "' + (scenario.name || "") + '" references unknown element id ' + id + ".");
					continue;
				}
				values[elementName] = scenario.primitives[id];
			}
			var outScenario = {
				name: scenario.name !== undefined && scenario.name !== null ? String(scenario.name) : ""
			};
			if (scenario.note !== undefined && scenario.note !== null && String(scenario.note) !== "") {
				outScenario.description = String(scenario.note);
			}
			outScenario.values = values;
			scenarios.push(outScenario);
		}
		return scenarios;
	}

	function toSimulationPackage(modelJSON, name) {
		if (!isPlainObject(modelJSON) || !Array.isArray(modelJSON.elements)) {
			fail(["toSimulationPackage expects an InsightMaker-ModelJSON object with an elements array."]);
		}
		var setting = isPlainObject(modelJSON.setting) ? modelJSON.setting : {};
		var elements = modelJSON.elements;
		var errors = [];

		// id -> name lookup for connector endpoints, converter inputs,
		// visualization primitives and scenario values.
		var nameById = Object.create(null);
		var i;
		for (i = 0; i < elements.length; i++) {
			var looked = elements[i];
			if (isPlainObject(looked) && looked.id !== undefined && looked.id !== null) {
				nameById[String(looked.id)] =
					looked.name !== undefined && looked.name !== null ? String(looked.name) : "";
			}
		}

		function endpointName(value, label) {
			if (value === undefined || value === null || value === "") return null;
			var resolved = nameById[String(value)];
			if (resolved === undefined || resolved === "") {
				errors.push(label + " references unknown element id " + value + ".");
				return null;
			}
			return resolved;
		}

		var finalName = name;
		if (finalName === undefined || finalName === null || String(finalName) === "") {
			finalName = setting.name !== undefined && setting.name !== null && String(setting.name) !== ""
				? String(setting.name)
				: "Model";
		}
		finalName = String(finalName);

		var outElements = [];
		var visualizations = [];

		for (i = 0; i < elements.length; i++) {
			var el = elements[i];
			if (!isPlainObject(el)) {
				errors.push("Element at index " + i + " must be an object.");
				continue;
			}
			if (el.type === "Setting") continue;

			if (el.type === "Display") {
				visualizations.push(exportVisualization(el, nameById, errors));
				continue;
			}

			var packageType = PACKAGE_TYPES[el.type];
			if (!packageType) {
				errors.push('Element type "' + el.type + '" ("' + (el.name || "") +
					'") cannot be exported to SIMULATION_PACKAGE.');
				continue;
			}

			var outEl = { type: packageType };
			if (el.name !== undefined && el.name !== null && String(el.name) !== "") {
				outEl.name = String(el.name);
			}
			if (el.Note !== undefined && el.Note !== null && String(el.Note) !== "") {
				outEl.description = String(el.Note);
			}

			var label = packageType + ' "' + (el.name || el.id) + '"';
			var behavior;

			if (packageType === "STOCK") {
				behavior = {
					initial_value: numericOrValue(
						el.InitialValue !== undefined && el.InitialValue !== null && String(el.InitialValue) !== ""
							? String(el.InitialValue)
							: "0"),
					non_negative: el.NonNegative === "true"
				};
			} else if (packageType === "VARIABLE") {
				behavior = {};
				var equation = el.Equation !== undefined && el.Equation !== null ? String(el.Equation) : "";
				if (equation !== "") behavior.value = numericOrValue(equation);
			} else if (packageType === "STATE") {
				behavior = { initial_value: el.Active === "true" };
			} else if (packageType === "CONVERTER") {
				behavior = {};
				var data = parseConverterData(el.Data, el.name || el.id, errors);
				if (data !== undefined) behavior.data = data;
				if (el.Interpolation === "Linear") behavior.interpolation = "LINEAR";
				if (el.Source !== undefined && el.Source !== null && String(el.Source) !== "" && String(el.Source) !== "Time") {
					behavior.input = "ELEMENT";
					behavior.input_element = endpointName(el.Source, label);
				}
			} else if (packageType === "FLOW") {
				outEl.from = endpointName(el.sourceId, label);
				outEl.to = endpointName(el.targetId, label);
				behavior = {
					value: numericOrValue(
						el.FlowRate !== undefined && el.FlowRate !== null && String(el.FlowRate) !== ""
							? String(el.FlowRate)
							: "0"),
					non_negative: el.OnlyPositive === "true"
				};
			} else if (packageType === "TRANSITION") {
				outEl.from = endpointName(el.sourceId, label);
				outEl.to = endpointName(el.targetId, label);
				behavior = {};
				if (el.Trigger === "Condition") behavior.trigger = "CONDITION";
				else if (el.Trigger === "Probability") behavior.trigger = "PROBABILITY";
				if (el.Value !== undefined && el.Value !== null && String(el.Value) !== "") {
					behavior.value = numericOrValue(String(el.Value));
				}
			} else if (packageType === "LINK") {
				outEl.from = endpointName(el.sourceId, label);
				outEl.to = endpointName(el.targetId, label);
				// Always assign: `var behavior` is hoisted, so skipping the
				// assignment for polarity-less links would leak the previous
				// element's behavior object into this link (InsightMaker
				// rejects LINK behavior properties other than "polarity").
				behavior = {};
				if (el.Polarity !== undefined && el.Polarity !== null && String(el.Polarity) !== "") {
					behavior.polarity = String(el.Polarity);
				}
			}

			if (behavior !== undefined) {
				// LINK behavior allows only "polarity" — never append units.
				if (packageType !== "LINK") {
					var units = behaviorUnits(el);
					if (units !== undefined) behavior.units = units;
				}
				outEl.behavior = behavior;
			}
			var display = displayOf(el);
			if (display !== undefined) outEl.display = display;
			outElements.push(outEl);
		}

		if (errors.length) fail(errors);

		var simulation = {
			algorithm: setting.SolutionAlgorithm === "RK1" ? "RK1" : "RK4",
			time_start: settingNumber(setting.TimeStart, "0"),
			time_length: settingNumber(setting.TimeLength, "10"),
			time_step: settingNumber(setting.TimeStep, "1"),
			time_units: setting.TimeUnits !== undefined && setting.TimeUnits !== null && String(setting.TimeUnits) !== ""
				? String(setting.TimeUnits).toUpperCase()
				: "YEARS"
		};

		// setting.Note carries the original description plus any previous
		// file_notes annotation; split the annotation back off so re-exports
		// stay idempotent.
		var note = setting.Note !== undefined && setting.Note !== null ? String(setting.Note) : "";
		var description = note;
		var noteIndex = description.lastIndexOf(TRIM_NOTE);
		if (noteIndex !== -1 && noteIndex + TRIM_NOTE.length === description.length) {
			description = description.slice(0, noteIndex);
		}
		description = description.replace(/\s+$/, "");

		var out = {
			engine: "SIMULATION_PACKAGE",
			name: finalName
		};
		if (description !== "") out.description = description;
		out.file_notes = TRIM_NOTE;
		out.simulation = simulation;
		out.elements = outElements;
		if (visualizations.length) out.visualizations = visualizations;

		if (setting.ScenariosList !== undefined && setting.ScenariosList !== null && String(setting.ScenariosList) !== "") {
			var scenarios = exportScenarios(String(setting.ScenariosList), nameById, errors);
			if (scenarios.length) out.scenarios = scenarios;
		}

		var engineSettings = {};
		var hasEngineSettings = false;
		if (setting.Units !== undefined && setting.Units !== null && String(setting.Units) !== "") {
			var unitsOut = parseUnitsSetting(String(setting.Units), errors);
			if (unitsOut.length) {
				engineSettings.units = unitsOut;
				hasEngineSettings = true;
			}
		}
		if (setting.Macros !== undefined && setting.Macros !== null && String(setting.Macros) !== "") {
			engineSettings.globals = String(setting.Macros);
			hasEngineSettings = true;
		}
		if (hasEngineSettings) out.engine_settings = engineSettings;

		if (errors.length) fail(errors);
		return out;
	}

	return {
		isSimulationPackage: isSimulationPackage,
		detectFormat: detectFormat,
		normalize: normalize,
		toSimulationPackage: toSimulationPackage
	};
})();

if (typeof exports !== "undefined") {
	exports.isSimulationPackage = ModelJSONConverter.isSimulationPackage;
	exports.detectFormat = ModelJSONConverter.detectFormat;
	exports.normalize = ModelJSONConverter.normalize;
	exports.toSimulationPackage = ModelJSONConverter.toSimulationPackage;
}
