// SIMULATION_PACKAGE (envirlab-skill) JSON -> InsightMaker-ModelJSON tests
// Run: node tests/test_simulation_package.mjs

import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import vm from "vm";
import { createRequire } from "module";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envirlabRoot = resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const skillExamplesDir = resolve(envirlabRoot, "..", "envirlab-skill", "examples");
const hasSkillExamples = existsSync(skillExamplesDir);

const ModelJSONConverter = require(resolve(envirlabRoot, "js/ModelJSONConverter.js"));
const { loadInsightMaker, toModelJSON, loadModelJSON } = require(resolve(envirlabRoot, "js/ModelJSON.js"));

let passCount = 0;
let failCount = 0;

function test(name, fn) {
	try {
		fn();
		console.log(`  PASS: ${name}`);
		passCount++;
	} catch (e) {
		console.error(`  FAIL: ${name} — ${e.message}`);
		failCount++;
	}
}

function assert(cond, msg) {
	if (!cond) throw new Error(msg || "assertion failed");
}

function assertEqual(actual, expected, msg) {
	if (actual !== expected) {
		throw new Error((msg || "assertion failed") + ` (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`);
	}
}

function readExample(name) {
	return JSON.parse(readFileSync(resolve(skillExamplesDir, name), "utf-8"));
}

function findElement(modelJSON, type, name) {
	var found = modelJSON.elements.find(function (el) {
		return el.type === type && (name === undefined || String(el.name).toLowerCase() === String(name).toLowerCase());
	});
	assert(found, `missing element ${type} "${name}"`);
	return found;
}

function createModelImporterContext() {
	var context = { console };
	context.global = context;
	context.window = context;
	vm.createContext(context);
	vm.runInContext(readFileSync(resolve(envirlabRoot, "js/ModelJSONConverter.js"), "utf-8"), context, {
		filename: "ModelJSONConverter.js"
	});
	vm.runInContext(readFileSync(resolve(envirlabRoot, "js/ModelImporter.js"), "utf-8"), context, {
		filename: "ModelImporter.js"
	});
	return context;
}

function createFileManagerContext() {
	var context = {
		console,
		getText: function (s) { return s; },
		viewConfig: { environment: "test" },
		environment: { InsightMakerOnline: "online", WebOffline: "offline" },
		window: { parent: { document: { title: "" } } },
		document: {},
		location: { reload: function () {} },
		alert: function () {},
		openFile: function () {},
		importMXGraph: function () {},
		showNotification: function () {}
	};
	context.global = context;
	context.window = Object.assign(context.window, {});
	vm.createContext(context);
	vm.runInContext(readFileSync(resolve(envirlabRoot, "js/ModelJSONConverter.js"), "utf-8"), context, {
		filename: "ModelJSONConverter.js"
	});
	vm.runInContext(readFileSync(resolve(envirlabRoot, "js/ModelImporter.js"), "utf-8"), context, {
		filename: "ModelImporter.js"
	});
	vm.runInContext(readFileSync(resolve(envirlabRoot, "js/FileManager.js"), "utf-8"), context, {
		filename: "FileManager.js"
	});
	return context;
}

// ===== Format detection =====
console.log("=== Format detection ===");

if (hasSkillExamples) {
	test("all 6 skill examples detected as SIMULATION_PACKAGE", function () {
		["bathtub.json", "cld.json", "disease.json", "pendulum.json", "population.json", "predator_prey.json"].forEach(function (name) {
			assertEqual(ModelJSONConverter.detectFormat(readExample(name)), "SIMULATION_PACKAGE", name);
		});
	});

	test("cld.json without engine/simulation/format detected via uppercase element types", function () {
		var cld = readExample("cld.json");
		assert(!("engine" in cld));
		assert(!("format" in cld));
		assertEqual(ModelJSONConverter.detectFormat(cld), "SIMULATION_PACKAGE");
		assert(ModelJSONConverter.isSimulationPackage(cld));
	});

	test("InsightMaker-ModelJSON examples are not misclassified", function () {
		["pflow_sim_story.json", "pflow_sim_slide.json"].forEach(function (name) {
			var json = JSON.parse(readFileSync(resolve(envirlabRoot, "examples", name), "utf-8"));
			assertEqual(ModelJSONConverter.detectFormat(json), "InsightMaker-ModelJSON", name);
			assert(!ModelJSONConverter.isSimulationPackage(json), name);
		});
	});
}

test("unknown and malformed JSON are not detected", function () {
	assertEqual(ModelJSONConverter.detectFormat({}), null);
	assertEqual(ModelJSONConverter.detectFormat({ format: "Other", elements: [] }), null);
	assertEqual(ModelJSONConverter.detectFormat({ engine: "OTHER", elements: [] }), null);
	assertEqual(ModelJSONConverter.detectFormat({ elements: [{ type: "Stock", id: "2" }] }), null);
	assertEqual(ModelJSONConverter.detectFormat(null), null);
	assertEqual(ModelJSONConverter.detectFormat([]), null);
});

// ===== Conversion of skill examples =====
console.log("=== Skill example conversion ===");

if (hasSkillExamples) {
	test("normalize converts SIMULATION_PACKAGE and does not mutate input", function () {
		var input = readExample("disease.json");
		var snapshot = JSON.stringify(input);
		var out = ModelJSONConverter.normalize(input);
		assertEqual(out.format, "InsightMaker-ModelJSON");
		assert(Array.isArray(out.elements));
		assert(out.setting && typeof out.setting === "object");
		assertEqual(JSON.stringify(input), snapshot, "input JSON was mutated");
	});

	test("bathtub.json state machine, flows, links and displays", function () {
		var out = ModelJSONConverter.normalize(readExample("bathtub.json"));
		assertEqual(out.setting.TimeUnits, "Minutes");
		assertEqual(out.setting.TimeStart, "0");
		assertEqual(out.setting.TimeLength, "20");
		assertEqual(out.setting.TimeStep, "1");
		assertEqual(out.setting.SolutionAlgorithm, "RK1");
		assertEqual(out.setting.name, "Bathtub");

		["Is Filling", "Is Bathing", "Is Draining"].forEach(function (name) {
			var st = findElement(out, "State", name);
			assertEqual(st.Active, name === "Is Filling" ? "true" : "false");
		});

		var tub = findElement(out, "Stock", "Bathtub");
		assertEqual(tub.InitialValue, "0");
		assertEqual(tub.NonNegative, "true");
		assertEqual(tub.Units, "Liters");
		assertEqual(tub.Note, "The bathtub starts empty.");

		var fill = findElement(out, "Flow", "Filling");
		assertEqual(fill.FlowRate, "IfThenElse([Is Filling], 10, 0)");
		assertEqual(fill.OnlyPositive, "true");
		assertEqual(fill.Units, "Liters/Minute");
		assert(!fill.sourceId, "Filling has no source stock");
		assertEqual(fill.targetId, tub.id);

		var drain = findElement(out, "Flow", "Draining");
		assert(drain.FlowRate.indexOf("0.2 1/Minute") !== -1);
		assertEqual(drain.sourceId, tub.id);
		assert(!drain.targetId, "Draining has no target stock");

		var done = findElement(out, "Transition", "Done Filling");
		assertEqual(done.sourceId, findElement(out, "State", "Is Filling").id);
		assertEqual(done.targetId, findElement(out, "State", "Is Bathing").id);
		assertEqual(done.Trigger, "Timeout");
		assertEqual(done.Value, "5");

		var links = out.elements.filter(function (el) { return el.type === "Link"; });
		assertEqual(links.length, 2);
		assert(links.some(function (l) {
			return l.sourceId === findElement(out, "State", "Is Filling").id &&
				l.targetId === findElement(out, "Flow", "Filling").id;
		}), "missing link Is Filling -> Filling");

		var displays = out.elements.filter(function (el) { return el.type === "Display"; });
		assertEqual(displays.length, 2);
		assert(displays.every(function (d) {
			return d.Type === "Time Series" && d.AutoAddPrimitives === "false" && d.visible === "0";
		}));
		var volumeDisplay = displays.find(function (d) { return d.name === "Bathtub Volume"; });
		assertEqual(volumeDisplay.Primitives, tub.id);
	});

	test("disease.json scenario preservation, sliders, unicode names and displays", function () {
		var out = ModelJSONConverter.normalize(readExample("disease.json"));
		assertEqual(out.setting.TimeUnits, "Weeks");
		assertEqual(out.setting.TimeStep, "0.2");
		assertEqual(out.setting.SolutionAlgorithm, "RK1");

		var s = findElement(out, "Stock", "S");
		assertEqual(s.InitialValue, "100");
		assertEqual(s.ShowSlider, "true");
		assertEqual(s.SliderMin, "0");
		assertEqual(s.SliderMax, "100");
		assertEqual(s.Note, "Initial number of susceptible individuals.");

		var beta = findElement(out, "Variable", "β");
		assertEqual(beta.Equation, "0.01");
		assertEqual(beta.ShowSlider, "true");
		assertEqual(beta.SliderMax, "0.05");

		var infection = findElement(out, "Flow", "Infection");
		assertEqual(infection.FlowRate, "[β] * [S] * [I]");
		assertEqual(infection.OnlyPositive, "false");
		assertEqual(infection.sourceId, s.id);
		assertEqual(infection.targetId, findElement(out, "Stock", "I").id);

		assert(out.setting.ScenariosList, "scenarios should be preserved");
		var scenarios = JSON.parse(out.setting.ScenariosList);
		assertEqual(scenarios.length, 3);
		assertEqual(scenarios[0].name, "Baseline");
		assertEqual(scenarios[2].note, "Reduced transmission rate.");
		assertEqual(scenarios[1].primitives[beta.id], 0.02);

		var display = findElement(out, "Display", "Disease Spread");
		assertEqual(display.Type, "Time Series");
		var expectedIds = ["I", "R", "S"].map(function (n) { return findElement(out, "Stock", n).id; }).join(",");
		assertEqual(display.Primitives, expectedIds);
	});

	test("pendulum.json globals, custom units, interactive flags and RK4", function () {
		var input = readExample("pendulum.json");
		var out = ModelJSONConverter.normalize(input);
		assertEqual(out.setting.TimeUnits, "Seconds");
		assertEqual(out.setting.TimeStep, "0.1");
		assertEqual(out.setting.SolutionAlgorithm, "RK4");
		assertEqual(out.setting.Macros, input.engine_settings.globals);
		assertEqual(out.setting.Note, input.description);

		var unitLines = out.setting.Units.split("\n").sort();
		assert(unitLines.indexOf("kg<>1000<>grams") !== -1, "missing kg unit mapping");
		assert(unitLines.indexOf("s<>1<>seconds") !== -1, "missing s unit mapping");
		assert(unitLines.indexOf("m<>1<>meters") !== -1, "missing m unit mapping");
		assert(unitLines.indexOf("rad<>1<>radians") !== -1, "missing rad unit mapping");

		var angle = findElement(out, "Stock", "Angle");
		assertEqual(angle.InitialValue, "0.2");
		assertEqual(angle.Units, "rad");
		assertEqual(findElement(out, "Stock", "Angular Velocity").Units, "rad/s");
		assertEqual(findElement(out, "Variable", "Mass").Units, "kg");
		assertEqual(findElement(out, "Variable", "Damping Coefficient").SliderMax, "1");
		assert(findElement(out, "Flow", "Angular Acceleration").FlowRate.indexOf("g /[Length]") !== -1);
	});

	test("population.json converter maps input element, interpolation and data table", function () {
		var out = ModelJSONConverter.normalize(readExample("population.json"));
		var pop = findElement(out, "Stock", "Population");
		assertEqual(pop.InitialValue, "1");
		assertEqual(pop.NonNegative, "true");

		var growth = findElement(out, "Converter", "Growth Rate");
		assertEqual(growth.Source, pop.id);
		assertEqual(growth.Interpolation, "Linear");
		assertEqual(growth.Data, "0,2; 1500,1.07; 3990,0.429; 6780,0.125; 10000,0");

		var flow = findElement(out, "Flow", "Flow");
		assert(!flow.sourceId);
		assertEqual(flow.targetId, pop.id);
		assertEqual(flow.FlowRate, "[Population] * [Growth Rate]");
		assertEqual(flow.OnlyPositive, "true");
	});

	test("predator_prey.json symbols, table visualization and mixed units", function () {
		var out = ModelJSONConverter.normalize(readExample("predator_prey.json"));
		assertEqual(out.setting.TimeStart, "2000");
		var prey = findElement(out, "Stock", "Prey");
		assertEqual(prey.Units, "Prey");
		assertEqual(prey.Symbol, "🐰");
		assertEqual(prey.Image, "None");
		var pred = findElement(out, "Stock", "Predators");
		assertEqual(pred.Symbol, "🦊");

		var displays = out.elements.filter(function (el) { return el.type === "Display"; });
		assertEqual(displays.length, 2);
		var table = displays.find(function (d) { return d.name === "Details Table"; });
		assertEqual(table.Type, "Tabular");
		var names = ["Predators", "Prey", "Predator Deaths", "Predator Births", "Prey Births", "Prey Deaths"];
		var expected = names.map(function (n) {
			var el = out.elements.find(function (candidate) { return String(candidate.name).toLowerCase() === n.toLowerCase() && candidate.type !== "Display"; });
			return el.id;
		}).join(",");
		assertEqual(table.Primitives, expected);
	});

	test("cld.json imports as variables/links with polarity and deterministic geometry", function () {
		var input = readExample("cld.json");
		var out = ModelJSONConverter.normalize(input);
		assertEqual(out.setting.TimeLength, "10");
		assertEqual(out.setting.TimeUnits, "Years");
		assertEqual(out.setting.SolutionAlgorithm, "RK4");
		var variables = out.elements.filter(function (el) { return el.type === "Variable"; });
		var links = out.elements.filter(function (el) { return el.type === "Link"; });
		assertEqual(variables.length, 5);
		assertEqual(links.length, 6);
		assert(variables.every(function (v) { return v.Equation === ""; }));
		var pos = links.find(function (l) {
			return l.sourceId === findElement(out, "Variable", "Population").id &&
				l.targetId === findElement(out, "Variable", "Births").id;
		});
		assertEqual(pos.Polarity, "POSITIVE");
		var neg = links.find(function (l) {
			return l.sourceId === findElement(out, "Variable", "Carrying Capacity").id &&
				l.targetId === findElement(out, "Variable", "Deaths").id;
		});
		assertEqual(neg.Polarity, "NEGATIVE");

		var coords = out.elements.filter(function (el) {
			return el.geometry && typeof el.geometry.x === "number" && typeof el.geometry.y === "number";
		}).map(function (el) {
			return el.geometry.x + "," + el.geometry.y;
		});
		assertEqual(new Set(coords).size, coords.length, "fallback node positions should be distinct");
		var again = ModelJSONConverter.normalize(input);
		assertEqual(JSON.stringify(out), JSON.stringify(again), "layout should be deterministic");
	});

	test("all converted elements have unique IDs", function () {
		["bathtub.json", "cld.json", "disease.json", "pendulum.json", "population.json", "predator_prey.json"].forEach(function (name) {
			var out = ModelJSONConverter.normalize(readExample(name));
			var ids = [out.setting.id].concat(out.elements.map(function (el) { return el.id; }));
			assert(ids.every(function (id) { return id !== undefined && id !== null && id !== ""; }), name + " has missing id");
			assertEqual(new Set(ids).size, ids.length, name + " has duplicate ids");
		});
	});
}

// ===== Self-contained mapping/edge fixtures =====
console.log("=== Mapping and validation edge cases ===");

test("explicit coordinates, sizes and connector endpoint coordinates are preserved", function () {
	var input = {
		engine: "SIMULATION_PACKAGE",
		simulation: { algorithm: "RK1", time_start: 0, time_length: 10, time_step: 1, time_units: "DAYS" },
		elements: [
			{ type: "STOCK", name: "A", display: { coordinates: [10, 20], size: [130, 50] }, behavior: { initial_value: 5 } },
			{ type: "FLOW", name: "F", from: null, to: "A", behavior: { value: "1", units: "A/Days" }, display: { from_coordinates: [70, 90] } },
			{ type: "FLOW", name: "G", from: "A", to: null, behavior: { value: "1", units: "A/Days" }, display: { to_coordinates: [80, 100] } },
			{ type: "LINK", from: "A", to: "F", display: { from_coordinates: [999, 999], to_coordinates: [888, 888] } }
		]
	};
	var out = ModelJSONConverter.normalize(input);
	var a = findElement(out, "Stock", "A");
	assertEqual(JSON.stringify(a.geometry), JSON.stringify({ x: 10, y: 20, width: 130, height: 50 }));
	var f = findElement(out, "Flow", "F");
	assertEqual(JSON.stringify(f.geometry.sourcePoint), JSON.stringify({ x: 70, y: 90 }));
	assert(!f.sourceId);
	assertEqual(f.targetId, a.id);
	var g = findElement(out, "Flow", "G");
	assertEqual(g.sourceId, a.id);
	assert(!g.targetId);
	assertEqual(JSON.stringify(g.geometry.targetPoint), JSON.stringify({ x: 80, y: 100 }));
	var link = findElement(out, "Link");
	assertEqual(link.sourceId, a.id);
	assertEqual(link.targetId, f.id);
});

test("one-ended flows without coordinates get fallback free-end points", function () {
	var input = {
		engine: "SIMULATION_PACKAGE",
		simulation: { algorithm: "RK1", time_start: 0, time_length: 10, time_step: 1, time_units: "YEARS" },
		elements: [
			{ type: "STOCK", name: "Prey", behavior: { initial_value: 400 } },
			{ type: "FLOW", name: "Births", from: null, to: "Prey", behavior: { value: "[Prey]*0.25" } },
			{ type: "FLOW", name: "Deaths", from: "Prey", to: null, behavior: { value: "[Prey]*0.05" } },
			{ type: "VARIABLE", name: "Birth Rate", behavior: { value: 0.25 } },
			{ type: "LINK", from: "Birth Rate", to: "Births" }
		]
	};
	var out = ModelJSONConverter.normalize(input);
	var prey = findElement(out, "Stock", "Prey");
	var births = findElement(out, "Flow", "Births");
	var deaths = findElement(out, "Flow", "Deaths");
	var link = findElement(out, "Link");
	// inflow (source missing): free end sits 120px above the anchor, horizontally centered
	assert(births.geometry && births.geometry.sourcePoint,
		"inflow without coordinates should get a free sourcePoint");
	assertEqual(births.geometry.sourcePoint.x, prey.geometry.x + prey.geometry.width / 2 - 5);
	assertEqual(births.geometry.sourcePoint.y, prey.geometry.y - 120);
	// outflow (target missing): free end sits 120px + stock height below the anchor
	assert(deaths.geometry && deaths.geometry.targetPoint,
		"outflow without coordinates should get a free targetPoint");
	assertEqual(deaths.geometry.targetPoint.x, prey.geometry.x + prey.geometry.width / 2 - 5);
	assertEqual(deaths.geometry.targetPoint.y, prey.geometry.y + prey.geometry.height + 120);
	// two-ended connectors must not receive free-end points
	assert(!link.geometry || (!link.geometry.sourcePoint && !link.geometry.targetPoint),
		"two-ended connector must not get free-end points");
});

// ===== Fallback layout quality =====
// User report on SIMULATION_PACKAGE imports: elements sit too close to the top
// toolbar (one-ended flow free ends and labels get clipped) and the grid is
// filled in raw file order, scattering related nodes and crossing links.
console.log("\n=== Fallback layout quality ===");

test("fallback layout skips connectors and keeps top clearance", function () {
	var input = {
		engine: "SIMULATION_PACKAGE",
		simulation: { algorithm: "RK1", time_start: 0, time_length: 10, time_step: 1, time_units: "YEARS" },
		elements: [
			{ type: "VARIABLE", name: "V1", behavior: { value: 1 } },
			{ type: "LINK", from: "V1", to: "S" },
			{ type: "STOCK", name: "S", behavior: { initial_value: 5 } },
			{ type: "FLOW", name: "F", from: null, to: "S", behavior: { value: "1" } },
			{ type: "VARIABLE", name: "V2", behavior: { value: 2 } }
		]
	};
	var out = ModelJSONConverter.normalize(input);
	var s = findElement(out, "Stock", "S");
	var v1 = findElement(out, "Variable", "V1");
	var v2 = findElement(out, "Variable", "V2");
	var f = findElement(out, "Flow", "F");
	var link = findElement(out, "Link");

	function positioned(el) {
		return !!(el.geometry && typeof el.geometry.x === "number" && typeof el.geometry.y === "number");
	}
	assert(positioned(s) && positioned(v1) && positioned(v2), "nodes must get fallback positions");
	assert(!positioned(f), "one-ended flow must not consume a grid slot; its free end is anchored to the stock");
	assert(!positioned(link), "two-ended link must not consume a grid slot");

	// Top clearance: the toolbar plus the 120px one-ended free ends must stay visible.
	assert(s.geometry.y >= 140, "first row must clear the toolbar, got y=" + s.geometry.y);

	// Stocks lead the arrangement (backbone of a stock-and-flow diagram on top),
	// then variables in file order.
	assert(s.geometry.y <= v1.geometry.y && s.geometry.y <= v2.geometry.y,
		"stocks must not be placed lower than variables");
	assert(s.geometry.y < v1.geometry.y || (s.geometry.y === v1.geometry.y && s.geometry.x < v1.geometry.x),
		"stock S must precede variable V1 in the grid");
	assert(v1.geometry.y < v2.geometry.y || (v1.geometry.y === v2.geometry.y && v1.geometry.x < v2.geometry.x),
		"variable V1 must precede variable V2 in the grid");
});

test("one-ended free-end point is clamped on-canvas for anchors near the top", function () {
	var input = {
		engine: "SIMULATION_PACKAGE",
		simulation: { algorithm: "RK1", time_start: 0, time_length: 10, time_step: 1, time_units: "YEARS" },
		elements: [
			{ type: "STOCK", name: "Top", display: { coordinates: [300, 10], size: [100, 40] }, behavior: { initial_value: 5 } },
			{ type: "FLOW", name: "In", from: null, to: "Top", behavior: { value: "1" } }
		]
	};
	var out = ModelJSONConverter.normalize(input);
	var inFlow = findElement(out, "Flow", "In");
	assert(inFlow.geometry && inFlow.geometry.sourcePoint, "inflow needs a free sourcePoint");
	assert(inFlow.geometry.sourcePoint.y >= 20,
		"free end must stay on-canvas above a top-edge anchor, got y=" + inFlow.geometry.sourcePoint.y);
});

test("one-ended flow XML emits mxPoint free-end geometry with its terminal", function () {
	var ctx = createModelImporterContext();
	var input = {
		engine: "SIMULATION_PACKAGE",
		simulation: { algorithm: "RK1", time_start: 0, time_length: 10, time_step: 1, time_units: "YEARS" },
		elements: [
			{ type: "STOCK", name: "Prey", behavior: { initial_value: 400 } },
			{ type: "FLOW", name: "Births", from: null, to: "Prey", behavior: { value: "[Prey]*0.25" } },
			{ type: "FLOW", name: "Deaths", from: "Prey", to: null, behavior: { value: "[Prey]*0.05" } }
		]
	};
	var out = ModelJSONConverter.normalize(input);
	var xml = ctx.modelJSONToInsightMakerXML(input);
	var prey = findElement(out, "Stock", "Prey");
	var births = findElement(out, "Flow", "Births");
	var deaths = findElement(out, "Flow", "Deaths");
	assert(xml.indexOf('target="' + prey.id + '"') !== -1, "inflow must keep its target terminal");
	assert(xml.indexOf('source="' + prey.id + '"') !== -1, "outflow must keep its source terminal");
	var expectedBirths = '<mxPoint x="' + births.geometry.sourcePoint.x + '" y="' +
		births.geometry.sourcePoint.y + '" as="sourcePoint"/>';
	var expectedDeaths = '<mxPoint x="' + deaths.geometry.targetPoint.x + '" y="' +
		deaths.geometry.targetPoint.y + '" as="targetPoint"/>';
	assert(xml.indexOf(expectedBirths) !== -1, "inflow XML missing free sourcePoint: " + expectedBirths);
	assert(xml.indexOf(expectedDeaths) !== -1, "outflow XML missing free targetPoint: " + expectedDeaths);
});

test("predator_prey.json one-ended flows get free-end points, links-to-flows stay terminal-only", function () {
	if (!hasSkillExamples) return;
	var input = readExample("predator_prey.json");
	var out = ModelJSONConverter.normalize(input);
	var flows = out.elements.filter(function (el) { return el.type === "Flow"; });
	assertEqual(flows.length, 4);
	var srcPts = 0;
	var tgtPts = 0;
	flows.forEach(function (f) {
		assert(!f.sourceId || !f.targetId, "expected one-ended flows in predator_prey.json");
		if (f.geometry && f.geometry.sourcePoint) srcPts++;
		if (f.geometry && f.geometry.targetPoint) tgtPts++;
		assert(f.geometry && (f.geometry.sourcePoint || f.geometry.targetPoint),
			"flow " + f.name + " is missing its free-end point");
	});
	assertEqual(srcPts, 2); // inflows: Prey Births, Predator Births
	assertEqual(tgtPts, 2); // outflows: Prey Deaths, Predator Deaths
	var links = out.elements.filter(function (el) { return el.type === "Link"; });
	assertEqual(links.length, 6);
	links.forEach(function (l) {
		assert(l.sourceId && l.targetId, "predator_prey links are two-ended");
		assert(!l.geometry || (!l.geometry.sourcePoint && !l.geometry.targetPoint),
			"two-ended link must not get a free-end point");
	});
	var ctx = createModelImporterContext();
	var xml = ctx.modelJSONToInsightMakerXML(input);
	assertEqual((xml.match(/as="sourcePoint"/g) || []).length, 2);
	assertEqual((xml.match(/as="targetPoint"/g) || []).length, 2);
});

test("metadata maps name, description and file_notes", function () {
	var out = ModelJSONConverter.normalize({
		engine: "SIMULATION_PACKAGE",
		name: "Demo Model",
		description: "Model description",
		file_notes: "Generated note",
		elements: [{ type: "VARIABLE", name: "X", behavior: { value: 1 } }]
	});
	assertEqual(out.setting.name, "Demo Model");
	assert(out.setting.Note.indexOf("Model description") !== -1);
	assert(out.setting.Note.indexOf("Generated note") !== -1);
});

test("defaults match the SIMULATION_PACKAGE loader", function () {
	var out = ModelJSONConverter.normalize({
		elements: [{ type: "VARIABLE", name: "X", behavior: { value: 1 } }]
	});
	assertEqual(out.setting.TimeStart, "0");
	assertEqual(out.setting.TimeLength, "10");
	assertEqual(out.setting.TimeStep, "1");
	assertEqual(out.setting.TimeUnits, "Years");
	assertEqual(out.setting.SolutionAlgorithm, "RK4");
});

test("transition trigger mapping, converter TIME input and NONE interpolation", function () {
	var out = ModelJSONConverter.normalize({
		engine: "SIMULATION_PACKAGE",
		elements: [
			{ type: "STATE", name: "A", behavior: { initial_value: true } },
			{ type: "STATE", name: "B", behavior: { initial_value: false } },
			{ type: "TRANSITION", name: "T1", from: "A", to: "B", behavior: { trigger: "PROBABILITY", value: "0.5" } },
			{ type: "TRANSITION", name: "T2", from: "B", to: "A", behavior: { trigger: "CONDITION", value: "true" } },
			{ type: "TRANSITION", name: "T3", from: "A", to: "A" },
			{ type: "CONVERTER", name: "C", behavior: { input: "TIME", interpolation: "NONE", data: [[0, 0], [1, 2]] } }
		]
	});
	assertEqual(findElement(out, "Transition", "T1").Trigger, "Probability");
	assertEqual(findElement(out, "Transition", "T2").Trigger, "Condition");
	assertEqual(findElement(out, "Transition", "T3").Trigger, "Timeout");
	var conv = findElement(out, "Converter", "C");
	assertEqual(conv.Source, "Time");
	assertEqual(conv.Interpolation, "None");
	assertEqual(conv.Data, "0,0; 1,2");
});

test("case-insensitive endpoint and name resolution", function () {
	var out = ModelJSONConverter.normalize({
		engine: "SIMULATION_PACKAGE",
		elements: [
			{ type: "STOCK", name: "Population", behavior: { initial_value: 10 } },
			{ type: "FLOW", name: "Growth", from: "POPULATION", to: "population", behavior: { value: "1" } },
			{ type: "LINK", from: "growth", to: "POPULATION" },
			{ type: "CONVERTER", name: "Rate", behavior: { input: "ELEMENT", input_element: "population", interpolation: "LINEAR", data: [[0, 1]] } },
			{ type: "LINK", from: "population", to: "rate" }
		]
	});
	var pop = findElement(out, "Stock", "Population");
	var flow = findElement(out, "Flow", "Growth");
	assertEqual(flow.sourceId, pop.id);
	assertEqual(flow.targetId, pop.id);
	assertEqual(findElement(out, "Converter", "Rate").Source, pop.id);
});

test("malformed or invalid SIMULATION_PACKAGE input throws clear errors", function () {
	function expectThrow(json, pattern) {
		var err = null;
		try { ModelJSONConverter.normalize(json); } catch (e) { err = e; }
		assert(err, "expected error");
		if (pattern) assert(pattern.test(err.message), "unexpected error message: " + err.message);
	}
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: "no" }, /elements/i);
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: [{ type: "UNKNOWN", name: "X" }] }, /Unknown element type/i);
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: [{ type: "STOCK" }] }, /name/i);
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: [
		{ type: "VARIABLE", name: "X" }, { type: "VARIABLE", name: "x" }
	] }, /[Dd]uplicate/);
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: [
		{ type: "FLOW", name: "F", from: "Missing", to: null, behavior: { value: "1" } }
	] }, /not found/i);
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: [
		{ type: "CONVERTER", name: "C", behavior: { input: "ELEMENT", data: [[0, 1]] } }
	] }, /input_element|input element/i);
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: [
		{ type: "STOCK", name: "A" },
		{ type: "CONVERTER", name: "C", behavior: { input: "ELEMENT", input_element: "A", data: [[0, 1]] } }
	] }, /connected|Link/i);
	expectThrow({ engine: "SIMULATION_PACKAGE", elements: [
		{ type: "CONVERTER", name: "C", behavior: { data: [[0], [1, 2]] } }
	] }, /data/i);
	expectThrow({ engine: "OTHER", elements: [] }, /Unsupported format/i);
});

test("normalize leaves valid InsightMaker-ModelJSON unchanged", function () {
	var input = {
		format: "InsightMaker-ModelJSON",
		version: 1,
		setting: { id: "2", TimeLength: "5" },
		elements: [{ type: "Stock", id: "3", name: "S", InitialValue: "1" }]
	};
	var out = ModelJSONConverter.normalize(input);
	assertEqual(out, input);
});

// ===== Integration with existing Node/browser pipelines =====
console.log("=== Integration ===");

test("ModelJSON.loadModelJSON and toModelJSON accept SIMULATION_PACKAGE", function () {
	var input = {
		engine: "SIMULATION_PACKAGE",
		name: "Integration",
		simulation: { algorithm: "RK1", time_length: 5, time_step: 1, time_units: "DAYS" },
		elements: [
			{ type: "STOCK", name: "A", behavior: { initial_value: 2 } },
			{ type: "FLOW", name: "F", from: "A", to: "A", behavior: { value: "[A]" } }
		]
	};
	var model = loadModelJSON(input);
	var prims = model.find();
	assert(prims.some(function (p) { return p.value.nodeName === "Stock" && p.getAttribute("name") === "A"; }));
	var flow = prims.find(function (p) { return p.value.nodeName === "Flow"; });
	var stock = prims.find(function (p) { return p.value.nodeName === "Stock"; });
	assert(flow, "flow node missing");
	assert(stock, "stock node missing");
	assert(flow.source && flow.source.id === stock.id, "flow source not wired");
	assert(flow.target && flow.target.id === stock.id, "flow target not wired");
	var roundTripped = toModelJSON(model);
	assertEqual(roundTripped.format, "InsightMaker-ModelJSON");
	assertEqual(roundTripped.setting.TimeLength, "5");
	assert(roundTripped.elements.some(function (el) { return el.type === "Stock" && el.InitialValue === "2"; }));
});

test("loadInsightMaker can load XML emitted from converted JSON", function () {
	var ctx = createModelImporterContext();
	var xml = ctx.modelJSONToInsightMakerXML({
		engine: "SIMULATION_PACKAGE",
		simulation: { algorithm: "RK4", time_start: 0, time_length: 3, time_step: 0.5, time_units: "HOURS" },
		elements: [
			{ type: "STOCK", name: "A", behavior: { initial_value: 7 } },
			{ type: "FLOW", name: "F", from: null, to: "A", behavior: { value: "1" } }
		]
	});
	var model = loadInsightMaker(xml);
	var prims = model.find();
	var stock = prims.find(function (p) { return p.value.nodeName === "Stock" && p.getAttribute("name") === "A"; });
	var flow = prims.find(function (p) { return p.value.nodeName === "Flow" && p.getAttribute("name") === "F"; });
	assert(stock, "stock missing in XML round-trip");
	assertEqual(stock.getAttribute("InitialValue"), "7");
	assert(flow, "flow missing in XML round-trip");
	assert(flow.target && flow.target.id === stock.id, "flow target not wired in XML round-trip");
});

test("modelJSONToInsightMakerXML accepts SIMULATION_PACKAGE (browser globals via VM)", function () {
	var ctx = createModelImporterContext();
	var input = {
		engine: "SIMULATION_PACKAGE",
		name: "XML Test",
		simulation: { algorithm: "RK4", time_start: 0, time_length: 7, time_step: 0.5, time_units: "MINUTES" },
		elements: [
			{ type: "STOCK", name: "Tank", behavior: { initial_value: 4, units: "Liters" } },
			{ type: "FLOW", name: "In", from: null, to: "Tank", behavior: { value: "2", units: "Liters/Minute" } },
			{ type: "LINK", from: "In", to: "Tank" }
		],
		visualizations: [{ type: "TIME_SERIES", name: "Tank Level", elements: ["Tank"] }]
	};
	var xml = ctx.modelJSONToInsightMakerXML(input);
	assert(xml.indexOf("<Setting") !== -1);
	assert(xml.indexOf('TimeLength="7"') !== -1);
	assert(xml.indexOf('TimeUnits="Minutes"') !== -1);
	assert(xml.indexOf('SolutionAlgorithm="RK4"') !== -1);
	assert(xml.indexOf("<Stock") !== -1);
	assert(xml.indexOf('name="Tank"') !== -1);
	assert(xml.indexOf("<Flow") !== -1);
	assert(xml.indexOf("<Link") !== -1);
	assert(xml.indexOf("<Display") !== -1);
	assert(xml.indexOf('Type="Time Series"') !== -1);
	assert(xml.indexOf("InsightMakerModel") !== -1);
});

test("modelJSONToInsightMakerXML still rejects unknown formats", function () {
	var ctx = createModelImporterContext();
	var err = null;
	try { ctx.modelJSONToInsightMakerXML({ format: "Unknown", elements: [] }); } catch (e) { err = e; }
	assert(err, "expected error");
	assert(/Unsupported format/.test(err.message));
});

test("FileManagerWeb.loadModel routes SIMULATION_PACKAGE and cld JSON through converter", function () {
	var ctx = createFileManagerContext();
	var imported = null;
	var notifications = [];
	var fileContent = JSON.stringify({
		engine: "SIMULATION_PACKAGE",
		name: "File Test",
		simulation: { algorithm: "RK1", time_length: 4, time_step: 1, time_units: "DAYS" },
		elements: [
			{ type: "STOCK", name: "S", behavior: { initial_value: 1 } },
			{ type: "FLOW", name: "F", from: "S", to: null, behavior: { value: "1" } }
		]
	});
	ctx.importMXGraph = function (xml) { imported = xml; };
	ctx.showNotification = function (msg, type) { notifications.push({ msg: msg, type: type }); };
	ctx.openFile = function (opts) { opts.onCompleted({ contents: fileContent, name: "file.json" }); };
	ctx.FileManagerWeb.loadModel();
	assert(imported, "importMXGraph was not called");
	assert(imported.indexOf('TimeLength="4"') !== -1);
	assert(imported.indexOf("<Stock") !== -1);
	assert(notifications.some(function (n) { return /成功/.test(n.msg) && n.type === "notice"; }));

	imported = null;
	notifications = [];
	fileContent = JSON.stringify({
		elements: [
			{ type: "VARIABLE", name: "A" },
			{ type: "VARIABLE", name: "B" },
			{ type: "LINK", from: "A", to: "B", behavior: { polarity: "NEGATIVE" } }
		]
	});
	ctx.openFile = function (opts) { opts.onCompleted({ contents: fileContent, name: "cld.json" }); };
	ctx.FileManagerWeb.loadModel();
	assert(imported && imported.indexOf("<Variable") !== -1, "cld JSON was not imported");

	imported = null;
	notifications = [];
	fileContent = JSON.stringify({ format: "Unknown", elements: [] });
	ctx.openFile = function (opts) { opts.onCompleted({ contents: fileContent, name: "bad.json" }); };
	ctx.FileManagerWeb.loadModel();
	assert(!imported, "unknown format should not import");
	assert(notifications.some(function (n) { return /无法识别/.test(n.msg) && n.type === "error"; }));
});

test("existing pflow_sim_story/slide InsightMaker-ModelJSON XML still generated", function () {
	var ctx = createModelImporterContext();
	["pflow_sim_story.json", "pflow_sim_slide.json"].forEach(function (name) {
		var json = JSON.parse(readFileSync(resolve(envirlabRoot, "examples", name), "utf-8"));
		var xml = ctx.modelJSONToInsightMakerXML(json);
		assert(xml.indexOf("<Setting") !== -1, name + " missing Setting");
		assert(xml.indexOf("<Display") !== -1, name + " missing Display");
	});
});

var headless = require(resolve(envirlabRoot, "js/SimulationEngine/headless.js"));

test("converted SIMULATION_PACKAGE examples simulate headlessly", function () {
	var cases = [
		{ file: "bathtub.json", finalTime: 20 },
		{ file: "disease.json", finalTime: 20 },
		{ file: "pendulum.json", finalTime: 10 },
		{ file: "population.json", finalTime: 20 },
		{ file: "predator_prey.json", finalTime: 2050 },
		{ file: "cld.json", finalTime: 10 }
	];
	cases.forEach(function (entry) {
		var converted = ModelJSONConverter.normalize(readExample(entry.file));
		global.simulate = null;
		var results = headless.runSimulationHeadless(converted);
		var simError = global.simulate && global.simulate.results && global.simulate.results.error;
		assert(!simError || simError === "none", entry.file + " simulation failed: " + simError);
		assert(results && results.finalTime === entry.finalTime,
			entry.file + " expected finalTime " + entry.finalTime + ", got " + (results && results.finalTime));
		assert(results.dataSeries && results.dataSeries.length > 0, entry.file + " produced no series");
	});
});

test("converted predator_prey.json stock series are dynamic headlessly", function () {
	if (!hasSkillExamples) return;
	var converted = ModelJSONConverter.normalize(readExample("predator_prey.json"));
	global.simulate = null;
	var results = headless.runSimulationHeadless(converted);
	var simError = global.simulate && global.simulate.results && global.simulate.results.error;
	assert(!simError || simError === "none", "predator_prey simulation failed: " + simError);
	// Locate the Prey stock series and require real oscillation: the one-ended
	// flows (births/deaths) must actually drive the stock, not be silently ignored.
	var preyId = null;
	converted.elements.forEach(function (el) {
		if (el.type === "Stock" && el.name === "Prey") preyId = el.id;
	});
	var idx = results.dataNames.indexOf(String(preyId));
	assert(idx >= 0, "no headless series for the Prey stock");
	var series = results.dataSeries[idx];
	var mn = Math.min.apply(null, series);
	var mx = Math.max.apply(null, series);
	assert(mx - mn > 100, "Prey series should oscillate, observed range " + (mx - mn));
});

// ===== Reverse export (toSimulationPackage) =====
console.log("=== Reverse export (toSimulationPackage) ===");

var ALLOWED_TOP_KEYS = ["name", "description", "file_notes", "engine", "simulation",
	"elements", "visualizations", "scenarios", "engine_settings"];

function assertAllowedTopKeys(out, label) {
	for (var key in out) {
		if (hasOwnProp(out, key)) {
			assert(ALLOWED_TOP_KEYS.indexOf(key) !== -1,
				label + ": unexpected top-level key \"" + key + "\"");
		}
	}
}

function hasOwnProp(obj, key) {
	return Object.prototype.hasOwnProperty.call(obj, key);
}

if (hasSkillExamples) {
	test("toSimulationPackage is exported", function () {
		assert(typeof ModelJSONConverter.toSimulationPackage === "function",
			"ModelJSONConverter.toSimulationPackage is not exported");
	});

	test("toSimulationPackage round-trips predator_prey.json", function () {
		var pkg = readExample("predator_prey.json");
		var modelJSON = ModelJSONConverter.normalize(pkg);
		var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Predator Prey Model");

		assertEqual(out.engine, "SIMULATION_PACKAGE");
		assertEqual(out.name, "Predator Prey Model");
		assertAllowedTopKeys(out, "predator_prey");
		assert(typeof out.file_notes === "string" && out.file_notes.length > 0,
			"file_notes annotation missing (coordinates were trimmed)");

		// Simulation settings mapping
		assertEqual(out.simulation.algorithm, "RK4");
		assertEqual(out.simulation.time_start, 2000);
		assertEqual(out.simulation.time_length, 50);
		assertEqual(out.simulation.time_step, 0.5);
		assertEqual(out.simulation.time_units, "YEARS");

		// Elements: uppercase types, names preserved, behaviour restored
		assertEqual(out.elements.length, 16);
		function findEl(name) {
			var found = out.elements.filter(function (el) { return el.name === name; });
			assert(found.length === 1, "expected exactly one element named " + name);
			return found[0];
		}
		var prey = findEl("Prey");
		assertEqual(prey.type, "STOCK");
		assertEqual(prey.behavior.initial_value, 400);
		assertEqual(prey.behavior.non_negative, true);
		assertEqual(prey.behavior.units, "Prey");
		assert(prey.display && prey.display.symbol === "🐰", "stock symbol lost");
		assert(prey.display && prey.display.interactive === true, "interactive flag lost");
		assertEqual(prey.display.interactive_min, 0);
		assertEqual(prey.display.interactive_max, 1000);

		var births = findEl("Prey Births");
		assertEqual(births.type, "FLOW");
		assert(births.from === null, "one-ended flow must export from: null");
		assertEqual(births.to, "Prey");
		assertEqual(births.behavior.value, "[Prey]*[Prey Birth Rate]");

		var deaths = findEl("Prey Deaths");
		assertEqual(deaths.from, "Prey");
		assert(deaths.to === null, "one-ended flow must export to: null");

		var rate = findEl("Prey Birth Rate");
		assertEqual(rate.type, "VARIABLE");
		assertEqual(rate.behavior.value, 0.25); // numeric values stay numeric

		// Links reference elements by name
		var linkFound = out.elements.some(function (el) {
			return el.type === "LINK" && el.from === "Prey Birth Rate" && el.to === "Prey Births";
		});
		assert(linkFound, "link Prey Birth Rate -> Prey Births missing");

		// Display coordinates/sizes must never be exported (the file_notes
		// annotation legitimately mentions the word, so check element
		// properties rather than the raw string).
		out.elements.forEach(function (el) {
			assert(!hasOwnProp(el, "coordinates"), "element " + (el.name || el.type) + " carries coordinates");
			assert(!hasOwnProp(el, "geometry"), "element " + (el.name || el.type) + " carries geometry");
		});

		// Visualizations become first-class viz entries again
		assertEqual(out.visualizations.length, 2);
		var ts = out.visualizations.filter(function (v) { return v.type === "TIME_SERIES"; })[0];
		assert(ts, "TIME_SERIES visualization missing");
		assertEqual(ts.name, "Prey and Predators");
		assertEqual(ts.elements.join(","), "Prey,Predators");
		var table = out.visualizations.filter(function (v) { return v.type === "TABLE"; })[0];
		assert(table && table.name === "Details Table", "TABLE visualization missing");
	});

	test("toSimulationPackage output re-normalizes to the original modelJSON", function () {
		var pkg = readExample("predator_prey.json");
		var modelJSON = ModelJSONConverter.normalize(pkg);
		var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Predator Prey Model");
		var again = ModelJSONConverter.normalize(out);
		assertEqual(JSON.stringify(again.elements), JSON.stringify(modelJSON.elements),
			"re-imported elements differ from the original normalization");
		for (var key in modelJSON.setting) {
			if (!hasOwnProp(modelJSON.setting, key)) continue;
			if (key === "Note") continue; // Note accumulates the file_notes annotation
			assertEqual(again.setting[key], modelJSON.setting[key],
				"setting." + key + " differs after round-trip");
		}
	});

	test("toSimulationPackage round-trips converter data and element input", function () {
		var pkg = readExample("population.json");
		var modelJSON = ModelJSONConverter.normalize(pkg);
		var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Population");
		var conv = out.elements.filter(function (el) { return el.type === "CONVERTER"; })[0];
		assert(conv, "converter element missing");
		assertEqual(conv.name, "Growth Rate");
		assertEqual(conv.behavior.interpolation, "LINEAR");
		assertEqual(JSON.stringify(conv.behavior.data),
			JSON.stringify([[0, 2], [1500, 1.07], [3990, 0.429], [6780, 0.125], [10000, 0]]));
		assertEqual(conv.behavior.input, "ELEMENT");
		assertEqual(conv.behavior.input_element, "Population");
	});

	test("toSimulationPackage round-trips scenarios", function () {
		var pkg = readExample("disease.json");
		var modelJSON = ModelJSONConverter.normalize(pkg);
		var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Disease");
		assert(Array.isArray(out.scenarios), "scenarios missing");
		assertEqual(out.scenarios.length, 3);
		var baseline = out.scenarios[0];
		assertEqual(baseline.name, "Baseline");
		assertEqual(baseline.values.S, 100);
		assertEqual(baseline.values["β"], 0.01);
		var mitigation = out.scenarios[2];
		assertEqual(mitigation.name, "Mitigation");
		assertEqual(mitigation.description, "Reduced transmission rate.");
	});

	test("toSimulationPackage round-trips engine settings", function () {
		var pkg = readExample("pendulum.json");
		var modelJSON = ModelJSONConverter.normalize(pkg);
		var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Pendulum");
		assert(out.engine_settings, "engine_settings missing");
		assertEqual(out.engine_settings.globals, pkg.engine_settings.globals);
		assertEqual(out.engine_settings.units.length, 4);
		var kg = out.engine_settings.units.filter(function (u) { return u.name === "kg"; })[0];
		assert(kg, "kg unit missing");
		assertEqual(kg.factor, 1000);
		assertEqual(kg.base, "grams");
		assertEqual(out.simulation.time_units, "SECONDS");
	});

	// Regression: InsightMaker.com rejects any behavior property outside the
	// per-type allow-list ("Allowed properties are: \"polarity\"." for LINKs).
	// A hoisted `var behavior` plus the polarity-less LINK branch skipping its
	// assignment leaked the previous element's behavior object into every LINK.
	var LINK_ALLOWED_BEHAVIOR_KEYS = {
		STOCK: ["initial_value", "non_negative", "units"],
		VARIABLE: ["value", "units"],
		FLOW: ["value", "non_negative", "units"],
		LINK: ["polarity"],
		CONVERTER: ["input", "input_element", "interpolation", "data", "units"],
		STATE: ["initial_value"],
		TRANSITION: ["trigger", "value"]
	};

	function assertBehaviorKeysConform(out, label) {
		out.elements.forEach(function (el) {
			var allowed = LINK_ALLOWED_BEHAVIOR_KEYS[el.type];
			assert(allowed, label + ": unknown element type " + el.type);
			if (!hasOwnProp(el, "behavior")) return;
			Object.keys(el.behavior).forEach(function (key) {
				assert(allowed.indexOf(key) !== -1,
					label + ": " + el.type + " \"" + (el.name || "?") + "\" behavior carries invalid property \"" + key +
					"\" (allowed: " + allowed.join(", ") + ")");
			});
		});
	}

	test("toSimulationPackage LINK behavior carries only polarity (pendulum regression)", function () {
		var pkg = readExample("pendulum.json");
		var modelJSON = ModelJSONConverter.normalize(pkg);
		var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Pendulum");

		var links = out.elements.filter(function (el) { return el.type === "LINK"; });
		assertEqual(links.length, 5, "expected 5 links in the exported pendulum");

		links.forEach(function (link, idx) {
			assert(hasOwnProp(link, "behavior"), "LINK #" + idx + " is missing its behavior object");
			Object.keys(link.behavior).forEach(function (key) {
				assertEqual(key, "polarity",
					"LINK #" + idx + " behavior carries invalid property \"" + key +
					"\" (InsightMaker only allows \"polarity\" on LINKs)");
			});
		});

		// The leak made every polarity-less link share one behavior object by
		// reference with the preceding flow; guard against that too.
		var behaviors = [];
		out.elements.forEach(function (el) {
			if (hasOwnProp(el, "behavior")) behaviors.push(el.behavior);
		});
		var unique = behaviors.filter(function (b, i) { return behaviors.indexOf(b) === i; });
		assertEqual(unique.length, behaviors.length,
			"exported elements share behavior objects by reference (stale leak)");

		assertBehaviorKeysConform(out, "pendulum");
	});

	test("toSimulationPackage behavior keys conform to the spec for every example", function () {
		["pendulum.json", "predator_prey.json", "population.json", "disease.json", "bathtub.json", "cld.json"].forEach(function (name) {
			var pkg = readExample(name);
			var modelJSON = ModelJSONConverter.normalize(pkg);
			var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Export " + name);
			assertBehaviorKeysConform(out, name);
		});
	});
}

test("toSimulationPackage does not leak a previous element's behavior into LINKs", function () {
	var pkg = {
		engine: "SIMULATION_PACKAGE",
		name: "Leak Probe",
		simulation: { algorithm: "RK1", time_start: 0, time_length: 1, time_step: 0.5 },
		elements: [
			{ type: "VARIABLE", name: "Speed", behavior: { value: 5, units: "m/s" } },
			{ type: "STOCK", name: "Box", behavior: { initial_value: 10, units: "m" } },
			{ type: "FLOW", name: "In", from: null, to: "Box", behavior: { value: "[Speed]", units: "m/s" } },
			{ type: "LINK", from: "Speed", to: "In" },
			{ type: "LINK", name: "Loop", from: "Box", to: "Speed", behavior: { polarity: "NEGATIVE" } }
		]
	};
	var modelJSON = ModelJSONConverter.normalize(pkg);
	var out = ModelJSONConverter.toSimulationPackage(modelJSON, "Leak Probe");
	var links = out.elements.filter(function (el) { return el.type === "LINK"; });
	assertEqual(links.length, 2, "expected both links to survive the round-trip");

	var bare = links[0];
	assert(hasOwnProp(bare, "behavior"), "polarity-less link lost its behavior object");
	assertEqual(Object.keys(bare.behavior).length, 0,
		"polarity-less link behavior must be empty, got " + JSON.stringify(bare.behavior));

	var polar = links[1];
	assertEqual(polar.behavior.polarity, "NEGATIVE");
	assertEqual(Object.keys(polar.behavior).length, 1,
		"polar link behavior must contain only polarity, got " + JSON.stringify(polar.behavior));
});

test("toSimulationPackage fails on unsupported element types", function () {
	var modelJSON = {
		setting: {},
		elements: [{ type: "AgentPopulation", id: "3", name: "Humans" }]
	};
	var threw = null;
	try {
		ModelJSONConverter.toSimulationPackage(modelJSON, "X");
	} catch (e) {
		threw = e;
	}
	assert(threw, "expected toSimulationPackage to fail on unsupported types");
	assertEqual(threw.name, "ModelJSONError");
	assert(threw.message.indexOf("AgentPopulation") !== -1,
		"error should name the unsupported type");
});

test("FileManagerWeb.saveModel exports InsightMaker.com JSON via the third option", function () {
	var ctx = createFileManagerContext();
	var shown = null;
	var promptFn = null;
	var downloads = [];
	ctx.Ext = {
		MessageBox: {
			YESNO: 6,
			QUESTION: "question",
			show: function (cfg) { shown = cfg; },
			prompt: function (title, msg, fn) { promptFn = fn; }
		}
	};
	var modelJSON = hasSkillExamples
		? ModelJSONConverter.normalize(readExample("predator_prey.json"))
		: { format: "InsightMaker-ModelJSON", version: 1, setting: {}, elements: [] };
	ctx.getModelJSONData = function () { return JSON.stringify(modelJSON); };
	ctx.getModelXML2 = function () { return "<xml/>"; };
	ctx.downloadFile = function (name, data, type) { downloads.push({ name: name, data: data, type: type }); };
	ctx.FileManagerWeb.saveModel();
	assert(shown, "saveModel did not show a format dialog");

	// Third option: InsightMaker.com JSON (SIMULATION_PACKAGE)
	shown.fn("ok");
	assert(promptFn, "format selection did not open the name prompt");
	promptFn("ok", "My Model");
	assertEqual(downloads.length, 1, "InsightMaker.com option must download exactly one file");
	var pkg = JSON.parse(downloads[0].data);
	assertEqual(pkg.engine, "SIMULATION_PACKAGE");
	assertEqual(pkg.name, "My Model");
	assert(downloads[0].name.slice(-5) === ".json", "package save should use a .json extension");

	// Existing paths unchanged: yes = EVL, no = InsightMaker-ModelJSON
	downloads.length = 0;
	shown.fn("yes");
	promptFn("ok", "EVL Model");
	assertEqual(downloads.length, 1);
	assertEqual(downloads[0].data, "<xml/>");
	assert(downloads[0].name.slice(-4) === ".evl", "EVL save should use a .evl extension");

	downloads.length = 0;
	shown.fn("no");
	promptFn("ok", "JSON Model");
	assertEqual(downloads.length, 1);
	var mj = JSON.parse(downloads[0].data);
	assertEqual(mj.format, "InsightMaker-ModelJSON");
});

// ===== XML attribute escaping: multi-line values must survive parse =====
// Root cause of "variable g does not exist" on pendulum.json import:
// esc() emitted literal \n inside XML attribute values; XML attribute-value
// normalization (browsers, xmldom) collapses them to spaces, so the "# comment"
// line swallowed the rest of the macro and g was never defined.
console.log("\n=== XML attribute escaping ===");

const { DOMParser: XmldomParser } = require("@xmldom/xmldom");

function parseXmlStrict(xml) {
	var doc = new XmldomParser().parseFromString(xml, "text/xml");
	var err = doc.getElementsByTagName("parsererror");
	if (err.length) {
		throw new Error("generated XML failed to parse: " + ((err[0] && err[0].textContent) || "").slice(0, 200));
	}
	return doc;
}

test("pendulum.json multi-line Macros survive XML generation and browser-style parse", function () {
	if (!hasSkillExamples) return;
	var ctx = createModelImporterContext();
	var pkg = readExample("pendulum.json");
	var expectedMacros = pkg.engine_settings.globals;
	assert(expectedMacros.indexOf("\n") !== -1, "pendulum.json globals should be multi-line (test premise)");

	var xml = ctx.modelJSONToInsightMakerXML(pkg);
	var m = xml.match(/Macros="([^"]*)"/);
	assert(m, "Macros attribute missing from generated XML");
	assert(m[1].indexOf("\n") === -1 && m[1].indexOf("\r") === -1 && m[1].indexOf("\t") === -1,
		"Macros attribute value contains literal control chars (invalid XML): " + JSON.stringify(m[1]));
	assert(m[1].indexOf("&#10;") !== -1, "newlines must be escaped as &#10; character references");

	var doc = parseXmlStrict(xml);
	var setting = doc.getElementsByTagName("Setting")[0];
	assert(setting, "Setting element missing after parse");
	assertEqual(setting.getAttribute("Macros"), expectedMacros,
		"multi-line Macros must survive parse unchanged (otherwise '#' comments swallow definitions)");
});

test("multi-line description + file_notes + globals all survive the XML round-trip", function () {
	var ctx = createModelImporterContext();
	var macros = "# comment line\ng <- {9.81 m/s^2}";
	var input = {
		engine: "SIMULATION_PACKAGE",
		name: "Escape Check",
		description: "first description line\nsecond description line",
		file_notes: "a note with\nan embedded newline",
		engine_settings: { globals: macros },
		simulation: { algorithm: "EULER", time_start: 0, time_length: 10, time_step: 0.1, time_units: "SECONDS" },
		elements: [
			{ type: "STOCK", name: "Angle", behavior: { initial_value: 0.2 } },
			{ type: "FLOW", name: "Angle Rate", from: "Angle", to: null, behavior: { value: "0.1" } }
		]
	};
	var xml = ctx.modelJSONToInsightMakerXML(input);

	// No attribute value anywhere in the document may contain literal control chars.
	var attrRe = /=\s*"([^"]*)"/g;
	var am;
	var checked = 0;
	while ((am = attrRe.exec(xml)) !== null) {
		checked++;
		assert(am[1].indexOf("\n") === -1 && am[1].indexOf("\r") === -1 && am[1].indexOf("\t") === -1,
			"attribute value contains literal control chars: " + JSON.stringify(am[1].slice(0, 80)));
	}
	assert(checked > 5, "expected several attributes to scan, saw " + checked);

	var doc = parseXmlStrict(xml);
	var setting = doc.getElementsByTagName("Setting")[0];
	assert(setting, "Setting element missing after parse");
	var note = setting.getAttribute("Note");
	assert(note.indexOf("first description line\nsecond description line") !== -1,
		"multi-line description lost its newline in Note: " + JSON.stringify(note));
	assert(note.indexOf("a note with\nan embedded newline") !== -1,
		"multi-line file_notes lost its newline in Note: " + JSON.stringify(note));
	assertEqual(setting.getAttribute("Macros"), macros, "multi-line Macros must survive parse unchanged");
});

console.log(`\n=== Results: ${passCount} passed, ${failCount} failed ===`);
if (failCount > 0) process.exit(1);
