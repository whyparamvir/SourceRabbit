const {test} = require('node:test');
const assert = require('node:assert/strict');
require('./engine.js');
const {snapshot} = require('./evidence.js');
const {parse, evaluate} = globalThis.RabbitEngine;

test('Published headline against actual successive evidence snapshots', () => {
  const claim = parse('Riverloom cut water use by 40% across its factories.');
  const actual = [0, 1, 2].map(i => evaluate(claim, snapshot(i).data));
  assert.deepEqual(actual.map(r => r.status), ['unknown','contradicted','contradicted']);
  assert.deepEqual(actual.map(r => r.percentChange), [null,-20,-5]);
  assert.match(actual[0].condition, /0\.6/);
  assert.match(actual[2].sentence, /19,000/);
  assert.match(evaluate(claim,snapshot(1).data).sentence, /16,000/);
});

test('Local wording changes and expert corroboration preserve the right scope', () => {
  const cases=[
    ['East used 40% less water per metre', 'supported','supported','supported'],
    ['Each mill used less water', 'contradicted','contradicted','contradicted'],
    ['Did Riverloom use less water overall?', 'unknown','supported','supported'],
    ['Riverloom cut total water use by 20%', 'unknown','supported','contradicted'],
    ['Riverloom cut water use by at least 5%', 'unknown','supported','supported'],
    ['Riverloom cut water use by more than 5%', 'unknown','supported','contradicted'],
    ['Riverloom used 40% less water per metre', 'unknown','unknown','unknown']
  ];
  for (const [text,...expected] of cases){
    const p = parse(text);
    assert.ok(p.valid,text);
    for(const expert of [true,false]){
      assert.deepEqual([0,1,2].map(i=>evaluate(p,snapshot(i,expert).data).status),expected,text);
    }
  }
});

test('West savings must exceed East increase, even after a manual edit', () => {
  const p = parse('Riverloom used less water');
  const data = snapshot(2).data;
  for (const delta of [50,1000,1200]){
    const modified={...data,east2:data.east1+delta,west2:data.west1-delta};
    assert.equal(evaluate(p, modified).status,'contradicted');
    assert.equal(evaluate(p,{...modified,west2:modified.west2-1}).status,'supported');
  }
  assert.equal(snapshot(2).data.west2,13000);
});
