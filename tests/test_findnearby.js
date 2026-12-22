"use strict";

/*
 Regression tests for FindNearby() Distance Limit unit handling.

 Bug: when the Distance Limit argument is a primitive reference (e.g.
 [Infection Reach]), the engine passes the raw Primitive object into
 lessThanEq(). A Primitive stores its units on .dna.units (its own .units
 is undefined), so lessThanEq() treats the limit as dimensionless and throws
 "comparison操作中单位Meters与无量纲不兼容" whenever the agents carry units.

 FindNearby() must convert the Distance Limit to a value (.toNum()) before
 comparing, exactly like the binary operators do.

 Run: node tests/test_findnearby.js
*/

var headless = require('../js/SimulationEngine/headless.js');

// bootCalc() (normally invoked by innerRunSimulation) registers all built-in
// functions, including FindNearby, into functionBank.
global.bootCalc();

var findnearby = global.functionBank['findnearby'];
var Meters = global.createUnitStore('Meters');

var passCount = 0;
var failCount = 0;

function test(name, fn) {
	try {
		fn();
		console.log('  PASS: ' + name);
		passCount++;
	} catch (e) {
		console.error('  FAIL: ' + name + ' — ' + (e && e.message || e));
		failCount++;
	}
}

function assert(cond, msg) {
	if (!cond) throw new Error(msg || 'assertion failed');
}

function assertEqual(actual, expected, msg) {
	if (actual !== expected) {
		throw new Error((msg || 'assertion failed') +
			' (expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual) + ')');
	}
}

// Build a valued Primitive, mirroring a [Variable] reference such as
// [Infection Reach]. Its .units is undefined (units live on .dna.units in the
// real engine); .toNum() yields the underlying Material.
function valuedPrimitive(material) {
	var p = new global.Primitive();
	p.cachedValue = material;
	return p;
}

function makeAgent(x, y, units) {
	var a = new global.Agent();
	a.children = [];
	a.index = 0;
	a.container = null; // distance() skips wrap logic when container is falsy
	a.location = new global.Vector([
		new global.Material(x, units),
		new global.Material(y, units)
	]);
	return a;
}

function makePopulation(coords, units) {
	return new global.Vector(coords.map(function (c) {
		return makeAgent(c[0], c[1], units);
	}));
}

function makeTarget(x, y, units) {
	return new global.Vector([new global.Material(x, units), new global.Material(y, units)]);
}

// distance() reads simulate.distanceCache; give it a clean cache per run.
function resetSim() {
	global.simulate = { distanceCache: {} };
}

console.log('FindNearby Distance Limit unit-handling tests');

// The bug: a unit-bearing Primitive as the Distance Limit.
test('FindNearby accepts a unit-bearing primitive distance limit', function () {
	resetSim();
	var pop = makePopulation([[0, 0], [5, 0], [50, 0]], Meters);
	var target = makeTarget(0, 0, Meters);
	var limit = valuedPrimitive(new global.Material(12, Meters)); // [Infection Reach] = 12 Meters

	var res = findnearby([pop, target, limit]);
	// (0,0) and (5,0) are within 12 m of the target; (50,0) is not.
	assertEqual(res.items.length, 2, 'agents within 12 Meters');
});

// Regression: a Material distance limit with matching units must keep working.
test('FindNearby accepts a Material distance limit with units', function () {
	resetSim();
	var pop = makePopulation([[0, 0], [5, 0], [50, 0]], Meters);
	var target = makeTarget(0, 0, Meters);
	var limit = new global.Material(12, Meters);

	var res = findnearby([pop, target, limit]);
	assertEqual(res.items.length, 2, 'agents within 12 Meters (Material limit)');
});

// Regression: dimensionless agents with a dimensionless limit (the classic
// ModelTests usage, where numeric literals evaluate to unitless Materials)
// must be unaffected.
test('FindNearby accepts a dimensionless limit with unitless agents', function () {
	resetSim();
	var pop = makePopulation([[0, 0], [5, 0], [50, 0]], undefined);
	var target = makeTarget(0, 0, undefined);

	var res = findnearby([pop, target, new global.Material(12)]);
	assertEqual(res.items.length, 2, 'agents within 12 (dimensionless)');
});

console.log('\n=== Results: ' + passCount + ' passed, ' + failCount + ' failed ===');
if (failCount > 0) process.exit(1);
