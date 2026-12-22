"use strict";

var headless = require('../js/SimulationEngine/headless.js');

// Minimal model: one Stock "Population" with a Flow "Growth" = 0.1*[Population]
var testModel = {
	setting: {
		TimeStart: '0',
		TimeLength: '10',
		TimeStep: '1',
		TimeUnits: 'Day',
		Algorithm: 'Euler',
		PauseInterval: '0'
	},
	elements: [
		{
			id: '1',
			type: 'Stock',
			name: 'Population',
			value: '100',
			InitialValue: '100',
			geometry: { x: 200, y: 200, width: 100, height: 40 }
		},
		{
			// One-ended inflow (source missing = unlimited source): exercises
			// the same connector shape the SIMULATION_PACKAGE converter emits.
			// The engine reads the flow equation from FlowRate, not `value`.
			id: '2',
			type: 'Flow',
			name: 'Growth',
			FlowRate: '0.1*[Population]',
			targetId: '1',
			geometry: {
				targetPoint: { x: 400, y: 220 }
			}
		}
	]
};

try {
	var results = headless.runSimulationHeadless(testModel);
	console.log('=== SIMULATION COMPLETED SUCCESSFULLY ===');
	console.log('MaxTime:', results.maxTime);
	console.log('FinalTime:', results.finalTime);
	console.log('DataNames:', JSON.stringify(results.dataNames));
	console.log('DataSeries count:', results.dataSeries ? results.dataSeries.length : 0);
	if (results.dataSeries && results.dataSeries[0]) {
		console.log('First series head:', JSON.stringify(results.dataSeries[0].slice(0, 5)));
		console.log('First series tail:', JSON.stringify(results.dataSeries[0].slice(-3)));
	}
	console.log('=== EXPECTED: Population grows from 100 at t=0 to ~259 at t=10 with 10% growth ===');
	var simError = global.simulate && global.simulate.results && global.simulate.results.error;
	if (simError && simError !== 'none') {
		console.error('=== SIMULATION ERROR ===');
		console.error(simError);
		process.exit(1);
	}
	var final = results.dataSeries[0][results.dataSeries[0].length - 1];
	var expected = 100 * Math.pow(1.1, 10); // 259.37424601
	if (!(Math.abs(final - expected) < 0.01)) {
		console.error('=== GROWTH ASSERTION FAILED === final:', final, 'expected ~', expected);
		process.exit(1);
	}
	console.log('=== GROWTH ASSERTION PASSED: final =', final, '===');

	// Regression: checkErr must propagate diagnostic errors onto
	// global.simulate.results.error. Previously the fallback branch wrote
	// errOut.msg (a field that never exists) instead of errOut.error, so
	// results.error stayed undefined and the UI could only show a generic
	// "unknown error" for real failures.
	(function testCheckErrPropagation() {
		var realSimulate = global.simulate;
		global.simulate = { terminate: function () {}, results: {} };
		try {
			// Case 1: a string error with the MSG: prefix propagates verbatim.
			// (The codebase convention is "MSG: " with a space; substr(4) keeps
			// it, so assert containment + propagation consistency, not exact text.)
			var out1 = checkErr('MSG: Division by zero in Flow A', { silent: true });
			if (!out1 || out1.error.indexOf('Division by zero in Flow A') < 0) {
				console.error('=== checkErr FAILED: out.error ===', JSON.stringify(out1));
				process.exit(1);
			}
			if (!global.simulate.results || global.simulate.results.error !== out1.error) {
				console.error('=== checkErr FAILED: results.error not propagated ===', JSON.stringify(global.simulate.results));
				process.exit(1);
			}
			// Case 2: an error object without .msg gets the generic diagnostic,
			// and that same diagnostic must land on results.error.
			global.simulate.results = {};
			var out2 = checkErr({ some: 'state' }, { silent: true });
			if (!out2 || !out2.error) {
				console.error('=== checkErr FAILED: no generic diagnostic ===', JSON.stringify(out2));
				process.exit(1);
			}
			if (!global.simulate.results || global.simulate.results.error !== out2.error) {
				console.error('=== checkErr FAILED: generic diagnostic not propagated ===', JSON.stringify(global.simulate.results));
				process.exit(1);
			}
			console.log('=== checkErr DIAGNOSTIC PROPAGATION PASSED ===');
		} finally {
			global.simulate = realSimulate;
		}
	})();

	process.exit(0);
} catch (e) {
	console.error('=== SIMULATION FAILED ===');
	console.error('Error:', e.message);
	console.error(e.stack);
	process.exit(1);
}
