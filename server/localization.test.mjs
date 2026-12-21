import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read = file => readFileSync(new URL('../docs/'+file,import.meta.url),'utf8');
const window = {};
runInNewContext(read('i18n.js'),{window});
const dictionaries=Object.values(window.I18N);
const labels=new Set(dictionaries.flatMap(d=>Object.keys(d)));
const tokens=s=>s.match(/\{\w+\}/g)?.sort() || [];

test('Each UI label has three translations with the same placeholders',()=>{
  for(const name of ['app.js','game.js','forum.js']){
    for(const [,key] of read(name).matchAll(/\bt\(\s*"([^"\n]*[а-яА-Я][^"\n]*)"/g))labels.add(key);
  }
  for(const [,key] of read('index.html').matchAll(/data-i18n[^>]*>\s*([^<>]*[а-яА-Я][^<>]*)</g)){
    labels.add(key.replace(/\s+/g,' ').trim());
  }
  for(const lang of ['en','zh','ko']){
    for(const key of labels){
      const text=window.I18N[lang][key];
      assert.ok(text?.trim(),lang+' '+key);
      assert.deepEqual(tokens(text),tokens(key),lang+' '+key);
    }
  }
});

test('Weekly class counts distinguish totals from lesson numbers',()=>{
  const source=read('app.js').match(/function classCount\(n\) \{[^]*?\n\}/)[0];
  const count=LANG=>runInNewContext(source+'\nclassCount',{LANG});
  assert.deepEqual([0,1,3,11,21].map(count('ru')),['0 пар','1 пара','3 пары','11 пар','21 пара']);
  assert.deepEqual([0,1,3].map(count('en')),['0 classes','1 class','3 classes']);
  assert.equal(count('zh')(3),'3 节课');
  assert.equal(count('ko')(3),'수업 3개');
});